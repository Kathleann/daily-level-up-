from __future__ import annotations

import os
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent.parent
FRONTEND_DIR = BASE_DIR / "frontend"
DATABASE_DIR = BASE_DIR / "database"
SCHEMA_PATH = DATABASE_DIR / "schema.sql"


def _load_dotenv(env_path: Path) -> None:
    if not env_path.exists():
        return
    for raw in env_path.read_text(encoding="utf-8").splitlines():
        line = raw.strip()
        if not line or line.startswith("#") or "=" not in line:
            continue
        key, val = line.split("=", 1)
        key = key.strip()
        val = val.strip().strip('"').strip("'")
        os.environ.setdefault(key, val)


_load_dotenv(BASE_DIR / ".env")


class Settings:
    DB_ENGINE: str = os.getenv("DB_ENGINE", "mysql").strip().lower()
    MYSQL_HOST: str = os.getenv("MYSQL_HOST", "127.0.0.1").strip()
    MYSQL_PORT: int = int(os.getenv("MYSQL_PORT", "3306"))
    MYSQL_USER: str = os.getenv("MYSQL_USER", "root").strip()
    MYSQL_PASSWORD: str = os.getenv("MYSQL_PASSWORD", "")
    MYSQL_DATABASE: str = os.getenv("MYSQL_DATABASE", "dailylevel").strip()
    MYSQL_SSL: bool = os.getenv("MYSQL_SSL", "false").strip().lower() in ("1", "true", "yes", "require")
    MYSQL_SSL_CA: str = os.getenv("MYSQL_SSL_CA", "").strip()
    IS_VERCEL: bool = bool(os.getenv("VERCEL"))
    APP_PASSWORD: str = os.getenv("APP_PASSWORD", "").strip()
    APP_SECRET: str = os.getenv("APP_SECRET", "").strip()
    SQLITE_PATH: Path = (BASE_DIR / os.getenv("SQLITE_PATH", "database/dailylevel.sqlite3")).resolve()
    APP_HOST: str = os.getenv("APP_HOST", "127.0.0.1").strip()
    APP_PORT: int = int(os.getenv("APP_PORT", "8000"))


settings = Settings()
