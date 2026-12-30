from __future__ import annotations

import base64
import hashlib
import hmac
import json
import secrets
import time
from typing import Any

from backend.config import settings
from backend.db import DB

COOKIE_NAME = "dailylevel_session"
SESSION_TTL_SECONDS = 60 * 60 * 24 * 30  # 30 days
PBKDF2_ITERATIONS = 180_000


def _get_setting(db: DB, key: str) -> str:
    row = db.fetchone("SELECT setting_value FROM app_settings WHERE setting_key = %s", (key,))
    return str(row["setting_value"]) if row else ""


def _set_setting(db: DB, key: str, value: str) -> None:
    if db.engine == "mysql":
        db.execute(
            """
            INSERT INTO app_settings (setting_key, setting_value) VALUES (%s, %s)
            ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value)
            """,
            (key, value),
        )
    else:
        db.execute(
            """
            INSERT INTO app_settings (setting_key, setting_value) VALUES (%s, %s)
            ON CONFLICT(setting_key) DO UPDATE SET setting_value = excluded.setting_value, updated_at = datetime('now', 'localtime')
            """,
            (key, value),
        )


def hash_password(password: str) -> str:
    salt = secrets.token_hex(16)
    dk = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt.encode("utf-8"), PBKDF2_ITERATIONS)
    return f"pbkdf2_sha256${PBKDF2_ITERATIONS}${salt}${dk.hex()}"


def verify_password(password: str, stored_hash: str) -> bool:
    try:
        algo, iter_str, salt, expected_hex = stored_hash.split("$", 3)
        if algo != "pbkdf2_sha256":
            return False
        dk = hashlib.pbkdf2_hmac("sha256", password.encode("utf-8"), salt.encode("utf-8"), int(iter_str))
        return hmac.compare_digest(dk.hex(), expected_hex)
    except Exception:
        return False


def get_signing_secret(db: DB) -> str:
    if settings.APP_SECRET:
        return settings.APP_SECRET
    secret = _get_setting(db, "auth_secret")
    if not secret:
        secret = secrets.token_urlsafe(32)
        _set_setting(db, "auth_secret", secret)
    return secret


def get_password_hash(db: DB) -> str:
    return _get_setting(db, "auth_password_hash")


def is_env_password_set() -> bool:
    return bool(settings.APP_PASSWORD)


def is_auth_enabled(db: DB) -> bool:
    return is_env_password_set() or bool(get_password_hash(db))


def set_password(db: DB, new_password: str) -> None:
    _set_setting(db, "auth_password_hash", hash_password(new_password))
    # Rotate token version/secret so old sessions invalidate
    _set_setting(db, "auth_secret", secrets.token_urlsafe(32))


def clear_password(db: DB) -> None:
    _set_setting(db, "auth_password_hash", "")
    _set_setting(db, "auth_secret", secrets.token_urlsafe(32))


def check_credentials(db: DB, password: str) -> bool:
    if settings.APP_PASSWORD:
        return hmac.compare_digest(password, settings.APP_PASSWORD)
    stored = get_password_hash(db)
    if not stored:
        return False
    return verify_password(password, stored)


def create_session_token(db: DB) -> str:
    secret = get_signing_secret(db)
    payload = {
        "sub": "hunter",
        "iat": int(time.time()),
        "exp": int(time.time()) + SESSION_TTL_SECONDS,
    }
    raw = json.dumps(payload, separators=(",", ":")).encode("utf-8")
    b64 = base64.urlsafe_b64encode(raw).decode("ascii").rstrip("=")
    sig = hmac.new(secret.encode("utf-8"), b64.encode("ascii"), hashlib.sha256).hexdigest()
    return f"{b64}.{sig}"


def verify_session_token(db: DB, token: str | None) -> bool:
    if not token or "." not in token:
        return False
    try:
        b64, sig = token.rsplit(".", 1)
        secret = get_signing_secret(db)
        expected = hmac.new(secret.encode("utf-8"), b64.encode("ascii"), hashlib.sha256).hexdigest()
        if not hmac.compare_digest(sig, expected):
            return False
        padded = b64 + "=" * (-len(b64) % 4)
        payload = json.loads(base64.urlsafe_b64decode(padded).decode("utf-8"))
        if int(payload.get("exp", 0)) < int(time.time()):
            return False
        return payload.get("sub") == "hunter"
    except Exception:
        return False


def get_auth_status(db: DB, session_token: str | None) -> dict[str, Any]:
    enabled = is_auth_enabled(db)
    env_managed = is_env_password_set()
    authenticated = True if not enabled else verify_session_token(db, session_token)
    requires_setup = settings.IS_VERCEL and not enabled
    return {
        "enabled": enabled,
        "env_managed": env_managed,
        "authenticated": authenticated and not requires_setup,
        "requires_setup": requires_setup,
        "is_vercel": settings.IS_VERCEL,
    }
