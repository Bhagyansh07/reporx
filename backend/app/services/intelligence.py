"""Static codebase intelligence from an imported project (honest, best-effort).

This is deterministic analysis over imported files. It uses Python AST when
possible and path/regex heuristics for other languages. It does not claim full
compiler-grade semantic indexing.
"""

from __future__ import annotations

import ast
import asyncio
import re
import time
from collections import Counter, defaultdict
from functools import lru_cache, partial
from pathlib import Path, PurePosixPath
from uuid import UUID

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from app.models.work import ProjectImport
from app.services.imports import import_dir

FRAMEWORK_HINTS = {
    "next": ["next", "nextjs"],
    "react": ["react"],
    "fastapi": ["fastapi"],
    "django": ["django"],
    "flask": ["flask"],
    "express": ["express"],
    "vue": ["vue"],
    "nestjs": ["@nestjs"],
    "spring": ["spring-boot", "org.springframework"],
}

_HTTP_METHODS = {"GET", "POST", "PUT", "PATCH", "DELETE", "HEAD", "OPTIONS"}
_METHOD_PATTERN = "get|post|put|patch|delete|head|options"
_EXPRESS_ROUTE = re.compile(
    rf"""\b(?:router|app)\.(?P<method>{_METHOD_PATTERN})\(\s*"""
    r"""(?P<quote>['"])(?P<path>/[^'"\r\n]*)(?P=quote)"""
    r"""(?:\s*,\s*(?P<handler>[A-Za-z_$][\w$]*)\s*(?=\)))?"""
)
_NEXT_HANDLER = re.compile(
    rf"(?im)^[ \t]*export\s+(?:async\s+)?(?:function|const)\s+({_METHOD_PATTERN})\b"
)
MODEL_PATTERNS = [
    re.compile(r"class\s+([A-Za-z_][A-Za-z0-9_]*)\s*\([^)]*Base[^)]*\)\s*:"),
    re.compile(r"class\s+([A-Za-z_][A-Za-z0-9_]*)\s*\(models\.Model\)\s*:"),
    re.compile(r"model\s+([A-Za-z_][A-Za-z0-9_]*)\s*\{"),
]
IMPORT_RE = re.compile(
    r"^[ \t]*(?:from\s+([A-Za-z0-9_\.]+)\s+import|import\s+([A-Za-z0-9_\.]+))", re.MULTILINE
)


def _safe_read(root: Path, rel_path: str, limit: int = 200_000) -> str | None:
    """Read a bounded source file below a resolved snapshot root."""
    try:
        target = root.joinpath(*PurePosixPath(rel_path).parts).resolve(strict=True)
        if not target.is_relative_to(root) or not target.is_file():
            return None
        with target.open("rb") as handle:
            content = handle.read(limit + 1)
        if len(content) > limit or b"\x00" in content[:4096]:
            return None
        return content.decode("utf-8", errors="ignore")
    except (OSError, ValueError):
        return None


def _detect_frameworks(manifests: dict[str, str], files: list[str]) -> list[dict[str, str]]:
    found = []
    blob = "\n".join(manifests.values()).lower()
    for name, hints in FRAMEWORK_HINTS.items():
        for h in hints:
            if h.lower() in blob:
                found.append(
                    {"name": name, "evidence": f"manifest contains '{h}'", "confidence": "medium"}
                )
                break
    lower = [f.lower() for f in files]
    if any(
        f.endswith("next.config.js")
        or f.endswith("next.config.mjs")
        or f.endswith("next.config.ts")
        for f in lower
    ):
        found.append({"name": "next", "evidence": "next.config.* present", "confidence": "high"})
    if any(p.endswith("manage.py") for p in lower):
        found.append({"name": "django", "evidence": "manage.py present", "confidence": "high"})
    # dedupe by name keeping highest confidence
    rank = {"high": 3, "medium": 2, "low": 1}
    best = {}
    for item in found:
        cur = best.get(item["name"])
        if cur is None or rank[item["confidence"]] > rank[cur["confidence"]]:
            best[item["name"]] = item
    return sorted(best.values(), key=lambda x: x["name"])


def _python_routes(text: str, file: str) -> list[dict[str, object]]:
    try:
        tree = ast.parse(text)
    except (SyntaxError, ValueError):
        return []

    prefixes: dict[str, str] = {"app": "", "router": ""}
    for node in tree.body:
        if not isinstance(node, ast.Assign) or not isinstance(node.value, ast.Call):
            continue
        factory = node.value.func
        name = factory.id if isinstance(factory, ast.Name) else getattr(factory, "attr", None)
        if name not in {"FastAPI", "APIRouter", "Flask", "Blueprint"}:
            continue
        prefix = next(
            (kw.value for kw in node.value.keywords if kw.arg in {"prefix", "url_prefix"}),
            None,
        )
        if prefix is not None and not isinstance(getattr(prefix, "value", None), str):
            continue
        for target in node.targets:
            if isinstance(target, ast.Name):
                prefixes[target.id] = prefix.value.rstrip("/") if prefix is not None else ""

    routes = []
    for handler in tree.body:
        if not isinstance(handler, (ast.FunctionDef, ast.AsyncFunctionDef)):
            continue
        for decorator in handler.decorator_list:
            if not isinstance(decorator, ast.Call) or not isinstance(decorator.func, ast.Attribute):
                continue
            owner = decorator.func.value
            if not isinstance(owner, ast.Name) or owner.id not in prefixes or not decorator.args:
                continue
            path = getattr(decorator.args[0], "value", None)
            if not isinstance(path, str) or (path and not path.startswith("/")):
                continue
            method = decorator.func.attr.upper()
            if method not in _HTTP_METHODS:
                continue
            routes.append(
                {
                    "path": prefixes[owner.id] + path or "/",
                    "file": file,
                    "kind": "fastapi-route",
                    "method": method,
                    "line": decorator.lineno,
                    "handler": handler.name,
                    "handler_line": handler.lineno,
                    "evidence": "python-route-decorator",
                    "confidence": "high" if owner.id not in {"app", "router"} else "medium",
                }
            )
    return routes


