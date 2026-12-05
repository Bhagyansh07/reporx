# 23 — UI Skills Playbook (ui-skills.com)

Status: 🟢 ACTIVE. Source: `https://www.ui-skills.com/` (curated catalog, CLI + MCP). Reviewed 2026-12-04.

RepoRx's frontend is built in Antigravity. This file tells Antigravity which UI skills to load, what they are allowed to change, and the concrete design-engineering rules that must survive every rewrite.

## 1. What the catalog is

- A curated index of design-engineering skills from many authors, installable with `npx ui-skills` (CLI) or the MCP server.
- Skills are read-only advisors unless they say otherwise. Most produce an audit + a plan; another agent implements.
- Also a playbook of small, verifiable rules (layout shift, text balance, tabular numbers, touch targets, focus rings, form labels).

## 2. Skills we use for RepoRx

| Skill | Author | Use on RepoRx | Mode |
|-------|--------|---------------|------|
| `ui-skills-root` | ibelick | route: pick the smallest set for the task | meta |
| `frontend-design` | anthropics | landing page composition, anti-generic direction | generate |
| `better-ui` | jakubkrehel | polish pass: borders, shadows, hover, spacing, optical alignment | review + implement |
| `impeccable` | pbakaus | production-grade craft, consistency, anti-generic | generate + review |
| `improve-ui` | ibelick | audit the built screens against their own evidence, write a plan | read-only |
| `interface-design` | Dammyjay93 | dashboard / admin / SaaS shell patterns — the workspace | generate |
| `frontend-ui-engineering` | addyosmani | component architecture, responsive, WCAG 2.2 AA | generate + review |
| `improve-animations` | emilkowalski | motion audit, remove jank, stagger discipline | read-only |
| `extract-taste` | ibelick | pull palette/type/signature moment from a reference site | research |
| `12-principles-of-animation` | raphaelsalaja | only if motion feels mechanical; not required | reference |

Not used: `rig-modular-characters`, `image-to-code` (no generated hero images — the hero is built in React), `design-lab` (we are not exploring variants at demo time).

## 3. Install / wire-up

```powershell
npx ui-skills                 # CLI, browse and install
npx ui-skills --list
```

MCP: point Antigravity at the UI Skills MCP server (`/mcp/docs`) so the agent can search the catalog instead of guessing skill names.

Project rules for Antigravity, paste at the top of the session:

```
Read brain/23_UI_SKILLS_PLAYBOOK.md and docs/MASTER_PROMPT.md Parts A/A2 before writing UI.
Use frontend-design + impeccable for the landing, interface-design + better-ui for the workspace.
Run improve-ui as a read-only audit after the first build; implement only the findings that match the spec.
Do not invent endpoints, colors, sections, or copy outside the spec.
```

## 4. Playbook rules that must hold

These are small, checkable, and easy to lose in a rewrite.

| Rule | Why | Where |
|------|-----|-------|
| `aspect-ratio` on every screenshot/graph slot | no layout shift while panels load | landing hero, feature screenshots, workspace canvas |
| `text-balance` on headings, `text-pretty` on body | no orphan words, no ragged blocks | all headings, FAQ, cards |
| `tabular-nums` on hashes, scores, latency, cost, seq | columns line up, digits do not jump | proof score, audit log, status bar, findings table |
| 44×44px minimum touch targets | usable on a phone at the demo | nav, tab close, node context menu |
| Visible focus ring on every interactive element | keyboard review, accessibility gate | whole app |
| Every form field has a real `<label>` | screen readers, axe gate | login, signup, import, policy |
| `prefers-reduced-motion` respected | no motion sickness, a11y gate | reveal, graph pulse, toasts |
| No animation over 200ms for state changes | the IDE must feel instant | node status, tab switch |
| Skeleton only where data is genuinely pending | no fake "thinking" spinners | run start, import parse |

## 5. Where each skill is allowed to touch

| Surface | Allowed | Forbidden |
|---------|---------|-----------|
| Landing `/` | composition, type scale, spacing, motion, micro-copy polish | new sections, new claims, fake stats, stock images |
| Workspace shell | density, hierarchy, panel sizing, focus states, motion | new panels, new endpoints, layout that hides evidence |
| Graph nodes | status legibility, hit areas, contrast | decorative animation, 3D, glow |
| Evidence drawer | typography, code blocks, copy affordances | hiding fields, collapsing sources |
| Tables (findings, audit) | alignment, severity chips, row height | color-only severity, truncation without tooltip |

## 6. Anti-slop list (hard)

No purple/blue gradients, glassmorphism, glowing orbs, floating 3D shapes, robots, sparkles, chat bubbles, emoji icons, "AI-powered" badges, generic dashboard cards with identical rounded corners, stock photography, or fake testimonials. If a screen could belong to any AI startup, it is wrong.

The signature is: **light editorial page, dark product surface, one teal accent, monospace for evidence.** Keep it.

## 7. Review loop

1. Build from the spec.
2. Run `improve-ui` read-only → plan.
3. Apply only plan items that pass the "does this help a judge verify a claim?" test.
4. Run `better-ui` polish pass on the 5 highest-traffic screens: landing hero, workspace graph, evidence drawer, findings table, audit log.
5. axe + Lighthouse gates from `CONSTRAINTS.md`.
6. Screenshot the result for the report. Screenshots are evidence, not decoration.

## 8. Acceptance

- Every playbook rule in §4 is visible in the built UI, not just in a plan.
- Lighthouse ≥ 90 desktop, axe zero critical/serious.
- No banned visual pattern from §6.
- Every score, hash, and finding is legible at 1366×768 and 1920×1080.
- Keyboard-only user can reach run, node, evidence, export, and verify.
