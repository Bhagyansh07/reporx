# RepoRx — 24 Open Questions (answer before build)

Status: 🟢 ANSWERED 2026-12-04. Owner deferred most choices to the builder; defaults below are now locked decisions.

## Locked answers

| Q | Answer |
|---|--------|
| 1 | Build the **full end-to-end working product**, then deploy. Not a demo-only build. |
| 2 | **Solo** — owner builds backend, frontend (Antigravity), docs. |
| 3 | Reviewer sees **everything**: live app, code, report, evidence. |
| 4 | **Private** GitHub repo, shared with reviewer. |
| 5 | All keys eventually available; **zero-key mode still required** as fallback. |
| 6 | Ollama not installed; install only if a task needs it. Product is **live online**. |
| 7 | Cloudflare: **Turnstile + AI Gateway** now, WAF/R2/Access if time. Optional at runtime. |
| 8 | **Free subdomains** first; custom domain only if free/cheap and it helps. |
| 9 | **Vercel + Render + Supabase + Upstash** (best free combination). |
| 10 | **Warm-up cron**; no paid always-on. |
| 11 | Docker if available, else **labelled simulated sandbox**. |
| 12 | **Both online and offline** paths must be checked. |
| 13 | **Supabase Auth** (email/password, JWT with tenant + role). |
| 14 | **Two seeded accounts + CI isolation test.** |
| 15 | Full working product: synthetic seed **plus** real GitHub/ZIP import. |
| 16 | Keep imports **30 days**, delete on request, temp files removed after run. |
| 17 | Scope locked: **P0 frozen + cost meter + present mode**. |
| 18 | **Static trace view** (traces table + replay), no live collector. |
| 19 | **Cost meter + present mode**; command palette only if time allows. |
| 20 | Antigravity gets **MASTER_PROMPT + brain/08 + brain/23**. |
| 21 | Report **60 pages minimum**. |
| 22 | **Iterative + spec-driven gates** (hybrid framing where the template needs it). |
| 23 | **"Ship AI-built software with proof, not promises."** |
| 24 | **₹0** budget. |
| 25 | No fixed deadline; build **phase by phase** to completion. |

Anything not listed here uses the default in the sections below.

---

---

## A. Demo and delivery

**Q1. Demo date and review format?**
Options: (a) next week, 10-min live demo + viva, (b) end of month, recorded demo + report, (c) both.
Default: 10-min live demo + 5-min viva, recorded backup.
Blocks: scope freeze, rehearsal schedule.

**Q2. Who is on the team and who owns what?**
Need: names, roles (frontend / backend / docs), max 3.
Default: you (full-stack + demo), one frontend in Antigravity, one docs/report.
Blocks: report authorship, task assignment.

**Q3. Does the reviewer see the code, the deployed app, or both?**
Default: both. Deployed URL first, repo second.
Blocks: how much polish vs. how much README.

**Q4. Is a public GitHub repo allowed, and under which account?**
Default: yes, `Bhagyansh07/RepoRx`, public after the demo.
Blocks: CI badges, clone instructions in the report.

## B. Accounts and keys

**Q5. Which keys can you actually provide on demo day?**
Check all you have: Gemini, Groq, OpenRouter, GitHub PAT, Supabase, Upstash, Sentry, Resend, Vercel, Cloudflare.
Default: none assumed. Demo mode must carry the demo alone.
Blocks: live-mode claims, provider screenshots.

**Q6. Is Ollama installed locally, and which model?**
Default: not required; template fallback is the offline path.
Blocks: offline rehearsal.

**Q7. Do you want the Cloudflare edge layer in v1?**
Options: (a) full: WAF + Turnstile + AI Gateway + R2 + Access, (b) Turnstile + AI Gateway only, (c) none, document as future work.
Default: (b). It is real, free, and demoable without risking the origin.
Blocks: Milestone 9, env vars, report section.

**Q8. Custom domain, or `*.vercel.app` + `*.onrender.com`?**
Default: free subdomains. Cloudflare proxy only if you own a domain.
Blocks: DNS, SSL, WAF setup.

