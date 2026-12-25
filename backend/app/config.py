"""Application configuration loaded from environment variables.

Why it exists: Centralizes database URLs, LLM settings, CORS origins, and
simulator parameters in one typed Pydantic Settings object so no secret or
environment-specific value is hardcoded across modules.
"""

from functools import lru_cache

from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=(".env", ".env.local", "../.env", "../.env.local"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    database_url: str = "sqlite:///./twiggy_dev.db"
    llm_api_key: str = ""
    llm_base_url: str = "https://api.groq.com/openai/v1"
    llm_model: str = "openai/gpt-oss-20b"

    app_env: str = "development"
    cors_origins: str = "http://localhost:3000"
    log_level: str = "INFO"

    sim_speed: float = 1.0
    token_expiry_days: int = 30

    google_client_id: str = ""
    google_client_secret: str = ""
    frontend_url: str = "https://web-seven-iota-67.vercel.app"

    @property
    def normalized_database_url(self) -> str:
        """Normalize Postgres URLs for psycopg3 and strip accidental quotes/prefixes."""
        url = self.database_url.strip()
        if url.startswith("DATABASE_URL="):
            url = url[len("DATABASE_URL=") :].strip()
        if url.lower().startswith("psql "):
            url = url[5:].strip()
        if len(url) >= 2 and url[0] == url[-1] and url[0] in ("'", '"'):
            url = url[1:-1].strip()
        if url.startswith("postgres://"):
            return "postgresql+psycopg://" + url[len("postgres://") :]
        if url.startswith("postgresql://") and "+psycopg" not in url:
            return "postgresql+psycopg://" + url[len("postgresql://") :]
        return url

    @property
    def cors_origin_list(self) -> list[str]:
        return [o.strip().rstrip("/") for o in self.cors_origins.split(",") if o.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()
