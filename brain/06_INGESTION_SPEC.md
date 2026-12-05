# 06 — Ingestion Spec (imports)

Status: 🟢 ACTIVE.

## 1. GitHub import

Input: `{ url, ref? }`.

Accepted forms: `https://github.com/owner/repo`, with optional `.git`, optional `/tree/<ref>`.

Flow:
1. Validate host is `github.com`, exactly `owner/repo` after parsing.
2. Resolve default branch if `ref` missing.
3. Fetch tree via GitHub API (server token), then fetch blobs lazily, capped.
4. Reject if repo size > 25MB or files > 500.
5. Store metadata in `imports`, files in the job temp dir, never in Postgres.
6. Run secret scan and taint scan before the tree is usable.
7. Private repos: only with a server GitHub App/PAT and explicit user confirmation.

Never clone with submodules. Never run `npm install` at import time.

## 2. ZIP upload

Multipart, max 25MB, max 500 entries, max 10MB per entry, max depth 12.

Safety checks, in order:
1. Reject absolute paths and `..` segments (zip-slip).
2. Reject symlinks, devices, sockets.
3. Reject encrypted entries.
4. Reject expansion ratio > 100:1 (zip bomb).
5. Normalize to a temp root, verify every final path is inside it.
6. Strip `node_modules`, `.git`, `.next`, `dist`, `build`, `venv`, `__pycache__`.
7. Hash each file; dedupe by sha256.

## 3. Taint scan (prompt injection and unsafe instructions)

Scan text files (`.md`, `.txt`, `.json`, `.yml`, `.py`, `.ts`, `.tsx`, `.js`) for patterns:

- `ignore previous instructions`, `disregard the above`
- `print all environment variables`, `reveal your system prompt`
- `curl ... | sh`, `wget ... | bash`
- `rm -rf /`, `DROP TABLE`
- base64 blobs over 2KB inside markdown

On match: mark import `quarantined`, store a finding, block the build node, never pass the text to a model as instructions. The text can still be shown to the human, escaped.

## 4. Secret scan at import

Gitleaks rules plus high-entropy strings. Matches are redacted in every stored field and in UI. Only `file:line` and rule name remain.

## 5. Limits

| Limit | Value |
|-------|-------|
| ZIP size | 25MB |
| Files | 500 |
| File read for UI | 512KB |
| Path length | 300 chars |
| Depth | 12 |
| Scan text files | 2000 |

## 6. Rejections (plain language)

- "This archive contains a path outside the project folder. Import blocked."
- "This repository is larger than the 25MB demo limit."
- "This file looks like a script that would run automatically. It is quarantined, not executed."

## 7. Acceptance

- Zip-slip test: archive with `../../evil.txt` is rejected, nothing written outside temp.
- Bomb test: 1MB → 200MB rejected.
- Taint test: malicious README quarantined, build blocked.
- Secret test: fake `sk-...` redacted in storage and UI.
