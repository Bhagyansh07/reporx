"""Static codebase intelligence from an imported project (honest, best-effort).

This is deterministic analysis over imported files. It uses Python AST when
possible and path/regex heuristics for other languages. It does not claim full
compiler-grade semantic indexing.
"""

from __future__ import annotations

import ast
import re
import time
from collections import Counter, defaultdict
from pathlib import PurePosixPath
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

ROUTE_PATTERNS = [
    (
        re.compile(r"@(?:app|router)\.(get|post|put|patch|delete)\((['\"])([^'\"]+)\2"),
        "fastapi-route",
    ),
    (
        re.compile(r"\b(router|app)\.(get|post|put|patch|delete)\((['\"])([^'\"]+)\2"),
        "express-route",
    ),
]
MODEL_PATTERNS = [
    re.compile(r"class\s+([A-Za-z_][A-Za-z0-9_]*)\s*\([^)]*Base[^)]*\)\s*:"),
    re.compile(r"class\s+([A-Za-z_][A-Za-z0-9_]*)\s*\(models\.Model\)\s*:"),
    re.compile(r"model\s+([A-Za-z_][A-Za-z0-9_]*)\s*\{"),
]
IMPORT_RE = re.compile(
    r"^[ \t]*(?:from\s+([A-Za-z0-9_\.]+)\s+import|import\s+([A-Za-z0-9_\.]+))", re.MULTILINE
)


def _safe_read(root, rel_path: str, limit: int = 200_000) -> str | None:
    target = root.joinpath(*PurePosixPath(rel_path).parts)
    try:
        if not target.exists() or not target.is_file() or target.stat().st_size > limit:
            return None
        return target.read_text(encoding="utf-8", errors="ignore")
    except Exception:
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