def _detect_routes(files: list[str], root, *, read_source=None) -> list[dict[str, object]]:
    read = read_source or partial(_safe_read, root.resolve())
    routes = []
    for f in files:
        p = f.replace("\\", "/")
        lp = p.lower()
        if not lp.endswith((".py", ".js", ".jsx", ".ts", ".tsx", ".mjs", ".cjs")):
            continue
        text = read(p, 120_000)
        if not text:
            continue
        next_path = re.search(r"(?:^|/)app/((?:\([^/]+\)/)*api(?:/.*)?)/route\.(?:ts|js)$", p)
        if next_path:
            segments = [part for part in next_path.group(1).split("/") if not part.startswith("(")]
            api_path = "/" + "/".join(segments)
            for match in _NEXT_HANDLER.finditer(text):
                line = text.count("\n", 0, match.start()) + 1
                routes.append(
                    {
                        "path": api_path,
                        "file": p,
                        "kind": "next-route-handler",
                        "method": match.group(1).upper(),
                        "line": line,
                        "handler": match.group(1),
                        "handler_line": line,
                        "evidence": "next-route-export",
                        "confidence": "high",
                    }
                )
            continue
        if lp.endswith(".py"):
            routes.extend(_python_routes(text, p))
            continue
        for match in _EXPRESS_ROUTE.finditer(text):
            routes.append(
                {
                    "path": match.group("path"),
                    "file": p,
                    "kind": "express-route",
                    "method": match.group("method").upper(),
                    "line": text.count("\n", 0, match.start()) + 1,
                    "handler": match.group("handler"),
                    "evidence": "express-router-call",
                    "confidence": "medium",
                }
            )
    # dedupe
    seen = set()
    out = []
    for r in routes:
        k = (r.get("method"), r.get("path"), r.get("file"))
        if k in seen:
            continue
        seen.add(k)
        out.append(r)
    return out[:200]


def _detect_models(files: list[str], root, *, read_source=None) -> list[dict[str, object]]:
    read = read_source or partial(_safe_read, root.resolve())
    out = []
    for f in files:
        p = f.replace("\\", "/")
        lp = p.lower()
        if lp.endswith("schema.prisma"):
            text = read(p, 200_000) or ""
            for m in re.finditer(r"^model\s+([A-Za-z_][A-Za-z0-9_]*)\s*\{", text, re.MULTILINE):
                out.append(
                    {
                        "name": m.group(1),
                        "file": p,
                        "kind": "prisma-model",
                        "line": text.count("\n", 0, m.start()) + 1,
                        "evidence": "prisma schema",
                        "confidence": "high",
                    }
                )
            continue
        if not lp.endswith((".py", ".ts", ".js")):
            continue
        if not ("/models" in lp or lp.endswith("models.py") or "entity" in lp or "schema" in lp):
            continue
        text = read(p, 120_000)
        if not text:
            continue
        for rx in MODEL_PATTERNS:
            for m in rx.finditer(text):
                name = m.group(1)
                if name.lower() in {"base", "model", "meta"}:
                    continue
                out.append(
                    {
                        "name": name,
                        "file": p,
                        "kind": "model-class",
                        "line": text.count("\n", 0, m.start()) + 1,
                        "evidence": "class/model pattern",
                        "confidence": "medium",
                    }
                )
    seen = set()
    dedup = []
    for m in out:
        k = (m.get("name"), m.get("file"))
        if k in seen:
            continue
        seen.add(k)
        dedup.append(m)
    return dedup[:200]


JS_IMPORT_RE = re.compile(
    r"from\s+['\"]([^'\"]+)['\"]|require\((['\"])([^'\"]+)['\"]\)|import\s*\(\s*['\"]([^'\"]+)['\"]\s*\)"
)
JS_SYMBOL_RE = re.compile(
    r"^[ \t]*(?:export\s+)?(?:default\s+)?(?:async\s+)?(?:function\s+([A-Za-z_][A-Za-z0-9_]*)|class\s+([A-Za-z_][A-Za-z0-9_]*)|const\s+([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(?:async\s*)?(?:\([^)]*\)|[A-Za-z_][A-Za-z0-9_]*)\s*=>|(?:const|let|var)\s+([A-Za-z_][A-Za-z0-9_]*)\s*=\s*(?:async\s+)?function\b)",
    re.MULTILINE,
)
# JSX element opening tags, e.g. `<SystemMapView ...>` or `<Row/>`. Captured
# separately from `Foo(` so React component composition becomes a real edge.
JS_JSX_TAG_RE = re.compile(r"<\s*([A-Z][A-Za-z0-9_]*)")
# Control-flow keywords and builtins that would otherwise flood call edges.
JS_NON_CALLS = {
    "if",
    "for",
    "while",
    "switch",
    "catch",
    "function",
    "return",
    "log",
    "require",
    "constructor",
    "super",
    "new",
    "typeof",
    "delete",
    "await",
    "yield",
    "else",
    "do",
    "try",
    "finally",
    "throw",
    "case",
    "default",
    "var",
    "let",
    "const",
    "in",
    "of",
    "with",
    "void",
    "instanceof",
    "console",
    "Math",
    "JSON",
    "Object",
    "Array",
    "Promise",
    "Number",
    "Boolean",
    "Date",
    "RegExp",
    "parseInt",
    "parseFloat",
    "isNaN",
    "setTimeout",
    "setInterval",
    "clearTimeout",
    "clearInterval",
    "encodeURIComponent",
    "decodeURIComponent",
    "structuredClone",
    "queueMicrotask",
}


