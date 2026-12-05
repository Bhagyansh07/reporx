# 01 — PRD (Product Requirements)

Status: 🟢 ACTIVE.

## 1. Problem

AI tools now generate working-looking apps in hours. The verification half is missing:

- Nobody can say which step of a build was actually checked.
- "It works" is a claim, not evidence.
- When a run breaks, there is no replay.
- AI-generated code ships with secrets, injection bugs, hallucinated packages and missing tenant isolation.

Existing tools cover pieces: AI builders generate, CI runs tests, scanners find issues. Nothing ties a single build run to a spec, a live graph, a security gate, and a signed, replayable proof.

## 2. Product

RepoRx is a console where one build run produces five artifacts you can defend:

1. **Spec** — requirements, design, tasks, project rules.
2. **Live graph** — the run as a DAG, every node with status and evidence.
3. **Sandbox run** — capped, network-off execution with captured output.
4. **Security gate** — SAST, secrets, dependency, RLS findings mapped to nodes.
5. **Proof + audit** — score, hash chain, signed `.reporx` bundle, replay.

## 3. Users

| User | Need |
|------|------|
| Student builder | Ship a project they can defend in a viva |
| Reviewer / teacher | See which step ran, why, with evidence |
| Hackathon team | Demo the build process, not just the output |
| Platform team | A standard proof gate for AI-generated internal tools |

## 4. Core features (P0, must work)

| ID | Feature |
|----|---------|
| F1 | Landing page explaining the product, with proof and security showcase |
| F2 | Auth, two tenants, RBAC (owner/editor/viewer) |
| F3 | Project create, list, open in workspace |
| F4 | Import: public GitHub URL, ZIP upload with safe extraction |
| F5 | Clarify questions + spec triad (requirements/design/tasks) + constitution |
| F6 | Spec export: `.cursorrules`, `AGENTS.md`, `SKILL.md`, `CLAUDE.md`, master prompt |
| F7 | Live DAG run with SSE, node states, evidence drawer |
| F8 | Pause/kill worker, resume from checkpoint |
| F9 | Approval gate for risky actions |
| F10 | Security gate: Semgrep, Gitleaks, dependency existence, RLS isolation test |
| F11 | Findings mapped to file:line and node, with fix prompt |
| F12 | Proof score computed from evidence |
| F13 | Audit hash chain, verify, tamper demo, fork |
| F14 | `.reporx` export and offline verify |
| F15 | BYOK provider registry with encrypted keys and fallback chain |
| F16 | Present mode for the demo |

## 5. P1 (only if P0 is stable)

- Live trace overlay (OTel spans, latency heatmap)
- Cost meter per node
- Command palette
- Torch/contrast toggle

## 6. Out of scope (hard)

Autonomous coding agents, PR auto-fix, repo health/churn map, architecture-only explorer, blast radius, duplicate code radar, ER migration tracker, voice/audio, mobile/Electron, Kubernetes, billing, marketplace, model training, arbitrary frameworks, cloud sandbox, VS Code extension, MCP server, compliance certification claims.

## 7. Success criteria

- A judge can follow the 5-minute script without a dead end.
- Every score on screen opens evidence.
- Tamper test visibly breaks the chain.
- Export → verify round-trips.
- Zero keys still runs the full flow.
- No secret appears in logs or API responses.
- Two tenants see zero cross-tenant rows.

## 8. Demo scenarios

1. Clinic booking, clean run, 86/100.
2. Malicious README, blocked before sandbox.
3. Vulnerable sample with SQL injection + fake key, gate blocks proof.
4. Worker kill and resume mid-run.
5. Tamper, chain break, restore.
6. Kill provider key, fallback engages.