def _detect_routes(files: list[str], root) -> list[dict[str, object]]:
    routes = []
    for f in files:
        p = f.replace("\\", "/")
        lp = p.lower()
        if lp.endswith(("route.ts", "route.js")) and "/app/api/" in lp:
            api_path = "/" + lp.split("/app/", 1)[1].rsplit("/route.", 1)[0]
            routes.append(
                {
                    "path": api_path,
                    "file": p,
                    "kind": "next-route-handler",
                    "method": "ANY",
                    "evidence": "file convention",
                    "confidence": "high",
                }
            )
            continue
        if not lp.endswith((".py", ".js", ".ts", ".tsx")):
            continue
        text = _safe_read(root, p, limit=120_000)
        if not text:
            continue
        for rx, kind in ROUTE_PATTERNS:
            for m in rx.finditer(text):
                method = m.group(1).upper() if m.lastindex and m.lastindex >= 1 else "ANY"
                route_path = (
                    m.group(3) if m.lastindex and m.lastindex >= 3 else m.group(m.lastindex)
                )
                routes.append(
                    {
                        "path": route_path,
                        "file": p,
                        "kind": kind,
                        "method": method,
                        "evidence": "decorator/call pattern",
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


def _detect_models(files: list[str], root) -> list[dict[str, object]]:
    out = []
    for f in files:
        p = f.replace("\\", "/")
        lp = p.lower()
        if lp.endswith("schema.prisma"):
            text = _safe_read(root, p, limit=200_000) or ""
            for m in re.finditer(r"^model\s+([A-Za-z_][A-Za-z0-9_]*)\s*\{", text, re.MULTILINE):
                out.append(
                    {
                        "name": m.group(1),
                        "file": p,
                        "kind": "prisma-model",
                        "evidence": "prisma schema",
                        "confidence": "high",
                    }
                )
            continue
        if not lp.endswith((".py", ".ts", ".js")):
            continue
        if not ("/models" in lp or lp.endswith("models.py") or "entity" in lp or "schema" in lp):
            continue
        text = _safe_read(root, p, limit=120_000)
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


def _detect_api_calls(files: list[str], root) -> list[dict]:
    """Detect frontend fetch/axios/api-client calls to backend-style paths."""
    out = []
    call_re = re.compile(
        r"""(?:fetch|axios\.(?:get|post|put|patch|delete)|api\.(?:get|post|put|patch|delete|request)|request)\(\s*([`'"])(/api[^`'"]+|/projects/[^`'"]+|/runs/[^`'"]+|/imports/[^`'"]+)\1""",
        re.I,
    )
    # also catch template strings like `/projects/${id}/intelligence`
    tpl_re = re.compile(r"""(?:fetch|request)\(\s*`([^`]*\$\{[^`]*\}[^`]*)`""", re.I)
    for f in files:
        lp = f.lower()
        if not lp.endswith((".ts", ".tsx", ".js", ".jsx")):
            continue
        text = _safe_read(root, f, limit=120_000)
        if not text:
            continue
        for m in call_re.finditer(text):
            path = m.group(2)
            line = text[: m.start()].count("\n") + 1
            method = "ANY"
            before = text[max(0, m.start() - 40) : m.start()].lower()
            for mm in ["get", "post", "put", "patch", "delete"]:
                if mm in before:
                    method = mm.upper()
                    break
            out.append(
                {
                    "file": f.replace("\\", "/"),
                    "path": path,
                    "line": line,
                    "method": method,
                    "evidence": "frontend-api-call",
                    "confidence": "medium",
                }
            )
        for m in tpl_re.finditer(text):
            raw = m.group(1)
            # normalize template to route-like pattern
            norm = re.sub(r"\$\{[^}]+\}", "{id}", raw)
            if (
                "/api/" in norm
                or norm.startswith("/projects")
                or norm.startswith("/runs")
                or norm.startswith("/imports")
            ):
                line = text[: m.start()].count("\n") + 1
                out.append(
                    {
                        "file": f.replace("\\", "/"),
                        "path": norm,
                        "line": line,
                        "method": "ANY",
                        "evidence": "frontend-template-api-call",
                        "confidence": "medium",
                    }
                )
    # dedupe
    seen = set()
    dedup = []
    for a in out:
        k = (a["file"], a["path"], a.get("line"))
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
    seen_nodes = set()

    def add_node(id_, label, kind, **meta):
        if id_ in seen_nodes:
            # enrich existing node metadata
            for n in nodes:
                if n.get("id") == id_:
                    for k, v in meta.items():
                        if v is not None and (n.get(k) is None or n.get(k) == ""):
                            n[k] = v
            return
        seen_nodes.add(id_)
        nodes.append({"id": id_, "label": label, "kind": kind, **meta})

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
        rid = f"route:{r.get('method', 'ANY')}:{r.get('path')}:{r.get('file')}"
        add_node(
            rid,
            f"{r.get('method', 'ANY')} {r.get('path')}",
            "route",
            file=r.get("file"),
            evidence=r.get("evidence"),
            confidence=r.get("confidence"),
        )
        if r.get("file"):
            add_node(
                f"file:{r['file']}",
                PurePosixPath(r["file"]).name,
                "file",
                path=r["file"],
                evidence="import-tree",
                confidence="high",
            )
            edges.append(
                {
                    "from": f"file:{r['file']}",
                    "to": rid,
                    "kind": "defines-route",
                    "evidence": r.get("evidence"),
                    "confidence": r.get("confidence"),
                }
            )

    for m in models[:80]:
        mid = f"model:{m.get('file')}:{m.get('name')}"
        add_node(
            mid,
            m.get("name"),
            "model",
            file=m.get("file"),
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
                rid = f"route:{r.get('method', 'ANY')}:{r.get('path')}:{r.get('file')}"
                mid = f"model:{m.get('file')}:{m.get('name')}"
                add_node(
                    rid,
                    f"{r.get('method', 'ANY')} {r.get('path')}",
                    "route",
                    file=r.get("file"),
                    evidence=r.get("evidence"),
                    confidence=r.get("confidence"),
                )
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
        sid = f"sym:{s.get('file')}:{s.get('name')}:{s.get('line')}"
        add_node(
            sid,
            s.get("name"),
            s.get("kind", "symbol"),
            file=s.get("file"),
            line=s.get("line"),
            end_line=s.get("end_line"),
            evidence=s.get("evidence"),
            confidence=s.get("confidence"),
        )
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
    sym_index = defaultdict(list)
    for s in symbols:
        sym_index[(s.get("name") or "").lower()].append(s)
    for c in calls[:400]:
        src_file = c.get("from_file")
        src_sym = c.get("from_symbol")
        dst = c.get("to")
        if not src_file or not src_sym or not dst:
            continue
        src_id = f"sym:{src_file}:{src_sym}:{next((s.get('line') for s in symbols if s.get('file') == src_file and s.get('name') == src_sym), None)}"
        # only add if src symbol node exists
        if src_id not in seen_nodes:
            # try fallback without line
            candidates = [
                f"sym:{src_file}:{src_sym}:{s.get('line')}"
                for s in symbols
                if s.get("file") == src_file and s.get("name") == src_sym
            ]
            src_id = candidates[0] if candidates else None
        if not src_id:
            continue
        matches = sym_index.get((dst or "").lower(), [])
        if len(matches) == 1:
            m = matches[0]
            dst_id = f"sym:{m.get('file')}:{m.get('name')}:{m.get('line')}"
            add_node(
                dst_id,
                m.get("name"),
                m.get("kind", "symbol"),
                file=m.get("file"),
                line=m.get("line"),
                evidence=m.get("evidence"),
                confidence=m.get("confidence"),
            )
            edges.append(
                {
                    "from": src_id,
                    "to": dst_id,
                    "kind": "calls",
                    "evidence": c.get("evidence", "python-ast"),
                    "confidence": "medium",
                    "line": c.get("line"),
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

    # frontend API call -> backend route edges
    route_index = []
    for r in routes:
        rp = str(r.get("path") or "")
        route_index.append((rp, r))

    def _route_match_score(call_path: str, route_path: str) -> int:
        # normalize: frontend may call /api/... while route may be /projects/... (FastAPI mounted under /api)
        cp = call_path
        if cp.startswith("/api/"):
            cp2 = cp[4:]  # remove /api prefix
        else:
            cp2 = cp
        # exact
        if cp2 == route_path or cp == route_path:
            return 100
        # template/param normalization
        cp_norm = re.sub(r"\{[^}]+\}", "{id}", cp2)
        rp_norm = re.sub(r"\{[^}]+\}", "{id}", route_path)
        if cp_norm == rp_norm:
            return 90
        # prefix containment for parameterized paths
        cp_parts = [p for p in cp_norm.split("/") if p]
        rp_parts = [p for p in rp_norm.split("/") if p]
        if len(cp_parts) == len(rp_parts) and all(
            a == b or a == "{id}" or b == "{id}" for a, b in zip(cp_parts, rp_parts, strict=False)
        ):
            return 80
        # loose contains (last resort)
        if route_path and route_path in cp2:
            return 60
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
        best = None
        best_score = 0
        for rp, r in route_index:
            score = _route_match_score(cpath, rp)
            if score > best_score:
                best_score = score
                best = r
        call_id = f"api-call:{src}:{cpath}:{call.get('line')}"
        add_node(
            call_id,
            f"{call.get('method', 'ANY')} {cpath}",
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
        if best and best_score >= 60:
            rid = f"route:{best.get('method', 'ANY')}:{best.get('path')}:{best.get('file')}"
            add_node(
                rid,
                f"{best.get('method', 'ANY')} {best.get('path')}",
                "route",
                file=best.get("file"),
                evidence=best.get("evidence"),
                confidence=best.get("confidence"),
            )
            edges.append(
                {
                    "from": call_id,
                    "to": rid,
                    "kind": "resolves-to-route",
                    "evidence": "path-match-heuristic",
                    "confidence": "high" if best_score >= 90 else "medium",
                    "inferred": best_score < 90,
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
                        "confidence": "medium" if best_score >= 80 else "low",
                        "inferred": best_score < 90,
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
                    "evidence": "no-route-match",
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
    safe_edges = dedup_e[:SAFETY_MAX_EDGES]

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
        .order_by(ProjectImport.created_at.desc())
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
    paths = [str((it or {}).get("path") or "") for it in files_meta if (it or {}).get("path")]
    ext_counter = Counter(PurePosixPath(p).suffix.lower() for p in paths if PurePosixPath(p).suffix)
    languages = list(record.languages or [])
    manifests = {}
    root = import_dir(tenant_id, record.id)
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
            text = _safe_read(root, p, limit=256_000)
            if text is not None:
                manifests[p] = text
    frameworks = _detect_frameworks(manifests, paths)
    routes = _detect_routes(paths, root)
    models = _detect_models(paths, root)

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
            text = _safe_read(root, pth, limit=120_000)
            if not text:
                continue
            sym, imps, py_calls = _python_symbols_and_imports(text, pth)
            symbols.extend(sym)
            imports.extend(imps)
            calls.extend(py_calls)
        elif lp.endswith((".ts", ".tsx", ".js", ".jsx", ".mjs", ".cjs")):
            text = _safe_read(root, pth, limit=120_000)
            if not text:
                continue
            sym, imps, js_calls = _js_symbols_and_imports(text, pth)
            symbols.extend(sym)
            imports.extend(imps)
            calls.extend(js_calls)

    api_calls = _detect_api_calls(paths, root)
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
    top_dirs = Counter(PurePosixPath(p).parts[0] for p in paths if len(PurePosixPath(p).parts) > 1)

    limitations = [
        "Static best-effort analysis (Python AST + heuristics). Not a full compiler-grade semantic index.",
        "JS/TS symbol/call extraction is regex-based and may miss dynamic patterns.",
        "Runtime flows require OpenTelemetry traces; none ingested unless configured.",
        "Only imported files are analyzed; excluded/binary/oversized files may be omitted.",
    ]
    if record.status == "quarantined":
        limitations.append("Import was quarantined by safety checks; analysis may be partial.")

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