def _js_symbols_and_imports(text: str, file_path: str):
    symbols = []
    imports = []
    calls = []
    jsx_file = file_path.lower().endswith((".tsx", ".jsx"))
    for m in JS_IMPORT_RE.finditer(text):
        target = m.group(1) or m.group(3) or m.group(4)
        if target:
            imports.append(
                {
                    "from": file_path,
                    "to": target,
                    "kind": "import",
                    "evidence": "js-import-regex",
                    "confidence": "high" if target.startswith(".") else "medium",
                }
            )
    symbol_lines: list[tuple[int, str]] = []
    for m in JS_SYMBOL_RE.finditer(text):
        name = next((g for g in m.groups() if g), None)
        if not name:
            continue
        line = text[: m.start()].count("\n") + 1
        if "class " in m.group(0):
            kind, evidence = "class", "js-regex"
        elif jsx_file and name[0].isupper():
            # PascalCase in a .tsx/.jsx module is a React component by
            # convention; the UI already layers `component` as frontend.
            kind, evidence = "component", "js-jsx-component"
        else:
            kind, evidence = "function", "js-regex"
        symbols.append(
            {
                "name": name,
                "kind": kind,
                "file": file_path,
                "line": line,
                "end_line": None,
                "evidence": evidence,
                "confidence": "medium",
            }
        )
        symbol_lines.append((line, name))
    symbol_lines.sort()

    def _enclosing(line: int) -> str:
        """Attribute a call to the nearest preceding top-level symbol."""
        current = PurePosixPath(file_path).stem
        for sym_line, sym_name in symbol_lines:
            if sym_line > line:
                break
            current = sym_name
        return current

    # simple call hints: foo(
    for m in re.finditer(r"\b([A-Za-z_][A-Za-z0-9_]*)\s*\(", text):
        name = m.group(1)
        if name in JS_NON_CALLS:
            continue
        line = text[: m.start()].count("\n") + 1
        calls.append(
            {
                "from_file": file_path,
                "from_symbol": _enclosing(line),
                "to": name,
                "kind": "call",
                "line": line,
                "evidence": "js-regex",
                "confidence": "low",
            }
        )
    # JSX composition: <Card /> is a call edge from the enclosing component.
    if jsx_file:
        for m in JS_JSX_TAG_RE.finditer(text):
            name = m.group(1)
            if len(name) < 2 or name in {"Fragment", "Props"}:
                continue
            line = text[: m.start()].count("\n") + 1
            calls.append(
                {
                    "from_file": file_path,
                    "from_symbol": _enclosing(line),
                    "to": name,
                    "kind": "call",
                    "line": line,
                    "evidence": "jsx-usage",
                    "confidence": "medium",
                }
            )
    # dedupe
    seen = set()
    out = []
    for c in calls:
        k = (c["from_file"], c["from_symbol"], c["to"], c.get("line"))
        if k in seen:
            continue
        seen.add(k)
        out.append(c)
    return symbols[:250], imports[:250], out[:200]


def _python_symbols_and_imports(text: str, file_path: str):
    symbols = []
    imports = []
    calls = []
    try:
        tree = ast.parse(text)
    except Exception:
        return symbols, imports, calls
    for node in ast.walk(tree):
        if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
            symbols.append(
                {
                    "name": node.name,
                    "kind": "function",
                    "file": file_path,
                    "line": getattr(node, "lineno", None),
                    "end_line": getattr(node, "end_lineno", None),
                    "evidence": "python-ast",
                    "confidence": "high",
                }
            )
            # collect calls inside function for simple call graph hints
            for sub in ast.walk(node):
                if isinstance(sub, ast.Call):
                    name = None
                    if isinstance(sub.func, ast.Name):
                        name = sub.func.id
                    elif isinstance(sub.func, ast.Attribute):
                        name = sub.func.attr
                    if name:
                        calls.append(
                            {
                                "from_file": file_path,
                                "from_symbol": node.name,
                                "to": name,
                                "kind": "call",
                                "line": getattr(sub, "lineno", None),
                                "evidence": "python-ast",
                                "confidence": "medium",
                            }
                        )
        elif isinstance(node, ast.ClassDef):
            symbols.append(
                {
                    "name": node.name,
                    "kind": "class",
                    "file": file_path,
                    "line": getattr(node, "lineno", None),
                    "end_line": getattr(node, "end_lineno", None),
                    "evidence": "python-ast",
                    "confidence": "high",
                }
            )
        elif isinstance(node, ast.Import):
            for n in node.names:
                imports.append(
                    {
                        "from": file_path,
                        "to": n.name,
                        "kind": "import",
                        "evidence": "python-ast",
                        "confidence": "high",
                    }
                )
        elif isinstance(node, ast.ImportFrom):
            mod = node.module or ""
            level = getattr(node, "level", 0) or 0
            prefix = "." * level
            imports.append(
                {
                    "from": file_path,
                    "to": prefix + mod,
                    "kind": "import-from",
                    "evidence": "python-ast",
                    "confidence": "high",
                    "level": level,
                }
            )
    # dedupe calls
    seen = set()
    dedup = []
    for c in calls:
        k = (c.get("from_file"), c.get("from_symbol"), c.get("to"), c.get("line"))
        if k in seen:
            continue
        seen.add(k)
        dedup.append(c)
    return symbols, imports, dedup[:300]


def _resolve_js_import(src: str, target: str, path_set: set[str]) -> str | None:
    if not target.startswith("."):
        return None
    base = PurePosixPath(src).parent
    cand = base / target
    # normalize
    parts = []
    for part in cand.parts:
        if part == "..":
            if parts:
                parts.pop()
        elif part == ".":
            continue
        else:
            parts.append(part)
    norm = str(PurePosixPath(*parts)) if parts else ""
    norm = norm.replace("\\", "/")
    candidates = [
        norm,
        norm + ".ts",
        norm + ".tsx",
        norm + ".js",
        norm + ".jsx",
        norm + "/index.ts",
        norm + "/index.tsx",
        norm + "/index.js",
    ]
    for c in candidates:
        c = c.replace("\\", "/")
        if c in path_set:
            return c
    return None


_API_CALL = re.compile(
    rf"""\b(?P<function>fetch|request|(?:axios|api)\.(?:{_METHOD_PATTERN}|request))\s*\(\s*"""
    r"""(?P<quote>[`'"])(?P<path>/[^'"`\r\n]*)(?P=quote)""",
    re.I,
)
_API_METHOD_OPTION = re.compile(r"""\bmethod\s*:\s*(['"])([A-Za-z]+)\1""")


