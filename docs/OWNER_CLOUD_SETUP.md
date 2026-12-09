# Owner Cloud Setup (minimal actions, no secrets in chat)

## Status (2026-12-09)
- Supabase project exists: `reporx-prod` (`tkldozmblacstiwywynl`, https://tkldozmblacstiwywynl.supabase.co). NOT verified/configured by OpenCode yet.
- Cloudflare: no authenticated CLI access in this session.
- OCI: no authenticated access/capacity check in this session.
- Live public URL: none.

## Action 1 (ONLY action needed now): authorize Supabase CLI login
I can run the official Supabase CLI locally (`npx supabase@latest`). It needs an authenticated session.
**Do this:** when I start login, complete the browser login/MFA for Supabase in the opened official flow. Do NOT paste tokens/passwords in chat.
After login I will: link project `tkldozmblacstiwywynl`, inspect auth/DB state, apply existing migrations safely, and configure env files locally (no secret printing).

## Action 2 (after Supabase): authorize Cloudflare Wrangler login
Complete official `wrangler login` browser flow when requested. I will then configure Pages/R2 (private) and secrets without printing values.

## Action 3 (after Cloudflare): OCI / backend host
If you have OCI account access, authorize CLI/browser access or provide SSH target for an approved Always Free VM. I will verify Always Free eligibility/capacity before provisioning. If no free capacity, I will report exact blocker and lowest-cost safe alternative for approval.

## Security rules
- No secrets in chat/Git/logs. Service-role/DB/R2 keys server-side only.
- DEMO_MODE=false in production. No public DB/Redis/Ollama ports.
