# 08 — UI Spec

Status: 🟢 ACTIVE. Full prompt in `docs/MASTER_PROMPT.md` Parts A and A2.

## 1. Routes

| Route | Purpose |
|-------|---------|
| `/` | Landing (16 sections) |
| `/docs` | Docs index |
| `/login`, `/signup` | Auth |
| `/legal/privacy` | Short privacy note |
| `/report` | Academic project summary |
| `/projects` | Project picker in shell |
| `/workspace/[projectId]` | Main IDE shell |
| `/present/[projectId]` | Full-screen demo mode |

Deep link: `/workspace/[projectId]?view=build&tab=workflow.graph&node=api`

## 2. Landing sections

Nav, Hero, Problem, Solution flow, Live graph teaser, Feature grid (6), How it works (8 tabs), Security gate showcase, Spec system showcase, Security section, Use cases, Architecture, Comparison, FAQ (8), Final CTA, Footer.

## 3. Workspace

Layout: title bar 35px, activity bar 48px, sidebar 260px, tabs, breadcrumb, editor/canvas, bottom panel 220px, status bar 24px.

Activity views: `PRJ` Projects, `BLD` Build, `SPC` Spec, `PRF` Proof, `AUD` Audit, `SEC` Security, `API` Providers + mesh.

Pinned tabs: `brief.md`, `spec.json`, `workflow.graph`, `audit.log`, `proof.report`. Dynamic: `node://<key>`, `finding://<id>`, `design.md`, `tasks.md`, `apis.json`.

Node: 220px, dark surface, status dot, label, kind tag, detail, footer, 9px handles. States queued/running/passed/failed/blocked. Findings badge. Right-click menu.

Evidence drawer: 380px, Input, Action, Rule, Output, Sources, Cost, Findings, Why this step.

## 4. Design tokens

Light landing: bg `#F7F8FA`, panel `#FFFFFF`, border `#D7DCE3`, text `#111827`, muted `#5B6572`, accent `#0F766E`.

Dark app: bg `#1E1E1E`, surface `#252526`, raised `#2D2D2D`, border `#3C3C3C`, text `#E5E5E5`, body `#CCCCCC`, muted `#8A8A8A`, accent `#007ACC`.

Status: ok `#89D185`, run `#3794FF`, warn `#CCA700`, err `#F14C4C`, queued `#6E6E6E`.

Fonts: Inter/system UI 13px, monospace 12px for logs and hashes. Radius 4/6/8. No shadows above 0.35 alpha.

## 5. Required states

Every view: empty, loading, error, success, blocked, permission-denied.

Empty state = one sentence + primary action. Error state = plain language + what to do next + request id.

## 6. Interaction

- `Ctrl+K` palette, `Ctrl+W` close tab, `Ctrl+Enter` run, `Esc` close drawer, arrows in present mode.
- Risky buttons amber with confirm. Destructive red with confirm.
- Toasts 3s max: "Proof exported", "Chain verified", "Fallback active".
- No dead ends: a failed node always offers inspect, retry, or fix prompt.

## 7. Accessibility

Focus visible, tab order logical, ARIA labels on icon buttons, contrast ≥ 4.5:1 for body text, `prefers-reduced-motion` respected, no color-only status (dot + text).

## 8. Forbidden

Chat bubbles, robots, sparkles, purple gradients, glassmorphism, emoji as icons, fake "thinking" spinners, stock photos, "Ask AI anything" copy.