def _detect_api_calls(files: list[str], root, *, read_source=None) -> list[dict]:
    """Detect frontend fetch/axios/api-client calls to backend-style paths."""
    read = read_source or partial(_safe_read, root.resolve())
    out = []
    for f in files:
        if not f.lower().endswith((".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs")):
            continue
        text = read(f, 120_000)
        if not text:
            continue
        for match in _API_CALL.finditer(text):
            raw = match.group("path")
            path = re.sub(r"\$\{[^}]+\}", "{id}", raw)
            if path.startswith("//"):
                continue
            function = match.group("function").upper()
            method = function.rsplit(".", 1)[-1]
            if method not in _HTTP_METHODS:
                tail = text[match.end() : match.end() + 256].lstrip()
                options = re.match(r",\s*\{([^{}]*)", tail)
                explicit_method = _API_METHOD_OPTION.search(options.group(1)) if options else None
                method = explicit_method.group(2).upper() if explicit_method else "ANY"
                if function == "FETCH" and tail.startswith(")"):
                    method = "GET"
            out.append(
                {
                    "file": f.replace("\\", "/"),
                    "path": path,
                    "line": text.count("\n", 0, match.start()) + 1,
                    "method": method,
                    "evidence": "frontend-template-api-call"
                    if path != raw
                    else "frontend-api-call",
                    "confidence": "medium",
                }
            )
    # dedupe
    seen = set()
    dedup = []
    for a in out:
        k = (a["file"], a["path"], a["line"], a["method"])
        if k in seen:
            continue
        seen.add(k)
        dedup.append(a)
    return dedup[:300]


