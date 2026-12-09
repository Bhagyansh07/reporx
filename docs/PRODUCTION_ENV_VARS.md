# RepoRx production env template (DO NOT COMMIT real values)
# Backend host / container secrets (server-side only)

APP_ENV=production
DEMO_MODE=false
API_PREFIX=/api
LOG_LEVEL=INFO

# Frontend origin(s), comma-separated (Cloudflare Pages URL)
CORS_ORIGINS=https://<your-pages-project>.pages.dev

# Supabase (server-side)
SUPABASE_URL=https://tkldozmblacstiwywynl.supabase.co
SUPABASE_ANON_KEY=<supabase-anon-or-publishable-key>
SUPABASE_JWT_SECRET=
SUPABASE_JWKS_URL=https://tkldozmblacstiwywynl.supabase.co/auth/v1/.well-known/jwks.json
SUPABASE_JWT_ISSUER=https://tkldozmblacstiwywynl.supabase.co/auth/v1
SUPABASE_JWT_AUDIENCE=authenticated

# Database (Supabase Postgres / pooler) - server-side only
DATABASE_URL=<postgres-connection-string>
DATABASE_APP_ROLE=

# Storage (private R2) - server-side only
CLOUDFLARE_R2_BUCKET=<private-bucket-name>
CLOUDFLARE_R2_ENDPOINT=<r2-s3-endpoint>
CLOUDFLARE_R2_ACCESS_KEY_ID=<r2-access-key-id>
CLOUDFLARE_R2_SECRET_ACCESS_KEY=<r2-secret-access-key>

# AI (private Ollama on same VM/network only; do NOT expose 11434 publicly)
LLM_MODE=auto
OLLAMA_BASE_URL=http://ollama:11434
OLLAMA_MODEL=qwen2.5-coder:3b

# Workers/queue
WORKER_INLINE=false
UPSTASH_REDIS_URL=redis://redis:6379

# GitHub integration (optional; server-side only)
GITHUB_TOKEN=
GITHUB_WEBHOOK_SECRET=

# Frontend build env (Cloudflare Pages; public values only)
# NEXT_PUBLIC_API_URL=https://<backend-https-host>
# NEXT_PUBLIC_SUPABASE_URL=https://tkldozmblacstiwywynl.supabase.co
# NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY=<publishable-anon-key>
