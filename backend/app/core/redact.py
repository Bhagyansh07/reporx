"""Secret redaction.

Never log a provider key, token, JWT, or high-entropy blob. This module is the
single place that knows what a secret looks like. It is intentionally
conservative: over-redacting a log line is cheaper than leaking a key.

`scan_secrets` returns only `(line, rule)` pairs. The matched value is never
returned, so import findings can be stored and shown without leaking the key.
"""

from __future__ import annotations

import re
from pathlib import PurePosixPath

REDACTED = "[REDACTED]"

# (rule name, compiled pattern). Keep names stable: they are stored in imports.
_RULES: tuple[tuple[str, re.Pattern[str]], ...] = (
    ("openai_key", re.compile(r"\bsk-[A-Za-z0-9_\-]{16,}\b")),
    ("anthropic_key", re.compile(r"\bsk-ant-[A-Za-z0-9_\-]{16,}\b")),
    ("github_token", re.compile(r"\bgh[pousr]_[A-Za-z0-9]{20,}\b")),
    ("github_pat", re.compile(r"\bgithub_pat_[A-Za-z0-9_]{20,}\b")),
    ("aws_access_key", re.compile(r"\bAKIA[0-9A-Z]{16}\b")),
    ("google_api_key", re.compile(r"\bAIza[0-9A-Za-z_\-]{30,}\b")),
    ("groq_key", re.compile(r"\bgsk_[A-Za-z0-9]{20,}\b")),
    ("slack_token", re.compile(r"\bxox[baprs]-[A-Za-z0-9\-]{10,}\b")),
    (
        "jwt",
        re.compile(r"\beyJ[A-Za-z0-9_\-]{10,}\.[A-Za-z0-9_\-]{10,}\.[A-Za-z0-9_\-]{10,}\b"),
    ),
    ("bearer", re.compile(r"(?i)\b(bearer)\s+[A-Za-z0-9._\-]{20,}")),
    (
        "assignment",
        re.compile(
            r"""(?i)(?:\b(?:api[_-]?key|secret|token|password)\b|"""
            r"""(?P<key_quote>['"])(?:api[_-]?key|secret|token|password)(?P=key_quote))"""
            r"[ \t]*[:=][ \t]*(?P<value>"
            r"""(?P<quote>['"])(?:\\[^\r\n]|(?!(?P=quote))[^\\\r\n]){8,}(?P=quote)"""
            r"|"
            # unquoted literal: token-like, no dots/parens (avoids env lookups like process.env.X / os.environ.get())
            r"(?!string\b|number\b|boolean\b|null\b|none\b|undefined\b|true\b|false\b|optional\b|any\b|object\b|dict\b|list\b|str\b|int\b|bytes\b|uuid\b|promise\b|callable\b|mapping\b|sequence\b|path\b)"
            r"(?![A-Z]+(?:_[A-Z]+)+(?![A-Za-z0-9_\-+=/.]))"
            r"(?=[A-Za-z0-9_\-+=/]*[0-9_\-+=/])[A-Za-z0-9_\-+=/]{16,}(?![A-Za-z0-9_\-+=/.])"
            r")"
        ),
    ),
    # long hex (bundle/key digests are redacted in logs, never in API payloads)
    ("long_hex", re.compile(r"\b[0-9a-f]{40,}\b")),
)

_ACTION_PIN = re.compile(
    r"""(?m)^[ \t]*(?:-[ \t]+)?uses:[ \t]*['"]?[\w.-]+/[\w./-]+@([a-f0-9]{40})"""
    r"""['"]?[ \t]*(?:#[^\r\n]*)?\r?$"""
)

# Public names so findings can tell a secret from a taint rule without
# importing the private pattern table.
SECRET_RULE_NAMES: frozenset[str] = frozenset(rule for rule, _ in _RULES)


def _action_pin_offsets(text: str, source_path: str | None) -> set[int]:
    if not source_path:
        return set()
    path = PurePosixPath(source_path)
    if path.parent.as_posix() != ".github/workflows" or path.suffix not in {".yml", ".yaml"}:
        return set()
    return {match.start(1) for match in _ACTION_PIN.finditer(text)}


def scan_secrets(text: str, *, source_path: str | None = None) -> list[tuple[int, str]]:
    """Return `(line_number, rule_name)` for every secret-like match.

    Values are deliberately not returned. Store findings as `file:line` plus the
    rule name only (brain/06_INGESTION_SPEC.md §4).
    """
    if not text:
        return []
    hits: list[tuple[int, str]] = []
    action_pins = _action_pin_offsets(text, source_path)
    for rule, pattern in _RULES:
        for match in pattern.finditer(text):
            if rule == "long_hex" and match.start() in action_pins:
                continue
            line = text.count("\n", 0, match.start()) + 1
            hits.append((line, rule))
    hits.sort(key=lambda hit: (hit[0], hit[1]))
    return hits


def redact(text: str, *, source_path: str | None = None) -> str:
    """Return `text` with anything that looks like a secret replaced."""
    if not text:
        return text
    out = text
    for rule, pattern in _RULES:
        if rule == "assignment":
            out = pattern.sub(
                lambda m: (
                    m[0][: m.start("value") - m.start()]
                    + (m["quote"] or "")
                    + REDACTED
                    + (m["quote"] or "")
                ),
                out,
            )
        elif rule == "long_hex":
            pins = _action_pin_offsets(out, source_path)
            out = pattern.sub(
                lambda m, pin_offsets=pins: m[0] if m.start() in pin_offsets else REDACTED, out
            )
        else:
            out = pattern.sub(REDACTED, out)
    return out


def redact_obj(value: object) -> object:
    """Recursively redact strings inside dicts and lists."""
    if isinstance(value, str):
        return redact(value)
    if isinstance(value, dict):
        return {key: redact_obj(item) for key, item in value.items()}
    if isinstance(value, list):
        return [redact_obj(item) for item in value]
    return value