def _build_graph(
    paths: list[str],
    imports: list[dict],
    routes: list[dict],
    models: list[dict],
    entrypoints: list[dict],
    calls: list[dict] | None = None,
    symbols: list[dict] | None = None,
    api_calls: list[dict] | None = None,
) -> dict:
    calls = calls or []
    symbols = symbols or []
    api_calls = api_calls or []
    nodes = []
    edges = []
    nodes_by_id = {}

    def add_node(id_, label, kind, **meta):
        if id_ in nodes_by_id:
            # enrich existing node metadata
            node = nodes_by_id[id_]
            for key, value in meta.items():
                if value is not None and node.get(key) in (None, ""):
                    node[key] = value
            return
        node = {"id": id_, "label": label, "kind": kind, **meta}
        nodes_by_id[id_] = node
        nodes.append(node)

    symbols_by_location = defaultdict(list)
    symbols_by_name = defaultdict(list)
    for symbol in symbols:
        symbols_by_location[symbol.get("file"), symbol.get("name")].append(symbol)
        symbols_by_name[(symbol.get("name") or "").lower()].append(symbol)

    def add_symbol_node(symbol):
        symbol_id = f"sym:{symbol.get('file')}:{symbol.get('name')}:{symbol.get('line')}"
        add_node(
            symbol_id,
            symbol.get("name"),
            symbol.get("kind", "symbol"),
            file=symbol.get("file"),
            line=symbol.get("line"),
            end_line=symbol.get("end_line"),
            evidence=symbol.get("evidence"),
            confidence=symbol.get("confidence"),
        )
        return symbol_id

    def add_route_node(route):
        file = route.get("file")
        route_id = f"route:{route.get('method', 'ANY')}:{route.get('path')}:{file}"
        if route_id in nodes_by_id:
            return route_id
        add_node(
            route_id,
            f"{route.get('method', 'ANY')} {route.get('path')}",
            "route",
            file=file,
            line=route.get("line"),
            evidence=route.get("evidence"),
            confidence=route.get("confidence"),
        )
        if not file:
            return route_id
        file_id = f"file:{file}"
        add_node(
            file_id,
            PurePosixPath(file).name,
            "file",
            path=file,
            evidence="import-tree",
            confidence="high",
        )
        edges.append(
            {
                "from": file_id,
                "to": route_id,
                "kind": "defines-route",
                "evidence": route.get("evidence"),
                "confidence": route.get("confidence"),
                "line": route.get("line"),
            }
        )
        handler_line = route.get("handler_line")
        candidates = symbols_by_location.get((file, route.get("handler")), [])
        if handler_line:
            candidates = [symbol for symbol in candidates if symbol.get("line") == handler_line]
        if len(candidates) == 1:
            symbol = candidates[0]
            edges.append(
                {
                    "from": route_id,
                    "to": add_symbol_node(symbol),
                    "kind": "handled-by",
                    "evidence": route.get("evidence"),
                    "confidence": "high" if handler_line else "medium",
                    "inferred": not bool(handler_line),
                    "line": symbol.get("line"),
                }
            )
        return route_id

    # top-level dirs
    top_dirs = Counter(PurePosixPath(p).parts[0] for p in paths if len(PurePosixPath(p).parts) > 1)
    for name, count in top_dirs.most_common(25):
        add_node(
            f"dir:{name}",
            name,
            "directory",
            evidence="import-tree",
            confidence="high",
            file_count=count,
        )

    # file nodes for key files
    key_files = [
        p
        for p in paths
        if PurePosixPath(p).name
        in {
            "main.py",
            "app.py",
            "server.py",
            "index.ts",
            "index.tsx",
            "package.json",
            "requirements.txt",
            "pyproject.toml",
        }
        or p.endswith("route.ts")
        or p.endswith("routes.py")
    ]
    for p in key_files[:80]:
        add_node(
            f"file:{p}",
            PurePosixPath(p).name,
            "file",
            path=p,
            evidence="import-tree",
            confidence="high",
        )
        top = PurePosixPath(p).parts[0] if len(PurePosixPath(p).parts) > 1 else None
        if top:
            add_node(f"dir:{top}", top, "directory", evidence="import-tree", confidence="high")
            edges.append(
                {
                    "from": f"dir:{top}",
                    "to": f"file:{p}",
                    "kind": "contains",
                    "evidence": "path",
                    "confidence": "high",
                }
            )

    for r in routes[:80]:
        add_route_node(r)

    for m in models[:80]:
        mid = f"model:{m.get('file')}:{m.get('name')}"
        add_node(
            mid,
            m.get("name"),
            "model",
            file=m.get("file"),
            line=m.get("line"),
            evidence=m.get("evidence"),
            confidence=m.get("confidence"),
        )
        if m.get("file"):
            add_node(
                f"file:{m['file']}",
                PurePosixPath(m["file"]).name,
                "file",
                path=m["file"],
                evidence="import-tree",
                confidence="high",
            )
            edges.append(
                {
                    "from": f"file:{m['file']}",
                    "to": mid,
                    "kind": "defines-model",
                    "evidence": m.get("evidence"),
                    "confidence": m.get("confidence"),
                    "line": m.get("line"),
                }
            )

    # import edges
    path_set = set(paths)
    py_mod_index = {}
    for p in paths:
        if p.endswith(".py"):
            mod = p[:-3].replace("/", ".").replace("\\", ".")
            py_mod_index[mod] = p
            py_mod_index[PurePosixPath(p).stem] = p
    for imp in imports[:400]:
        src = imp.get("from")
        tgt = imp.get("to")
        if not src or not tgt:
            continue
        src = src.replace("\\", "/")
        src_id = f"file:{src}"
        add_node(
            src_id,
            PurePosixPath(src).name,
            "file",
            path=src,
            evidence="import-tree",
            confidence="high",
        )
        resolved = None
        if tgt.startswith("."):
            resolved = _resolve_js_import(src, tgt, path_set)
        else:
            resolved = py_mod_index.get(tgt) or py_mod_index.get(tgt.split(".")[-1])
            if not resolved:
                # try js/ts package-like local path
                cand = tgt.replace("\\", "/")
                for ext in ["", ".ts", ".tsx", ".js", ".jsx", "/index.ts", "/index.tsx"]:
                    if cand + ext in path_set:
                        resolved = cand + ext
                        break
        if resolved and resolved in path_set:
            resolved = resolved.replace("\\", "/")
            dst_id = f"file:{resolved}"
            add_node(
                dst_id,
                PurePosixPath(resolved).name,
                "file",
                path=resolved,
                evidence="import-tree",
                confidence="high",
            )
            edges.append(
                {
                    "from": src_id,
                    "to": dst_id,
                    "kind": "imports",
                    "evidence": imp.get("evidence", "heuristic"),
                    "confidence": imp.get("confidence", "low"),
                }
            )
        else:
            ext_id = f"ext:{tgt}"
            if tgt and not tgt.startswith("."):
                add_node(
                    ext_id,
                    tgt,
                    "external-module",
                    evidence=imp.get("evidence", "heuristic"),
                    confidence="low",
                )
                edges.append(
                    {
                        "from": src_id,
                        "to": ext_id,
                        "kind": "depends-on",
                        "evidence": imp.get("evidence", "heuristic"),
                        "confidence": "low",
                    }
                )

    # lightweight route->model name hint edges
    model_names = {(m.get("name") or "").lower(): m for m in models}
    for r in routes[:80]:
        rpath = (r.get("path") or "").lower()
        for name, m in model_names.items():
            if name and len(name) > 3 and name.lower() in rpath:
                rid = add_route_node(r)
                mid = f"model:{m.get('file')}:{m.get('name')}"
                add_node(
                    mid,
                    m.get("name"),
                    "model",
                    file=m.get("file"),
                    evidence=m.get("evidence"),
                    confidence=m.get("confidence"),
                )
                edges.append(
                    {
                        "from": rid,
                        "to": mid,
                        "kind": "mentions-model",
                        "evidence": "name-match-heuristic",
                        "confidence": "low",
                        "inferred": True,
                    }
                )

    # symbol nodes (top-level)
    for s in symbols[:250]:
        sid = add_symbol_node(s)
        fid = f"file:{s.get('file')}"
        add_node(
            fid,
            PurePosixPath(str(s.get("file"))).name,
            "file",
            path=s.get("file"),
            evidence="import-tree",
            confidence="high",
        )
        edges.append(
            {
                "from": fid,
                "to": sid,
                "kind": "declares",
                "evidence": s.get("evidence", "ast"),
                "confidence": s.get("confidence", "medium"),
            }
        )

    # call edges (name-resolved heuristically)
    for c in calls[:400]:
        src_file = c.get("from_file")
        src_sym = c.get("from_symbol")
        dst = c.get("to")
        if not src_file or not src_sym or not dst:
            continue
        candidates = symbols_by_location.get((src_file, src_sym), [])
        if len(candidates) != 1:
            continue
        src_id = add_symbol_node(candidates[0])
        matches = symbols_by_name.get(dst.lower(), [])
        if len(matches) == 1:
            dst_id = add_symbol_node(matches[0])
            edges.append(
                {
                    "from": src_id,
                    "to": dst_id,
                    "kind": "calls",
                    "evidence": c.get("evidence", "python-ast"),
                    "confidence": "medium",
                    "line": c.get("line"),
                    "inferred": True,
                }
            )
        else:
            # unresolved call target; keep as external/unresolved node for honesty
            dst_id = f"unresolved:{dst}"
            add_node(
                dst_id,
                dst,
                "unresolved-symbol",
                evidence=c.get("evidence", "python-ast"),
                confidence="low",
            )
            edges.append(
                {
                    "from": src_id,
                    "to": dst_id,
                    "kind": "calls-maybe",
                    "evidence": "name-only-heuristic",
                    "confidence": "low",
                    "line": c.get("line"),
                    "inferred": True,
                }
            )

    # Cross-layer links are inferred by compatible methods and path segments.
    def route_segments(path):
        segments = path.split("?", 1)[0].split("#", 1)[0].strip("/").split("/")
        return tuple(
            "{id}" if re.fullmatch(r"\{[^}]+\}|\[[\w-]+\]|:[\w-]+", segment) else segment
            for segment in segments
        )

    route_index = [
        (route_segments(route["path"]), route)
        for route in routes
        if route.get("path", "").startswith("/")
    ]

    def route_match_score(call_path, route_path):
        if call_path == route_path:
            return 4
        if len(call_path) == len(route_path) and all(
            actual == expected or "{id}" in (actual, expected)
            for actual, expected in zip(call_path, route_path, strict=True)
        ):
            return 3
        return 0

    for call in api_calls[:250]:
        src = call.get("file")
        cpath = str(call.get("path") or "")
        if not src or not cpath:
            continue
        src_id = f"file:{src}"
        add_node(
            src_id,
            PurePosixPath(src).name,
            "file",
            path=src,
            evidence="import-tree",
            confidence="high",
        )
        method = call.get("method") or "ANY"
        segments = route_segments(cpath)
        matches = []
        for route_path, route in route_index:
            route_method = route.get("method") or "ANY"
            if method != "ANY" and route_method not in {method, "ANY"}:
                continue
            score = route_match_score(segments, route_path)
            if not score and segments[0] == "api" and len(segments) > 1:
                prefix_score = route_match_score(segments[1:], route_path)
                score = prefix_score - 2 if prefix_score else 0
            if score:
                matches.append(((score, method == route_method and method != "ANY"), route))
        best_score = max((score for score, _ in matches), default=None)
        best_routes = [route for score, route in matches if score == best_score]
        call_id = f"api-call:{src}:{cpath}:{call.get('line')}"
        add_node(
            call_id,
            f"{method} {cpath}",
            "api-call",
            file=src,
            line=call.get("line"),
            evidence=call.get("evidence"),
            confidence=call.get("confidence"),
        )
        edges.append(
            {
                "from": src_id,
                "to": call_id,
                "kind": "calls-api",
                "evidence": call.get("evidence"),
                "confidence": call.get("confidence"),
                "line": call.get("line"),
            }
        )
        if len(best_routes) == 1:
            best = best_routes[0]
            rid = add_route_node(best)
            edges.append(
                {
                    "from": call_id,
                    "to": rid,
                    "kind": "resolves-to-route",
                    "evidence": "method-and-path-match"
                    if best_score[1]
                    else "path-match-heuristic",
                    "confidence": "medium",
                    "inferred": True,
                    "line": call.get("line"),
                }
            )
            # also connect source file directly to route file for easier map reading
            if best.get("file"):
                rf = str(best.get("file")).replace("\\", "/")
                rf_id = f"file:{rf}"
                add_node(
                    rf_id,
                    PurePosixPath(rf).name,
                    "file",
                    path=rf,
                    evidence="import-tree",
                    confidence="high",
                )
                edges.append(
                    {
                        "from": src_id,
                        "to": rf_id,
                        "kind": "frontend-to-backend",
                        "evidence": f"api-call:{cpath}",
                        "confidence": "medium",
                        "inferred": True,
                        "line": call.get("line"),
                    }
                )
        else:
            unresolved = f"unresolved-route:{cpath}"
            add_node(
                unresolved,
                cpath,
                "unresolved-route",
                evidence=call.get("evidence"),
                confidence="low",
            )
            edges.append(
                {
                    "from": call_id,
                    "to": unresolved,
                    "kind": "unresolved",
                    "evidence": "ambiguous-route-match" if best_routes else "no-route-match",
                    "confidence": "low",
                    "inferred": True,
                }
            )

    # dedupe edges
    seen_e: set[tuple] = set()
    dedup_e: list[dict] = []
    duplicate_edges_removed = 0
    for e in edges:
        k = (e["from"], e["to"], e["kind"], e.get("line"))
        if k in seen_e:
            duplicate_edges_removed += 1
            continue
        seen_e.add(k)
        dedup_e.append(e)

    # stable ordering so node/edge identity and pagination are deterministic
    nodes.sort(
        key=lambda n: (
            str(n.get("kind") or ""),
            str(n.get("file") or ""),
            str(n.get("label") or ""),
            str(n.get("id") or ""),
        )
    )
    dedup_e.sort(
        key=lambda e: (
            str(e.get("kind") or ""),
            str(e.get("from") or ""),
            str(e.get("to") or ""),
            str(e.get("line") or ""),
        )
    )

    node_kinds = dict(Counter(str(n.get("kind") or "unknown") for n in nodes).most_common())
    edge_kinds = dict(Counter(str(e.get("kind") or "unknown") for e in dedup_e).most_common())
    node_confidence = dict(
        Counter(str(n.get("confidence") or "unknown") for n in nodes).most_common()
    )
    edge_confidence = dict(
        Counter(str(e.get("confidence") or "unknown") for e in dedup_e).most_common()
    )
    inferred_edges = sum(1 for e in dedup_e if e.get("inferred"))
    unresolved_edges = sum(
        1
        for e in dedup_e
        if str(e.get("kind") or "").startswith("unresolved")
        or e.get("kind") == "calls-maybe"
        or str(e.get("to") or "").startswith("unresolved")
    )
    nodes_missing_evidence = [str(n.get("id")) for n in nodes if not n.get("evidence")]
    edges_missing_evidence = [
        f"{e.get('from')}->{e.get('to')}:{e.get('kind')}" for e in dedup_e if not e.get("evidence")
    ]

    # hard safety cap only (real graphs are preserved; cap is reported, never silent)
    SAFETY_MAX_NODES = 5000
    SAFETY_MAX_EDGES = 12000
    capped_nodes = len(nodes) > SAFETY_MAX_NODES
    capped_edges = len(dedup_e) > SAFETY_MAX_EDGES
    safe_nodes = nodes[:SAFETY_MAX_NODES]
    safe_node_ids = {node["id"] for node in safe_nodes}
    safe_edges = [
        edge for edge in dedup_e if edge["from"] in safe_node_ids and edge["to"] in safe_node_ids
    ][:SAFETY_MAX_EDGES]

    stats = {
        "total_nodes": len(nodes),
        "total_edges": len(dedup_e),
        "returned_nodes": len(safe_nodes),
        "returned_edges": len(safe_edges),
        "duplicate_edges_removed": duplicate_edges_removed,
        "inferred_edges": inferred_edges,
        "unresolved_edges": unresolved_edges,
        "node_kinds": node_kinds,
        "edge_kinds": edge_kinds,
        "node_confidence": node_confidence,
        "edge_confidence": edge_confidence,
        "evidence_coverage": {
            "nodes_missing_evidence": len(nodes_missing_evidence),
            "edges_missing_evidence": len(edges_missing_evidence),
            "node_evidence_pct": round(
                ((len(nodes) - len(nodes_missing_evidence)) / len(nodes) * 100), 2
            )
            if nodes
            else 100.0,
            "edge_evidence_pct": round(
                ((len(dedup_e) - len(edges_missing_evidence)) / len(dedup_e) * 100), 2
            )
            if dedup_e
            else 100.0,
        },
        "safety_cap": {
            "max_nodes": SAFETY_MAX_NODES,
            "max_edges": SAFETY_MAX_EDGES,
            "nodes_capped": capped_nodes,
            "edges_capped": capped_edges,
        },
    }

    return {
        "nodes": safe_nodes,
        "edges": safe_edges,
        "mode": "static-ast+heuristic",
        "simulated": False,
        "note": "Static graph from imported source (Python AST + JS/TS heuristics + API-call matching). Edges include evidence/confidence; unresolved/dynamic/runtime-only flows may be missing or marked inferred. Node IDs are deterministic for the same source snapshot.",
        "stats": stats,
    }


