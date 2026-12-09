"""Application settings.

All values come from the environment (or `.env` locally). Secrets are never
logged and never returned by an API. See `brain/20_ENV_SETUP.md`.
"""

from __future__ import annotations

from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=".env",
        env_file_encoding="utf-8",
        extra="ignore",
        case_sensitive=False,
    )

    # --- identity -------------------------------------------------------
    app_name: str = "RepoRx API"
    app_version: str = "0.15.1"
    app_env: str = "local"
    demo_mode: bool = True
    api_prefix: str = "/api"

    # --- server ---------------------------------------------------------
    log_level: str = "INFO"
    cors_origins: str = "http://localhost:3000"
    request_timeout_seconds: int = 30
    # Optional built UI directory. When present the API serves the static
    # Next.js export, so one container/URL is the whole product.
    frontend_dir: str | None = None

    # --- database -------------------------------------------------------
    database_url: str | None = None
    database_app_role: str | None = None  # e.g. reporx_app for RLS-enforced local dev

    # --- imports --------------------------------------------------------
    # Root directory for extracted import trees. Never inside the repo.
    import_root: str | None = None

    # --- auth (Supabase) ------------------------------------------------
    supabase_url: str | None = None
    supabase_anon_key: str | None = None
    supabase_service_role_key: str | None = None
    supabase_jwt_secret: str | None = None
    supabase_jwks_url: str | None = None
    supabase_jwt_issuer: str | None = None
    supabase_jwt_audience: str | None = None
    # Demo sign-in token lifetime. Stable per-browser identity, no secrets.
    demo_token_ttl_seconds: int = 43200

    # --- queue / worker -------------------------------------------------
    upstash_redis_url: str | None = None
    upstash_redis_token: str | None = None
    worker_inline: bool = True

    # --- crypto ---------------------------------------------------------
    provider_key_secret: str | None = None
    bundle_signing_key: str | None = None

    # --- rate limits (brain/07_API_CONTRACT.md §5) ----------------------
    rate_limit_enabled: bool = True
    rate_limit_per_minute: int = 60
    runs_per_hour: int = 10
    imports_per_hour: int = 30

    # --- admin ----------------------------------------------------------
    # Comma-separated platform-admin emails. Not a tenant role; see brain/22 §7.
    admin_emails: str = ""

    # --- edge (all optional) --------------------------------------------
    turnstile_site_key: str | None = None
    turnstile_secret: str | None = None
    turnstile_required: bool = False
    cloudflare_ai_gateway_url: str | None = None
    cloudflare_account_id: str | None = None
    cloudflare_zone_id: str | None = None
    cloudflare_ai_gateway_id: str | None = None
    cloudflare_r2_bucket: str | None = None
    cloudflare_r2_endpoint: str | None = None
    cloudflare_r2_access_key_id: str | None = None
    cloudflare_r2_secret_access_key: str | None = None
    origin_shared_secret: str | None = None

    # --- providers (BYOK; server-side only) -----------------------------
    gemini_api_key: str | None = None
    groq_api_key: str | None = None
    openrouter_api_key: str | None = None
    github_token: str | None = None
    github_webhook_secret: str | None = None
    github_app_id: str | None = None
    github_app_private_key: str | None = None
    resend_api_key: str | None = None
    vercel_token: str | None = None
    ollama_base_url: str = "http://localhost:11434"

    # --- real LLM (Milestone 10) ----------------------------------------
    # auto | cloud | ollama | template. `auto` tries Ollama, then cloud keys.
    llm_mode: str = "auto"
    llm_live: bool = True
    llm_timeout_seconds: float = 60.0
    llm_max_tokens: int = 1400
    ollama_model: str = "llama3.2:3b"

    @property
    def ollama_configured(self) -> bool:
        """True only when an operator set `OLLAMA_BASE_URL` explicitly.

        The field has a localhost default so `run_dev.py` can use a local model,
        but the UI must not present that default as a configured deployment.
        """

        return bool(self.ollama_base_url) and "ollama_base_url" in self.model_fields_set

    # --- real sandbox (Milestone 10) ------------------------------------
    # auto | docker | wandbox | piston | none
    sandbox_provider: str = "auto"
    sandbox_timeout_seconds: int = 90
    sandbox_max_files: int = 30
    sandbox_max_bytes: int = 262144
    sandbox_wandbox_enabled: bool = True
    sandbox_piston_base_url: str | None = None

    # --- real scanners / registry (Milestone 10) ------------------------
    scanners_live: bool = True
    gitleaks_path: str | None = None
    semgrep_path: str | None = None
    registry_live: bool = True
    registry_timeout_seconds: float = 8.0

    # --- observability --------------------------------------------------
    sentry_dsn: str | None = None

    @property
    def cors_origin_list(self) -> list[str]:
        return [origin.strip() for origin in self.cors_origins.split(",") if origin.strip()]

    @property
    def is_production(self) -> bool:
        return self.app_env in {"staging", "production"}

    @property
    def database_configured(self) -> bool:
        return bool(self.database_url)

    @property
    def admin_email_list(self) -> list[str]:
        return [email.strip().lower() for email in self.admin_emails.split(",") if email.strip()]

    @property
    def r2_configured(self) -> bool:
        return bool(
            self.cloudflare_r2_bucket
            and self.cloudflare_r2_endpoint
            and self.cloudflare_r2_access_key_id
            and self.cloudflare_r2_secret_access_key
        )


@lru_cache(maxsize=1)
def get_settings() -> Settings:
    return Settings()


def clear_settings_cache() -> None:
    get_settings.cache_clear()