## C. Deployment

**Q9. Deploy target confirmation: Vercel + Render + Supabase + Upstash?**
Alternatives: Netlify + Fly.io, or Cloudflare Pages/Workers + Supabase.
Default: Vercel + Render + Supabase + Upstash (already specced).
Blocks: CI/CD, cold-start plan.

**Q10. Is a 30–50s Render cold start acceptable during the demo?**
Default: no. Warm-up cron every 10 min during the demo window.
Blocks: cron setup, rehearsal timing.

**Q11. Is Docker available on your machine for the sandbox?**
Default: yes locally, no on Render free. Hosted runs use labelled simulated sandbox.
Blocks: what "real sandbox" means in the demo.

**Q12. Do you need the app to work fully offline (no internet) at review?**
Default: no, but demo mode must work with no API keys.
Blocks: fixture coverage.

## D. Data and auth

**Q13. Supabase Auth, or custom JWT?**
Default: Supabase Auth (email + password), JWT carries `tenant_id` and `role`.
Blocks: auth module, RLS policies.

**Q14. How do we demo two tenants?**
Options: (a) two seeded accounts, switch in UI, (b) second browser profile, (c) automated test only.
Default: (a) + (c). Two seeded accounts, plus the isolation test in CI.
Blocks: demo script step 5.

**Q15. Is synthetic seed data enough, or do you want to import a real repo?**
Default: synthetic + one small public repo on demand.
Blocks: seed script, import demo.

**Q16. Data retention: delete imported repos after the run?**
Default: yes, temp storage deleted after run unless "save project" is clicked.
Blocks: storage cleanup job.

## E. Scope and features

**Q17. Confirm the 12-node graph and 6 demo scenarios are frozen.**
Default: yes, frozen at `brain/01_PRD.md` §8.
Blocks: everything. This is the scope lock.

**Q18. Is the live OTel trace (MVP-2) in or out for the demo?**
Options: (a) in, (b) out, document as future work, (c) static trace view only.
Default: (c). A real trace table, static replay, no live collector on free tier.
Blocks: traces table, UI tab.

**Q19. Which P1 items, if any, must be in the demo?**
List: cost meter, command palette, contrast toggle, present mode.
Default: present mode + cost meter only.
Blocks: landing copy, workspace tabs.

**Q20. Frontend: does Antigravity build from `docs/MASTER_PROMPT.md` alone, or do you want a second prompt pack?**
Default: MASTER_PROMPT Parts A/A2 + `brain/08` + `brain/23`, no second pack.
Blocks: handoff to Antigravity.

## F. Report and evaluation

**Q21. Report length and format?**
Need: page limit, template (college format?), plagiarism tool used.
Default: 35–45 pages, standard BCO 519A format, original diagrams.
Blocks: report writing, screenshot list.

**Q22. Which SDLC model does the report claim?**
Options: (a) iterative/incremental with spec-driven gates, (b) Agile scrum, (c) hybrid.
Default: (a) iterative + spec-driven, mapped to the 8 phases in `docs/REPORT_OUTLINE.md`.
Blocks: report chapter 3.

**Q23. What is the "real-world impact" claim, in one sentence?**
Default: "Teams using AI to generate code can prove what was checked, what failed, and what shipped — without trusting the model."
Blocks: abstract, viva answers.

**Q24. Is there a budget for anything paid (domain, Render Pro for one month)?**
Default: ₹0. Everything free tier.
Blocks: deployment choices, cold-start risk.

---

## Answer template

Copy this and fill it in:

```
Q1: 
Q2: 
Q3: 
Q4: 
Q5: 
Q6: 
Q7: 
Q8: 
Q9: 
Q10: 
Q11: 
Q12: 
Q13: 
Q14: 
Q15: 
Q16: 
Q17: 
Q18: 
Q19: 
Q20: 
Q21: 
Q22: 
Q23: 
Q24: 
```

Anything left blank → I use the default and mark it `[ASSUMED]` in `17_DECISIONS.md`.