def _graph_view(
    graph: dict,
    *,
    node_kinds: set[str] | None = None,
    edge_kinds: set[str] | None = None,
    min_confidence: str | None = None,
    max_nodes: int | None = None,
    max_edges: int | None = None,
) -> dict:
    """Return a deterministic filtered view of a graph without mutating source evidence.

    The full graph remains available when no filters are passed (except the safety cap
    already reported in graph.stats). Filters are for large-graph browser views.
    """
    conf_rank = {"high": 3, "medium": 2, "low": 1, "unknown": 0}
    min_rank = conf_rank.get((min_confidence or "").lower(), 0)
    nodes = list(graph.get("nodes") or [])
    edges = list(graph.get("edges") or [])

    if node_kinds:
        nodes = [n for n in nodes if str(n.get("kind") or "") in node_kinds]
    if min_rank:
        nodes = [
            n
            for n in nodes
            if conf_rank.get(str(n.get("confidence") or "unknown").lower(), 0) >= min_rank
        ]
    node_ids = {str(n.get("id")) for n in nodes}

    if edge_kinds:
        edges = [e for e in edges if str(e.get("kind") or "") in edge_kinds]
    if min_rank:
        edges = [
            e
            for e in edges
            if conf_rank.get(str(e.get("confidence") or "unknown").lower(), 0) >= min_rank
        ]
    # keep edge endpoints consistent with node view
    edges = [e for e in edges if str(e.get("from")) in node_ids and str(e.get("to")) in node_ids]

    total_nodes, total_edges = len(nodes), len(edges)
    if max_nodes is not None:
        nodes = nodes[: max(0, max_nodes)]
        node_ids = {str(n.get("id")) for n in nodes}
        edges = [
            e for e in edges if str(e.get("from")) in node_ids and str(e.get("to")) in node_ids
        ]
    if max_edges is not None:
        edges = edges[: max(0, max_edges)]

    return {
        **graph,
        "nodes": nodes,
        "edges": edges,
        "view": {
            "filters": {
                "node_kinds": sorted(node_kinds) if node_kinds else None,
                "edge_kinds": sorted(edge_kinds) if edge_kinds else None,
                "min_confidence": min_confidence or None,
                "max_nodes": max_nodes,
                "max_edges": max_edges,
            },
            "total_nodes_before_view": total_nodes,
            "total_edges_before_view": total_edges,
            "returned_nodes": len(nodes),
            "returned_edges": len(edges),
            "truncated": len(nodes) < total_nodes or len(edges) < total_edges,
        },
    }


