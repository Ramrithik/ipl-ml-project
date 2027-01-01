"""Application configuration for IPL Vision."""
from pathlib import Path
from pydantic_settings import BaseSettings, SettingsConfigDict


ROOT_DIR = Path(__file__).resolve().parents[2]
PROCESSED_DIR = ROOT_DIR / "datasets" / "processed"
PROCESSED_DIR.mkdir(parents=True, exist_ok=True)


class Settings(BaseSettings):
    model_config = SettingsConfigDict(
        env_file=str(ROOT_DIR / ".env"),
        env_file_encoding="utf-8",
        extra="ignore",
    )

    APP_NAME: str = "IPL Vision"
    APP_ENV: str = "development"
    DEBUG: bool = True
    SECRET_KEY: str = "dev-secret-change-in-production"

    DATABASE_URL: str = f"sqlite:///{(PROCESSED_DIR / 'ipl_vision_ops.db').as_posix()}"
    ANALYTICS_DB_PATH: str = str(PROCESSED_DIR / "ipl_vision_analytics.db")
    REDIS_URL: str = "redis://localhost:6379/0"

    BACKEND_HOST: str = "127.0.0.1"
    BACKEND_PORT: int = 8000
    FRONTEND_URL: str = "http://localhost:5173"

    MODEL_PATH: str = str(ROOT_DIR / "models")
    IPL_DATASET_DIR: str = str(ROOT_DIR / "ipl_matches")
    INTL_DATASET_DIR: str = str(ROOT_DIR / "international_matches")


settings = Settings()