async def project_intelligence(
    session: AsyncSession,
    *,
    tenant_id: UUID,
    project_id: UUID,
    node_kinds: set[str] | None = None,
    edge_kinds: set[str] | None = None,
    min_confidence: str | None = None,
    max_nodes: int | None = None,
    max_edges: int | None = None,
) -> dict:
    started = time.perf_counter()
    record = await session.scalar(
        select(ProjectImport)
        .where(
            ProjectImport.tenant_id == tenant_id,
            ProjectImport.project_id == project_id,
            ProjectImport.status.in_(("ready", "quarantined")),
        )
        .order_by(ProjectImport.created_at.desc(), ProjectImport.id.desc())
        .limit(1)
    )
    if record is None:
        return {
            "project_id": str(project_id),
            "import_id": None,
            "status": "no_import",
            "files": 0,
            "languages": [],
            "frameworks": [],
            "routes": [],
            "models": [],
            "entrypoints": [],
            "symbols": [],
            "imports": [],
            "manifests": [],
            "graph": {
                "nodes": [],
                "edges": [],
                "mode": "none",
                "simulated": False,
                "note": "No import found.",
                "stats": {
                    "total_nodes": 0,
                    "total_edges": 0,
                    "returned_nodes": 0,
                    "returned_edges": 0,
                },
                "view": {
                    "filters": {},
                    "total_nodes_before_view": 0,
                    "total_edges_before_view": 0,
                    "returned_nodes": 0,
                    "returned_edges": 0,
                    "truncated": False,
                },
            },
            "limitations": ["No import found. Upload a ZIP or import a GitHub repo first."],
            "index_meta": {
                "mode": "none",
                "persisted": False,
                "source": "none",
                "generation_ms": round((time.perf_counter() - started) * 1000, 2),
            },
        }

    files_meta = list((record.meta or {}).get("files", []) or [])
    paths = sorted({str(item["path"]) for item in files_meta if item and item.get("path")})
    ext_counter = Counter(PurePosixPath(p).suffix.lower() for p in paths if PurePosixPath(p).suffix)
    languages = list(record.languages or [])
    root = import_dir(tenant_id, record.id).resolve()
    source_available = root.is_dir()
    analysis = await asyncio.to_thread(_index_snapshot, paths, root, source_available)
    frameworks = analysis["frameworks"]
    routes = analysis["routes"]
    models = analysis["models"]
    symbols = analysis["symbols"]
    imports = analysis["imports"]
    calls = analysis["calls"]
    entrypoints = analysis["entrypoints"]
    api_calls = analysis["api_calls"]
    manifests = analysis["manifests"]
    graph = analysis["graph"]
    top_dirs = Counter(PurePosixPath(p).parts[0] for p in paths if len(PurePosixPath(p).parts) > 1)

    limitations = [
        "Static best-effort analysis (Python AST + heuristics). Not a full compiler-grade semantic index.",
        "JS/TS symbol/call extraction is regex-based and may miss dynamic patterns.",
        "Runtime flows require OpenTelemetry traces; none ingested unless configured.",
        "Only imported files are analyzed; excluded/binary/oversized files may be omitted.",
    ]
    if record.status == "quarantined":
        limitations.append("Import was quarantined by safety checks; analysis may be partial.")
    if not source_available:
        limitations.append(
            "The source snapshot is unavailable. Graph coverage is limited to import metadata."
        )

    call_edges = [
        e for e in (graph.get("edges") or []) if e.get("kind") in ("calls", "calls-maybe")
    ]
    generation_ms = round((time.perf_counter() - started) * 1000, 2)
    graph_full = graph
    graph = _graph_view(
        graph_full,
        node_kinds=node_kinds,
        edge_kinds=edge_kinds,
        min_confidence=min_confidence,
        max_nodes=max_nodes,
        max_edges=max_edges,
    )
    limitations = list(limitations)
    stats = graph.get("stats") or {}
    if stats.get("safety_cap", {}).get("nodes_capped") or stats.get("safety_cap", {}).get(
        "edges_capped"
    ):
        limitations.append(
            "Graph hit a safety cap; full counts are reported in graph.stats and the cap can be raised after investigation."
        )
    if graph.get("view", {}).get("truncated"):
        limitations.append(
            "Graph view is filtered/truncated by request parameters; omit filters to get the full graph."
        )
    result = {
        "project_id": str(project_id),
        "import_id": str(record.id),
        "status": record.status,
        "files": len(paths),
        "total_bytes": record.total_bytes,
        "languages": languages,
        "extensions": dict(ext_counter.most_common(20)),
        "frameworks": frameworks,
        "routes": routes[:200],
        "models": models[:200],
        "entrypoints": entrypoints[:100],
        "symbols": symbols[:500],
        "imports": imports[:500],
        "calls": calls[:500],
        "api_calls": api_calls[:300],
        "call_edges_count": len(call_edges),
        "manifests": list(manifests.keys()),
        "top_directories": [{"name": n, "files": c} for n, c in top_dirs.most_common(20)],
        "graph": graph,
        "limitations": limitations,
        "index_meta": {
            "mode": "static-ast+heuristic",
            "persisted": True,
            "source": "latest_import",
            "source_available": source_available,
            "files_indexed": len(paths),
            "symbols_indexed": len(symbols),
            "imports_indexed": len(imports),
            "calls_indexed": len(calls),
            "api_calls_indexed": len(api_calls),
            "routes_indexed": len(routes),
            "models_indexed": len(models),
            "graph_nodes": len(graph_full.get("nodes") or []),
            "graph_edges": len(graph_full.get("edges") or []),
            "generation_ms": generation_ms,
        },
    }
    # persist lightweight index metadata for drilldown/history (no fake scan results)
    try:
        meta = dict(record.meta or {})
        meta["intelligence_index"] = {
            "generated_at": __import__("datetime")
            .datetime.now(__import__("datetime").timezone.utc)
            .isoformat(),
            "files": len(paths),
            "symbols": len(symbols),
            "imports": len(imports),
            "calls": len(calls),
            "api_calls": len(api_calls),
            "routes": len(routes),
            "models": len(models),
            "graph_nodes": len(graph_full.get("nodes") or []),
            "graph_edges": len(graph_full.get("edges") or []),
            "mode": graph_full.get("mode"),
            "generation_ms": generation_ms,
        }
        record.meta = meta
        await session.flush()
    except Exception:
        # index persistence is best-effort; analysis result is still real
        result["index_meta"]["persisted"] = False
    return result


def _index_snapshot(paths: list[str], root: Path, source_available: bool) -> dict:
    manifests = {}

    @lru_cache(maxsize=512)
    def read_source(path, limit):
        return _safe_read(root, path, limit) if source_available else None

    manifest_names = {
        "package.json",
        "requirements.txt",
        "pyproject.toml",
        "go.mod",
        "Cargo.toml",
        "pom.xml",
        "compose.yaml",
        "docker-compose.yml",
        "Dockerfile",
    }
    for p in paths:
        if PurePosixPath(p).name in manifest_names and PurePosixPath(p).name not in [
            PurePosixPath(k).name for k in manifests.keys()
        ]:
            text = read_source(p, 256_000)
            if text is not None:
                manifests[p] = text
    frameworks = _detect_frameworks(manifests, paths)
    routes = _detect_routes(paths, root, read_source=read_source)
    models = _detect_models(paths, root, read_source=read_source)

    symbols = []
    imports = []
    calls = []
    entrypoints = []
    for pth in paths:
        lp = pth.lower()
        name = PurePosixPath(pth).name.lower()
        if name in {
            "main.py",
            "app.py",
            "server.py",
            "manage.py",
            "index.ts",
            "index.tsx",
            "index.js",
        }:
            entrypoints.append(
                {
                    "file": pth,
                    "kind": "entrypoint",
                    "evidence": "filename convention",
                    "confidence": "medium",
                }
            )
        if lp.endswith(".py"):
            text = read_source(pth, 120_000)
            if not text:
                continue
            sym, imps, py_calls = _python_symbols_and_imports(text, pth)
            symbols.extend(sym)
            imports.extend(imps)
            calls.extend(py_calls)
        elif lp.endswith((".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs")):
            text = read_source(pth, 120_000)
            if not text:
                continue
            sym, imps, js_calls = _js_symbols_and_imports(text, pth)
            symbols.extend(sym)
            imports.extend(imps)
            calls.extend(js_calls)

    api_calls = _detect_api_calls(paths, root, read_source=read_source)
    graph = _build_graph(
        paths=paths,
        imports=imports,
        routes=routes,
        models=models,
        entrypoints=entrypoints,
        calls=calls,
        symbols=symbols,
        api_calls=api_calls,
    )
    return {
        "frameworks": frameworks,
        "routes": routes,
        "models": models,
        "entrypoints": entrypoints,
        "symbols": symbols,
        "imports": imports,
        "calls": calls,
        "api_calls": api_calls,
        "manifests": manifests,
        "graph": graph,
    }
