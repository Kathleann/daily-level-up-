from __future__ import annotations

from contextlib import asynccontextmanager
from datetime import date, timedelta
from typing import Any, Literal

from fastapi import FastAPI, HTTPException, Query, Request, Response
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from pydantic import BaseModel, Field

from backend import auth as auth_mod
from backend import db as db_mod
from backend.chatbot import ask_chatbot, call_openai_compatible_api, get_ai_settings
from backend.config import FRONTEND_DIR
from backend.db import get_db
from backend.progression import STAT_COLUMN_MAP, enrich_profile, grant_xp

DB_STATUS: dict[str, Any] = {}
_DB_INITIALIZED = False


def ensure_db_initialized() -> None:
    global DB_STATUS, _DB_INITIALIZED
    if not _DB_INITIALIZED:
        DB_STATUS = db_mod.init_database()
        _DB_INITIALIZED = True


@asynccontextmanager
async def lifespan(_: FastAPI):
    ensure_db_initialized()
    yield


app = FastAPI(title="DailyLevel API", version="1.0.0", lifespan=lifespan)

app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_methods=["*"],
    allow_headers=["*"],
)


@app.middleware("http")
async def _lazy_db_init_and_auth_middleware(request: Request, call_next):
    path = request.url.path
    # Ensures DB initializes on serverless platforms (e.g. Vercel) even if lifespan isn't run
    if path.startswith("/api/"):
        ensure_db_initialized()
        # Allow health and auth routes without session
        if path != "/api/health" and not path.startswith("/api/auth/"):
            token = request.cookies.get(auth_mod.COOKIE_NAME)
            with get_db() as db:
                status = auth_mod.get_auth_status(db, token)
            if not status["authenticated"]:
                return JSONResponse(
                    status_code=401,
                    content={
                        "detail": "Silakan login terlebih dahulu.",
                        "requires_setup": status["requires_setup"],
                    },
                )
    return await call_next(request)


# -------------------- Helpers --------------------


def _today_str() -> str:
    return date.today().isoformat()


def _ensure_daily_quest_logs(db: db_mod.DB, target_date: str) -> None:
    templates = db.fetchall("SELECT id, target_value FROM quest_templates WHERE is_active = 1")
    for t in templates:
        db.execute(
            """
            INSERT IGNORE INTO daily_quest_logs (template_id, quest_date, progress, target_value, completed, xp_awarded)
            VALUES (%s, %s, 0, %s, 0, 0)
            """,
            (t["id"], target_date, t["target_value"]),
        )


def _auto_progress_quest(db: db_mod.DB, stat_type: str, amount: int) -> list[dict[str, Any]]:
    """Synergy helper: actions in Finance/Study/Notes/Todos subtly progress matching daily quests."""
    if amount <= 0:
        return []
    today = _today_str()
    _ensure_daily_quest_logs(db, today)
    rows = db.fetchall(
        """
        SELECT l.id, l.progress, l.target_value, l.completed, t.title, t.xp_reward, t.stat_type
        FROM daily_quest_logs l
        JOIN quest_templates t ON t.id = l.template_id
        WHERE l.quest_date = %s AND t.is_active = 1 AND t.stat_type = %s AND l.completed = 0
        """,
        (today, stat_type),
    )
    events: list[dict[str, Any]] = []
    for row in rows:
        new_prog = min(int(row["target_value"]), int(row["progress"]) + amount)
        now_done = new_prog >= int(row["target_value"])
        if now_done:
            db.execute(
                """
                UPDATE daily_quest_logs
                SET progress = %s, completed = 1, xp_awarded = %s, completed_at = NOW()
                WHERE id = %s
                """,
                (new_prog, int(row["xp_reward"]), row["id"]),
            )
            ev = grant_xp(
                db,
                int(row["xp_reward"]),
                "quest",
                f"Daily Quest selesai: {row['title']}",
                stat_type=row["stat_type"],
                stat_bonus=1,
            )
            events.append({"quest": row["title"], "reward": ev})
        else:
            db.execute(
                "UPDATE daily_quest_logs SET progress = %s WHERE id = %s",
                (new_prog, row["id"]),
            )
    return events


def _check_all_quests_bonus(db: db_mod.DB, today: str) -> dict[str, Any] | None:
    already = db.fetchone("SELECT quest_date FROM quest_bonus_claims WHERE quest_date = %s", (today,))
    if already:
        return None
    stats = db.fetchone(
        """
        SELECT COUNT(*) AS total, COALESCE(SUM(l.completed), 0) AS done
        FROM quest_templates t
        LEFT JOIN daily_quest_logs l ON l.template_id = t.id AND l.quest_date = %s
        WHERE t.is_active = 1
        """,
        (today,),
    )
    if not stats:
        return None
    total = int(stats["total"] or 0)
    done = int(stats["done"] or 0)
    if total > 0 and done >= total:
        db.execute(
            "INSERT IGNORE INTO quest_bonus_claims (quest_date, xp_awarded) VALUES (%s, 100)",
            (today,),
        )
        return grant_xp(
            db,
            100,
            "quest_bonus",
            "[SYSTEM] FULL CLEAR! Semua Daily Quest hari ini selesai!",
            stat_type="DIS",
            stat_bonus=1,
        )
    return None


def _build_heatmap(db: db_mod.DB, days: int = 35) -> list[dict[str, Any]]:
    today = date.today()
    start = (today - timedelta(days=days - 1)).isoformat()

    checkups = {
        r["checkup_date"]: 1
        for r in db.fetchall("SELECT checkup_date FROM daily_checkups WHERE checkup_date >= %s", (start,))
    }
    quests_map: dict[str, int] = {}
    for r in db.fetchall(
        "SELECT quest_date, SUM(completed) AS cnt FROM daily_quest_logs WHERE quest_date >= %s GROUP BY quest_date",
        (start,),
    ):
        quests_map[r["quest_date"]] = int(r["cnt"] or 0)

    study_map: dict[str, int] = {}
    for r in db.fetchall(
        "SELECT session_date, SUM(duration_min) AS mins FROM study_sessions WHERE mode = 'focus' AND session_date >= %s GROUP BY session_date",
        (start,),
    ):
        study_map[r["session_date"]] = int(r["mins"] or 0)

    result = []
    for i in range(days):
        d = (today - timedelta(days=days - 1 - i)).isoformat()
        score = checkups.get(d, 0) + min(4, quests_map.get(d, 0)) + (1 if study_map.get(d, 0) >= 20 else 0)
        level = 0 if score == 0 else (1 if score <= 1 else (2 if score <= 3 else (3 if score <= 5 else 4)))
        result.append(
            {
                "date": d,
                "score": score,
                "level": level,
                "quests_done": quests_map.get(d, 0),
                "study_min": study_map.get(d, 0),
                "checkup": bool(checkups.get(d)),
            }
        )
    return result


# -------------------- Pydantic Schemas --------------------


class ProfileUpdate(BaseModel):
    hunter_name: str | None = Field(default=None, min_length=1, max_length=80)
    title: str | None = Field(default=None, min_length=1, max_length=80)
    monthly_budget: int | None = Field(default=None, ge=0)
    daily_study_target_min: int | None = Field(default=None, ge=10, le=720)
    sound_enabled: int | None = Field(default=None, ge=0, le=1)


class AllocateStatPayload(BaseModel):
    stat: Literal["STR", "INT", "DIS", "FIN", "VIT", "WIS"]
    points: int = Field(default=1, ge=1, le=50)


class CheckupPayload(BaseModel):
    checkup_date: str | None = None
    mood: int = Field(ge=1, le=5)
    energy: int = Field(ge=1, le=5)
    sleep_hours: float = Field(ge=0, le=24)
    water_glasses: int = Field(ge=0, le=30)
    focus_score: int = Field(ge=1, le=5)
    gratitude: str | None = ""
    reflection: str | None = ""


class QuestTemplatePayload(BaseModel):
    title: str = Field(min_length=1, max_length=120)
    description: str | None = ""
    category: str = "Umum"
    stat_type: Literal["STR", "INT", "DIS", "FIN", "VIT", "WIS"] = "DIS"
    target_value: int = Field(default=1, ge=1, le=999)
    unit: str = "kali"
    xp_reward: int = Field(default=35, ge=5, le=500)
    rank_label: Literal["E", "D", "C", "B", "A", "S"] = "E"
    is_active: int = 1


class QuestProgressPayload(BaseModel):
    delta: int | None = None
    progress: int | None = None
    completed: bool | None = None


class TodoPayload(BaseModel):
    title: str = Field(min_length=1, max_length=160)
    description: str | None = ""
    priority: Literal["low", "medium", "high", "critical"] = "medium"
    category: str = "Umum"
    due_date: str | None = None
    xp_reward: int = Field(default=25, ge=5, le=300)


class TodoUpdatePayload(BaseModel):
    title: str | None = None
    description: str | None = None
    priority: Literal["low", "medium", "high", "critical"] | None = None
    category: str | None = None
    due_date: str | None = None
    xp_reward: int | None = Field(default=None, ge=5, le=300)
    completed: bool | None = None


class TransactionPayload(BaseModel):
    tx_type: Literal["income", "expense"]
    amount: int = Field(gt=0)
    category: str = "Lainnya"
    payment_method: str = "Cash"
    note: str | None = ""
    tx_date: str | None = None


class SavingGoalPayload(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    target_amount: int = Field(gt=0)
    current_amount: int = Field(default=0, ge=0)
    deadline: str | None = None
    note: str | None = ""


class SavingDepositPayload(BaseModel):
    amount: int = Field(gt=0)


class NotePayload(BaseModel):
    title: str = Field(min_length=1, max_length=160)
    content: str = Field(default="")
    category: str = "Harian"
    tags: str | None = ""
    color_accent: Literal["cyan", "violet", "blue", "emerald", "amber", "rose"] = "cyan"
    is_pinned: int = 0


class StudySessionPayload(BaseModel):
    subject: str = Field(default="Fokus Umum", max_length=80)
    mode: Literal["focus", "break", "review"] = "focus"
    duration_min: int = Field(default=25, ge=1, le=240)
    completed: int = 1
    note: str | None = ""
    session_date: str | None = None


class FlashcardPayload(BaseModel):
    deck: str = Field(default="Umum", max_length=60)
    question: str = Field(min_length=1)
    answer: str = Field(min_length=1)


class FlashcardReviewPayload(BaseModel):
    rating: Literal["again", "good", "easy"]


class ChatSendPayload(BaseModel):
    message: str = Field(min_length=1, max_length=4000)


class AISettingsPayload(BaseModel):
    chat_provider: str = "offline"
    chat_api_base: str = "http://localhost:11434/v1"
    chat_api_key: str | None = None
    chat_model: str = "llama3.2"
    chat_persona: Literal["system", "mentor", "casual"] = "system"
    chat_include_context: bool = True


class AuthPasswordPayload(BaseModel):
    password: str = Field(min_length=4, max_length=128)


class AuthChangePasswordPayload(BaseModel):
    current_password: str | None = None
    new_password: str = Field(min_length=4, max_length=128)


class AuthDisablePayload(BaseModel):
    current_password: str = Field(min_length=1, max_length=128)


def _set_session_cookie(response: Response, request: Request, token: str) -> None:
    is_https = (
        request.headers.get("x-forwarded-proto", "").lower() == "https"
        or request.url.scheme == "https"
    )
    response.set_cookie(
        key=auth_mod.COOKIE_NAME,
        value=token,
        max_age=auth_mod.SESSION_TTL_SECONDS,
        httponly=True,
        samesite="lax",
        secure=is_https,
        path="/",
    )


# -------------------- Routes: Auth (Hunter Gate) --------------------


@app.get("/api/auth/status")
def api_auth_status(request: Request):
    token = request.cookies.get(auth_mod.COOKIE_NAME)
    with get_db() as db:
        return auth_mod.get_auth_status(db, token)


@app.post("/api/auth/setup")
def api_auth_setup(payload: AuthPasswordPayload, request: Request, response: Response):
    with get_db() as db:
        if auth_mod.is_auth_enabled(db):
            raise HTTPException(400, "Password sudah aktif. Gunakan menu Ubah Password atau Login.")
        auth_mod.set_password(db, payload.password)
        token = auth_mod.create_session_token(db)
        _set_session_cookie(response, request, token)
        return {"ok": True, "status": auth_mod.get_auth_status(db, token)}


@app.post("/api/auth/login")
def api_auth_login(payload: AuthPasswordPayload, request: Request, response: Response):
    with get_db() as db:
        if not auth_mod.is_auth_enabled(db):
            raise HTTPException(400, "Kunci password belum diaktifkan.")
        if not auth_mod.check_credentials(db, payload.password):
            raise HTTPException(401, "Password / PIN salah. Akses ditolak!")
        token = auth_mod.create_session_token(db)
        _set_session_cookie(response, request, token)
        return {"ok": True, "status": auth_mod.get_auth_status(db, token)}


@app.post("/api/auth/logout")
def api_auth_logout(response: Response):
    response.delete_cookie(key=auth_mod.COOKIE_NAME, path="/")
    return {"ok": True}


@app.post("/api/auth/change-password")
def api_auth_change_password(payload: AuthChangePasswordPayload, request: Request, response: Response):
    token = request.cookies.get(auth_mod.COOKIE_NAME)
    with get_db() as db:
        if auth_mod.is_env_password_set():
            raise HTTPException(400, "Password dikelola lewat environment variable APP_PASSWORD.")
        enabled = auth_mod.is_auth_enabled(db)
        if enabled:
            if not auth_mod.verify_session_token(db, token):
                raise HTTPException(401, "Silakan login terlebih dahulu.")
            if not payload.current_password or not auth_mod.check_credentials(db, payload.current_password):
                raise HTTPException(400, "Password lama tidak cocok.")
        auth_mod.set_password(db, payload.new_password)
        new_token = auth_mod.create_session_token(db)
        _set_session_cookie(response, request, new_token)
        return {"ok": True, "status": auth_mod.get_auth_status(db, new_token)}


@app.post("/api/auth/disable")
def api_auth_disable(payload: AuthDisablePayload, request: Request, response: Response):
    token = request.cookies.get(auth_mod.COOKIE_NAME)
    with get_db() as db:
        if auth_mod.is_env_password_set():
            raise HTTPException(400, "Password dikelola lewat environment variable APP_PASSWORD.")
        if not auth_mod.verify_session_token(db, token):
            raise HTTPException(401, "Silakan login terlebih dahulu.")
        if not auth_mod.check_credentials(db, payload.current_password):
            raise HTTPException(400, "Password salah.")
        auth_mod.clear_password(db)
        response.delete_cookie(key=auth_mod.COOKIE_NAME, path="/")
        return {"ok": True, "status": auth_mod.get_auth_status(db, None)}


# -------------------- Routes: System & Dashboard --------------------


@app.get("/api/health")
def api_health():
    return {"ok": True, "db": DB_STATUS, "today": _today_str()}


@app.get("/api/dashboard")
def api_dashboard():
    today = _today_str()
    month_prefix = today[:7]
    with get_db() as db:
        _ensure_daily_quest_logs(db, today)
        raw_profile = db.fetchone("SELECT * FROM player_profile WHERE id = 1")
        profile = enrich_profile(raw_profile) if raw_profile else {}

        checkup = db.fetchone("SELECT * FROM daily_checkups WHERE checkup_date = %s", (today,))
        checkup_history = db.fetchall(
            "SELECT checkup_date, mood, energy, sleep_hours, water_glasses, focus_score FROM daily_checkups ORDER BY checkup_date DESC LIMIT 7"
        )
        checkup_history.reverse()

        quests = db.fetchall(
            """
            SELECT t.*, COALESCE(l.progress, 0) AS progress, COALESCE(l.completed, 0) AS completed, l.completed_at
            FROM quest_templates t
            LEFT JOIN daily_quest_logs l ON l.template_id = t.id AND l.quest_date = %s
            WHERE t.is_active = 1
            ORDER BY t.sort_order ASC, t.id ASC
            """,
            (today,),
        )
        bonus_claimed = bool(
            db.fetchone("SELECT quest_date FROM quest_bonus_claims WHERE quest_date = %s", (today,))
        )

        todo_total = int((db.fetchone("SELECT COUNT(*) AS c FROM todos") or {"c": 0})["c"])
        todo_done = int((db.fetchone("SELECT COUNT(*) AS c FROM todos WHERE completed = 1") or {"c": 0})["c"])
        todo_urgent = db.fetchall(
            "SELECT * FROM todos WHERE completed = 0 ORDER BY CASE priority WHEN 'critical' THEN 1 WHEN 'high' THEN 2 WHEN 'medium' THEN 3 ELSE 4 END, id DESC LIMIT 5"
        )

        income_all = int((db.fetchone("SELECT COALESCE(SUM(amount), 0) AS s FROM transactions WHERE tx_type = 'income'") or {"s": 0})["s"])
        expense_all = int((db.fetchone("SELECT COALESCE(SUM(amount), 0) AS s FROM transactions WHERE tx_type = 'expense'") or {"s": 0})["s"])
        month_income = int((db.fetchone("SELECT COALESCE(SUM(amount), 0) AS s FROM transactions WHERE tx_type = 'income' AND tx_date LIKE %s", (f"{month_prefix}%",)) or {"s": 0})["s"])
        month_expense = int((db.fetchone("SELECT COALESCE(SUM(amount), 0) AS s FROM transactions WHERE tx_type = 'expense' AND tx_date LIKE %s", (f"{month_prefix}%",)) or {"s": 0})["s"])
        today_expense = int((db.fetchone("SELECT COALESCE(SUM(amount), 0) AS s FROM transactions WHERE tx_type = 'expense' AND tx_date = %s", (today,)) or {"s": 0})["s"])

        study_today = int((db.fetchone("SELECT COALESCE(SUM(duration_min), 0) AS s FROM study_sessions WHERE mode = 'focus' AND session_date = %s", (today,)) or {"s": 0})["s"])
        due_cards = int((db.fetchone("SELECT COUNT(*) AS c FROM flashcards WHERE next_review_date <= %s", (today,)) or {"c": 0})["c"])
        note_count = int((db.fetchone("SELECT COUNT(*) AS c FROM notes") or {"c": 0})["c"])

        # Weekly XP trend (last 7 days)
        weekly_xp = []
        for i in range(6, -1, -1):
            d = (date.today() - timedelta(days=i)).isoformat()
            s = int(
                (
                    db.fetchone(
                        "SELECT COALESCE(SUM(amount), 0) AS s FROM xp_logs WHERE amount > 0 AND SUBSTR(created_at, 1, 10) = %s",
                        (d,),
                    )
                    or {"s": 0}
                )["s"]
            )
            weekly_xp.append({"date": d, "xp": s})

        recent_logs = db.fetchall("SELECT * FROM xp_logs ORDER BY id DESC LIMIT 10")
        heatmap = _build_heatmap(db, 35)
        ai_cfg = get_ai_settings(db)

        return {
            "today": today,
            "db": DB_STATUS,
            "profile": profile,
            "checkup_today": checkup,
            "checkup_history": checkup_history,
            "quests": quests,
            "quests_done": sum(1 for q in quests if int(q["completed"]) == 1),
            "quests_total": len(quests),
            "quest_bonus_claimed": bonus_claimed,
            "todos": {"total": todo_total, "done": todo_done, "urgent": todo_urgent},
            "finance": {
                "balance": income_all - expense_all,
                "month_income": month_income,
                "month_expense": month_expense,
                "today_expense": today_expense,
                "monthly_budget": int(profile.get("monthly_budget", 0)),
            },
            "study": {
                "today_min": study_today,
                "target_min": int(profile.get("daily_study_target_min", 60)),
                "due_cards": due_cards,
            },
            "notes_count": note_count,
            "weekly_xp": weekly_xp,
            "recent_xp_logs": recent_logs,
            "heatmap": heatmap,
            "ai_provider": ai_cfg.get("chat_provider", "offline"),
        }


@app.get("/api/profile")
def api_get_profile():
    with get_db() as db:
        raw = db.fetchone("SELECT * FROM player_profile WHERE id = 1")
        if not raw:
            raise HTTPException(404, "Profil tidak ditemukan")
        return enrich_profile(raw)


@app.put("/api/profile")
def api_update_profile(payload: ProfileUpdate):
    with get_db() as db:
        fields = []
        values: list[Any] = []
        for key in ("hunter_name", "title", "monthly_budget", "daily_study_target_min", "sound_enabled"):
            val = getattr(payload, key)
            if val is not None:
                fields.append(f"{key} = %s")
                values.append(val)
        if fields:
            values.append(1)
            db.execute(f"UPDATE player_profile SET {', '.join(fields)} WHERE id = %s", values)
        raw = db.fetchone("SELECT * FROM player_profile WHERE id = 1")
        return enrich_profile(raw or {})


@app.post("/api/profile/allocate-stat")
def api_allocate_stat(payload: AllocateStatPayload):
    col = STAT_COLUMN_MAP[payload.stat]
    with get_db() as db:
        p = db.fetchone("SELECT * FROM player_profile WHERE id = 1")
        if not p:
            raise HTTPException(404, "Profil tidak ditemukan")
        available = int(p["stat_points"])
        if available < payload.points:
            raise HTTPException(400, f"Stat Point tidak cukup (tersisa {available} SP).")
        db.execute(
            f"UPDATE player_profile SET stat_points = stat_points - %s, {col} = {col} + %s WHERE id = 1",
            (payload.points, payload.points),
        )
        db.execute(
            "INSERT INTO xp_logs (source_type, amount, stat_type, reason) VALUES ('stat', 0, %s, %s)",
            (payload.stat, f"Mengalokasikan +{payload.points} SP ke {payload.stat}"),
        )
        updated = db.fetchone("SELECT * FROM player_profile WHERE id = 1")
        return enrich_profile(updated or {})


@app.get("/api/progression")
def api_progression():
    with get_db() as db:
        raw = db.fetchone("SELECT * FROM player_profile WHERE id = 1")
        achievements = db.fetchall("SELECT * FROM achievements ORDER BY unlocked DESC, xp_bonus ASC")
        xp_logs = db.fetchall("SELECT * FROM xp_logs ORDER BY id DESC LIMIT 40")
        return {
            "profile": enrich_profile(raw or {}),
            "achievements": achievements,
            "xp_logs": xp_logs,
        }


# -------------------- Routes: Daily Check-up --------------------


@app.post("/api/checkup")
def api_save_checkup(payload: CheckupPayload):
    cdate = payload.checkup_date or _today_str()
    with get_db() as db:
        existing = db.fetchone("SELECT * FROM daily_checkups WHERE checkup_date = %s", (cdate,))
        reward_event = None
        if existing:
            db.execute(
                """
                UPDATE daily_checkups
                SET mood = %s, energy = %s, sleep_hours = %s, water_glasses = %s,
                    focus_score = %s, gratitude = %s, reflection = %s, updated_at = NOW()
                WHERE checkup_date = %s
                """,
                (
                    payload.mood,
                    payload.energy,
                    payload.sleep_hours,
                    payload.water_glasses,
                    payload.focus_score,
                    payload.gratitude or "",
                    payload.reflection or "",
                    cdate,
                ),
            )
        else:
            db.execute(
                """
                INSERT INTO daily_checkups
                (checkup_date, mood, energy, sleep_hours, water_glasses, focus_score, gratitude, reflection, xp_awarded)
                VALUES (%s, %s, %s, %s, %s, %s, %s, %s, 40)
                """,
                (
                    cdate,
                    payload.mood,
                    payload.energy,
                    payload.sleep_hours,
                    payload.water_glasses,
                    payload.focus_score,
                    payload.gratitude or "",
                    payload.reflection or "",
                ),
            )
            reward_event = grant_xp(
                db,
                40,
                "checkup",
                f"Daily Check-up selesai ({cdate})",
                stat_type="VIT",
                stat_bonus=1,
            )
        saved = db.fetchone("SELECT * FROM daily_checkups WHERE checkup_date = %s", (cdate,))
        return {"checkup": saved, "reward": reward_event}


@app.get("/api/checkup/history")
def api_checkup_history(limit: int = Query(default=14, ge=1, le=90)):
    with get_db() as db:
        rows = db.fetchall(
            "SELECT * FROM daily_checkups ORDER BY checkup_date DESC LIMIT %s", (limit,)
        )
        return {"items": rows}


# -------------------- Routes: Daily Quests --------------------


@app.get("/api/quests")
def api_get_quests(quest_date: str | None = None):
    qdate = quest_date or _today_str()
    with get_db() as db:
        _ensure_daily_quest_logs(db, qdate)
        rows = db.fetchall(
            """
            SELECT t.*, COALESCE(l.progress, 0) AS progress, COALESCE(l.completed, 0) AS completed,
                   l.completed_at, l.quest_date
            FROM quest_templates t
            LEFT JOIN daily_quest_logs l ON l.template_id = t.id AND l.quest_date = %s
            ORDER BY t.is_active DESC, t.sort_order ASC, t.id ASC
            """,
            (qdate,),
        )
        bonus_claimed = bool(
            db.fetchone("SELECT quest_date FROM quest_bonus_claims WHERE quest_date = %s", (qdate,))
        )
        active = [r for r in rows if int(r["is_active"]) == 1]
        return {
            "quest_date": qdate,
            "quests": rows,
            "done": sum(1 for r in active if int(r["completed"]) == 1),
            "total": len(active),
            "bonus_claimed": bonus_claimed,
        }


@app.post("/api/quests/templates")
def api_create_quest_template(payload: QuestTemplatePayload):
    with get_db() as db:
        max_order = int((db.fetchone("SELECT COALESCE(MAX(sort_order), 0) AS m FROM quest_templates") or {"m": 0})["m"])
        qid = db.execute(
            """
            INSERT INTO quest_templates
            (title, description, category, stat_type, target_value, unit, xp_reward, rank_label, is_active, sort_order)
            VALUES (%s, %s, %s, %s, %s, %s, %s, %s, %s, %s)
            """,
            (
                payload.title.strip(),
                payload.description or "",
                payload.category,
                payload.stat_type,
                payload.target_value,
                payload.unit.strip() or "kali",
                payload.xp_reward,
                payload.rank_label,
                payload.is_active,
                max_order + 1,
            ),
        )
        _ensure_daily_quest_logs(db, _today_str())
        return db.fetchone("SELECT * FROM quest_templates WHERE id = %s", (qid,))


@app.put("/api/quests/templates/{template_id}")
def api_update_quest_template(template_id: int, payload: QuestTemplatePayload):
    with get_db() as db:
        existing = db.fetchone("SELECT id FROM quest_templates WHERE id = %s", (template_id,))
        if not existing:
            raise HTTPException(404, "Template quest tidak ditemukan")
        db.execute(
            """
            UPDATE quest_templates
            SET title = %s, description = %s, category = %s, stat_type = %s,
                target_value = %s, unit = %s, xp_reward = %s, rank_label = %s, is_active = %s
            WHERE id = %s
            """,
            (
                payload.title.strip(),
                payload.description or "",
                payload.category,
                payload.stat_type,
                payload.target_value,
                payload.unit.strip() or "kali",
                payload.xp_reward,
                payload.rank_label,
                payload.is_active,
                template_id,
            ),
        )
        # Keep today's target synced
        db.execute(
            "UPDATE daily_quest_logs SET target_value = %s WHERE template_id = %s AND quest_date = %s",
            (payload.target_value, template_id, _today_str()),
        )
        return db.fetchone("SELECT * FROM quest_templates WHERE id = %s", (template_id,))


@app.delete("/api/quests/templates/{template_id}")
def api_delete_quest_template(template_id: int):
    with get_db() as db:
        db.execute("DELETE FROM quest_templates WHERE id = %s", (template_id,))
        return {"deleted": True}


@app.post("/api/quests/{template_id}/progress")
def api_update_quest_progress(template_id: int, payload: QuestProgressPayload, quest_date: str | None = None):
    qdate = quest_date or _today_str()
    with get_db() as db:
        tpl = db.fetchone("SELECT * FROM quest_templates WHERE id = %s", (template_id,))
        if not tpl:
            raise HTTPException(404, "Quest tidak ditemukan")
        _ensure_daily_quest_logs(db, qdate)
        log = db.fetchone(
            "SELECT * FROM daily_quest_logs WHERE template_id = %s AND quest_date = %s",
            (template_id, qdate),
        )
        if not log:
            raise HTTPException(404, "Log quest gagal dibuat")

        target = int(tpl["target_value"])
        was_done = int(log["completed"]) == 1
        old_prog = int(log["progress"])

        if payload.completed is True:
            new_prog = target
        elif payload.completed is False:
            new_prog = 0
        elif payload.progress is not None:
            new_prog = max(0, min(target, int(payload.progress)))
        elif payload.delta is not None:
            new_prog = max(0, min(target, old_prog + int(payload.delta)))
        else:
            new_prog = target if not was_done else 0

        now_done = new_prog >= target
        reward_event = None
        bonus_event = None

        if now_done and not was_done:
            db.execute(
                """
                UPDATE daily_quest_logs
                SET progress = %s, target_value = %s, completed = 1, xp_awarded = %s, completed_at = NOW()
                WHERE id = %s
                """,
                (new_prog, target, int(tpl["xp_reward"]), log["id"]),
            )
            reward_event = grant_xp(
                db,
                int(tpl["xp_reward"]),
                "quest",
                f"Daily Quest selesai: {tpl['title']}",
                stat_type=tpl["stat_type"],
                stat_bonus=1,
            )
            bonus_event = _check_all_quests_bonus(db, qdate)
        elif not now_done and was_done:
            db.execute(
                """
                UPDATE daily_quest_logs
                SET progress = %s, target_value = %s, completed = 0, xp_awarded = 0, completed_at = NULL
                WHERE id = %s
                """,
                (new_prog, target, log["id"]),
            )
            reward_event = grant_xp(
                db,
                -int(log["xp_awarded"] or tpl["xp_reward"]),
                "quest_undo",
                f"Batal Daily Quest: {tpl['title']}",
                stat_type=tpl["stat_type"],
                stat_bonus=-1,
                touch_streak=False,
            )
        else:
            db.execute(
                "UPDATE daily_quest_logs SET progress = %s, target_value = %s WHERE id = %s",
                (new_prog, target, log["id"]),
            )

        updated = db.fetchone(
            """
            SELECT t.*, l.progress, l.completed, l.completed_at, l.quest_date
            FROM quest_templates t
            JOIN daily_quest_logs l ON l.template_id = t.id AND l.quest_date = %s
            WHERE t.id = %s
            """,
            (qdate, template_id),
        )
        return {"quest": updated, "reward": reward_event, "bonus_reward": bonus_event}


# -------------------- Routes: To-Do List --------------------


@app.get("/api/todos")
def api_get_todos(
    status: str = "all",
    priority: str | None = None,
    category: str | None = None,
    q: str | None = None,
):
    with get_db() as db:
        clauses = ["1=1"]
        params: list[Any] = []
        if status == "active":
            clauses.append("completed = 0")
        elif status == "done":
            clauses.append("completed = 1")
        if priority and priority != "all":
            clauses.append("priority = %s")
            params.append(priority)
        if category and category != "all":
            clauses.append("category = %s")
            params.append(category)
        if q:
            clauses.append("(title LIKE %s OR description LIKE %s)")
            like = f"%{q}%"
            params.extend([like, like])

        rows = db.fetchall(
            f"""
            SELECT * FROM todos
            WHERE {' AND '.join(clauses)}
            ORDER BY completed ASC,
                     CASE priority WHEN 'critical' THEN 1 WHEN 'high' THEN 2 WHEN 'medium' THEN 3 ELSE 4 END,
                     COALESCE(due_date, '9999-12-31') ASC,
                     id DESC
            """,
            params,
        )
        return {"items": rows}


@app.post("/api/todos")
def api_create_todo(payload: TodoPayload):
    with get_db() as db:
        tid = db.execute(
            """
            INSERT INTO todos (title, description, priority, category, due_date, xp_reward)
            VALUES (%s, %s, %s, %s, %s, %s)
            """,
            (
                payload.title.strip(),
                payload.description or "",
                payload.priority,
                payload.category,
                payload.due_date or None,
                payload.xp_reward,
            ),
        )
        return db.fetchone("SELECT * FROM todos WHERE id = %s", (tid,))


@app.put("/api/todos/{todo_id}")
def api_update_todo(todo_id: int, payload: TodoUpdatePayload):
    with get_db() as db:
        existing = db.fetchone("SELECT * FROM todos WHERE id = %s", (todo_id,))
        if not existing:
            raise HTTPException(404, "Tugas tidak ditemukan")

        fields = []
        values: list[Any] = []
        for k in ("title", "description", "priority", "category", "due_date", "xp_reward"):
            val = getattr(payload, k)
            if val is not None:
                fields.append(f"{k} = %s")
                values.append(val.strip() if isinstance(val, str) else val)

        reward_event = None
        quest_events: list[dict[str, Any]] = []
        bonus_event = None

        if payload.completed is not None:
            was_done = int(existing["completed"]) == 1
            now_done = bool(payload.completed)
            fields.append("completed = %s")
            values.append(1 if now_done else 0)
            if now_done and not was_done:
                fields.append("completed_at = NOW()")
                if int(existing["xp_awarded"]) == 0:
                    fields.append("xp_awarded = 1")
                    xp_val = int(payload.xp_reward if payload.xp_reward is not None else existing["xp_reward"])
                    reward_event = grant_xp(
                        db,
                        xp_val,
                        "todo",
                        f"Misi selesai: {existing['title']}",
                        stat_type="DIS",
                        stat_bonus=1 if payload.priority == "critical" or existing["priority"] == "critical" else 0,
                    )
                    quest_events = _auto_progress_quest(db, "DIS", 1)
                    if quest_events:
                        bonus_event = _check_all_quests_bonus(db, _today_str())
            elif not now_done and was_done:
                fields.append("completed_at = NULL")
                if int(existing["xp_awarded"]) == 1:
                    fields.append("xp_awarded = 0")
                    reward_event = grant_xp(
                        db,
                        -int(existing["xp_reward"]),
                        "todo_undo",
                        f"Batal misi: {existing['title']}",
                        stat_type="DIS",
                        stat_bonus=0,
                        touch_streak=False,
                    )

        if fields:
            values.append(todo_id)
            db.execute(f"UPDATE todos SET {', '.join(fields)}, updated_at = NOW() WHERE id = %s", values)

        return {
            "todo": db.fetchone("SELECT * FROM todos WHERE id = %s", (todo_id,)),
            "reward": reward_event,
            "quest_events": quest_events,
            "bonus_reward": bonus_event,
        }


@app.delete("/api/todos/{todo_id}")
def api_delete_todo(todo_id: int):
    with get_db() as db:
        db.execute("DELETE FROM todos WHERE id = %s", (todo_id,))
        return {"deleted": True}


# -------------------- Routes: Finance (Uang Keluar Masuk & Tabungan) --------------------


@app.get("/api/finance")
def api_get_finance(
    month: str | None = None,
    tx_type: str = "all",
    q: str | None = None,
):
    m = month or _today_str()[:7]
    with get_db() as db:
        clauses = ["tx_date LIKE %s"]
        params: list[Any] = [f"{m}%"]
        if tx_type in ("income", "expense"):
            clauses.append("tx_type = %s")
            params.append(tx_type)
        if q:
            clauses.append("(note LIKE %s OR category LIKE %s)")
            params.extend([f"%{q}%", f"%{q}%"])

        items = db.fetchall(
            f"SELECT * FROM transactions WHERE {' AND '.join(clauses)} ORDER BY tx_date DESC, id DESC",
            params,
        )

        income_all = int((db.fetchone("SELECT COALESCE(SUM(amount), 0) AS s FROM transactions WHERE tx_type = 'income'") or {"s": 0})["s"])
        expense_all = int((db.fetchone("SELECT COALESCE(SUM(amount), 0) AS s FROM transactions WHERE tx_type = 'expense'") or {"s": 0})["s"])
        month_income = int((db.fetchone("SELECT COALESCE(SUM(amount), 0) AS s FROM transactions WHERE tx_type = 'income' AND tx_date LIKE %s", (f"{m}%",)) or {"s": 0})["s"])
        month_expense = int((db.fetchone("SELECT COALESCE(SUM(amount), 0) AS s FROM transactions WHERE tx_type = 'expense' AND tx_date LIKE %s", (f"{m}%",)) or {"s": 0})["s"])

        by_category = db.fetchall(
            """
            SELECT category, SUM(amount) AS total
            FROM transactions
            WHERE tx_type = 'expense' AND tx_date LIKE %s
            GROUP BY category
            ORDER BY total DESC
            """,
            (f"{m}%",),
        )

        # Last 7 days cashflow trend
        trend = []
        for i in range(6, -1, -1):
            d = (date.today() - timedelta(days=i)).isoformat()
            inc = int((db.fetchone("SELECT COALESCE(SUM(amount), 0) AS s FROM transactions WHERE tx_type = 'income' AND tx_date = %s", (d,)) or {"s": 0})["s"])
            exp = int((db.fetchone("SELECT COALESCE(SUM(amount), 0) AS s FROM transactions WHERE tx_type = 'expense' AND tx_date = %s", (d,)) or {"s": 0})["s"])
            trend.append({"date": d, "income": inc, "expense": exp})

        goals = db.fetchall("SELECT * FROM saving_goals ORDER BY id DESC")
        profile = db.fetchone("SELECT monthly_budget FROM player_profile WHERE id = 1") or {"monthly_budget": 0}
        budget = int(profile.get("monthly_budget", 0))
        savings_rate = round(((month_income - month_expense) / month_income) * 100, 1) if month_income > 0 else 0

        return {
            "month": m,
            "summary": {
                "balance": income_all - expense_all,
                "month_income": month_income,
                "month_expense": month_expense,
                "month_net": month_income - month_expense,
                "monthly_budget": budget,
                "budget_pct": round((month_expense / budget) * 100, 1) if budget > 0 else 0,
                "savings_rate": savings_rate,
            },
            "by_category": by_category,
            "trend": trend,
            "transactions": items,
            "saving_goals": goals,
        }


@app.post("/api/finance/transactions")
def api_create_transaction(payload: TransactionPayload):
    tx_date = payload.tx_date or _today_str()
    with get_db() as db:
        tid = db.execute(
            """
            INSERT INTO transactions (tx_type, amount, category, payment_method, note, tx_date)
            VALUES (%s, %s, %s, %s, %s, %s)
            """,
            (payload.tx_type, payload.amount, payload.category, payload.payment_method, payload.note or "", tx_date),
        )
        # Award modest daily-capped FIN XP (max 3x/day)
        today_logs = int(
            (
                db.fetchone(
                    "SELECT COUNT(*) AS c FROM xp_logs WHERE source_type = 'finance' AND SUBSTR(created_at, 1, 10) = %s",
                    (_today_str(),),
                )
                or {"c": 0}
            )["c"]
        )
        reward_event = None
        if today_logs < 3:
            reward_event = grant_xp(
                db,
                15,
                "finance",
                f"Mencatat {('pemasukan' if payload.tx_type == 'income' else 'pengeluaran')}: {payload.category}",
                stat_type="FIN",
                stat_bonus=0,
            )
        quest_events = _auto_progress_quest(db, "FIN", 1)
        bonus_event = _check_all_quests_bonus(db, _today_str()) if quest_events else None
        return {
            "transaction": db.fetchone("SELECT * FROM transactions WHERE id = %s", (tid,)),
            "reward": reward_event,
            "quest_events": quest_events,
            "bonus_reward": bonus_event,
        }


@app.delete("/api/finance/transactions/{tx_id}")
def api_delete_transaction(tx_id: int):
    with get_db() as db:
        db.execute("DELETE FROM transactions WHERE id = %s", (tx_id,))
        return {"deleted": True}


@app.post("/api/finance/goals")
def api_create_goal(payload: SavingGoalPayload):
    with get_db() as db:
        gid = db.execute(
            """
            INSERT INTO saving_goals (name, target_amount, current_amount, deadline, note)
            VALUES (%s, %s, %s, %s, %s)
            """,
            (payload.name.strip(), payload.target_amount, payload.current_amount, payload.deadline or None, payload.note or ""),
        )
        return db.fetchone("SELECT * FROM saving_goals WHERE id = %s", (gid,))


@app.post("/api/finance/goals/{goal_id}/deposit")
def api_deposit_goal(goal_id: int, payload: SavingDepositPayload):
    with get_db() as db:
        g = db.fetchone("SELECT * FROM saving_goals WHERE id = %s", (goal_id,))
        if not g:
            raise HTTPException(404, "Target tabungan tidak ditemukan")
        new_amt = int(g["current_amount"]) + payload.amount
        db.execute("UPDATE saving_goals SET current_amount = %s, updated_at = NOW() WHERE id = %s", (new_amt, goal_id))
        reward_event = None
        if new_amt >= int(g["target_amount"]) and int(g["current_amount"]) < int(g["target_amount"]):
            reward_event = grant_xp(
                db, 80, "saving_goal", f"Target tabungan tercapai: {g['name']}", stat_type="FIN", stat_bonus=2
            )
        return {
            "goal": db.fetchone("SELECT * FROM saving_goals WHERE id = %s", (goal_id,)),
            "reward": reward_event,
        }


@app.delete("/api/finance/goals/{goal_id}")
def api_delete_goal(goal_id: int):
    with get_db() as db:
        db.execute("DELETE FROM saving_goals WHERE id = %s", (goal_id,))
        return {"deleted": True}


# -------------------- Routes: Notes (Shadow Grimoire) --------------------


@app.get("/api/notes")
def api_get_notes(category: str | None = None, q: str | None = None):
    with get_db() as db:
        clauses = ["1=1"]
        params: list[Any] = []
        if category and category != "all":
            clauses.append("category = %s")
            params.append(category)
        if q:
            clauses.append("(title LIKE %s OR content LIKE %s OR tags LIKE %s)")
            like = f"%{q}%"
            params.extend([like, like, like])
        rows = db.fetchall(
            f"SELECT * FROM notes WHERE {' AND '.join(clauses)} ORDER BY is_pinned DESC, updated_at DESC, id DESC",
            params,
        )
        return {"items": rows}


@app.post("/api/notes")
def api_create_note(payload: NotePayload):
    with get_db() as db:
        nid = db.execute(
            """
            INSERT INTO notes (title, content, category, tags, color_accent, is_pinned)
            VALUES (%s, %s, %s, %s, %s, %s)
            """,
            (
                payload.title.strip(),
                payload.content,
                payload.category,
                payload.tags or "",
                payload.color_accent,
                payload.is_pinned,
            ),
        )
        today_logs = int(
            (
                db.fetchone(
                    "SELECT COUNT(*) AS c FROM xp_logs WHERE source_type = 'note' AND SUBSTR(created_at, 1, 10) = %s",
                    (_today_str(),),
                )
                or {"c": 0}
            )["c"]
        )
        reward_event = None
        if today_logs < 2:
            reward_event = grant_xp(
                db, 20, "note", f"Menulis catatan: {payload.title.strip()}", stat_type="WIS", stat_bonus=0
            )
        quest_events = _auto_progress_quest(db, "WIS", 1)
        bonus_event = _check_all_quests_bonus(db, _today_str()) if quest_events else None
        return {
            "note": db.fetchone("SELECT * FROM notes WHERE id = %s", (nid,)),
            "reward": reward_event,
            "quest_events": quest_events,
            "bonus_reward": bonus_event,
        }


@app.put("/api/notes/{note_id}")
def api_update_note(note_id: int, payload: NotePayload):
    with get_db() as db:
        existing = db.fetchone("SELECT id FROM notes WHERE id = %s", (note_id,))
        if not existing:
            raise HTTPException(404, "Catatan tidak ditemukan")
        db.execute(
            """
            UPDATE notes
            SET title = %s, content = %s, category = %s, tags = %s, color_accent = %s, is_pinned = %s, updated_at = NOW()
            WHERE id = %s
            """,
            (
                payload.title.strip(),
                payload.content,
                payload.category,
                payload.tags or "",
                payload.color_accent,
                payload.is_pinned,
                note_id,
            ),
        )
        return db.fetchone("SELECT * FROM notes WHERE id = %s", (note_id,))


@app.delete("/api/notes/{note_id}")
def api_delete_note(note_id: int):
    with get_db() as db:
        db.execute("DELETE FROM notes WHERE id = %s", (note_id,))
        return {"deleted": True}


# -------------------- Routes: Study Suite (Training Ground) --------------------


@app.get("/api/study")
def api_get_study():
    today = _today_str()
    with get_db() as db:
        sessions = db.fetchall("SELECT * FROM study_sessions ORDER BY id DESC LIMIT 30")
        today_min = int((db.fetchone("SELECT COALESCE(SUM(duration_min), 0) AS s FROM study_sessions WHERE mode = 'focus' AND session_date = %s", (today,)) or {"s": 0})["s"])
        total_min = int((db.fetchone("SELECT COALESCE(SUM(duration_min), 0) AS s FROM study_sessions WHERE mode = 'focus'") or {"s": 0})["s"])
        by_subject = db.fetchall(
            """
            SELECT subject, SUM(duration_min) AS minutes
            FROM study_sessions
            WHERE mode = 'focus'
            GROUP BY subject
            ORDER BY minutes DESC
            LIMIT 8
            """
        )
        flashcards = db.fetchall("SELECT * FROM flashcards ORDER BY next_review_date ASC, id DESC")
        due_cards = [f for f in flashcards if f["next_review_date"] <= today]
        decks = sorted({f["deck"] for f in flashcards})
        profile = db.fetchone("SELECT daily_study_target_min FROM player_profile WHERE id = 1") or {"daily_study_target_min": 60}
        return {
            "today_min": today_min,
            "total_min": total_min,
            "target_min": int(profile.get("daily_study_target_min", 60)),
            "by_subject": by_subject,
            "sessions": sessions,
            "flashcards": flashcards,
            "due_cards_count": len(due_cards),
            "decks": decks,
        }


@app.post("/api/study/sessions")
def api_log_study_session(payload: StudySessionPayload):
    sdate = payload.session_date or _today_str()
    with get_db() as db:
        xp_val = max(10, int(payload.duration_min * 1.4)) if payload.mode == "focus" else 10
        sid = db.execute(
            """
            INSERT INTO study_sessions (subject, mode, duration_min, completed, note, session_date, xp_awarded)
            VALUES (%s, %s, %s, %s, %s, %s, %s)
            """,
            (payload.subject.strip() or "Fokus Umum", payload.mode, payload.duration_min, payload.completed, payload.note or "", sdate, xp_val),
        )
        reward_event = grant_xp(
            db,
            xp_val,
            "study",
            f"Sesi belajar ({payload.duration_min}m): {payload.subject}",
            stat_type="INT",
            stat_bonus=1 if payload.mode == "focus" and payload.duration_min >= 20 else 0,
        )
        quest_events = _auto_progress_quest(db, "INT", payload.duration_min) if payload.mode == "focus" else []
        bonus_event = _check_all_quests_bonus(db, _today_str()) if quest_events else None
        return {
            "session": db.fetchone("SELECT * FROM study_sessions WHERE id = %s", (sid,)),
            "reward": reward_event,
            "quest_events": quest_events,
            "bonus_reward": bonus_event,
        }


@app.delete("/api/study/sessions/{session_id}")
def api_delete_study_session(session_id: int):
    with get_db() as db:
        db.execute("DELETE FROM study_sessions WHERE id = %s", (session_id,))
        return {"deleted": True}


@app.post("/api/study/flashcards")
def api_create_flashcard(payload: FlashcardPayload):
    with get_db() as db:
        fid = db.execute(
            """
            INSERT INTO flashcards (deck, question, answer, ease, interval_days, reviews_count, next_review_date)
            VALUES (%s, %s, %s, 2, 1, 0, %s)
            """,
            (payload.deck.strip() or "Umum", payload.question.strip(), payload.answer.strip(), _today_str()),
        )
        return db.fetchone("SELECT * FROM flashcards WHERE id = %s", (fid,))


@app.post("/api/study/flashcards/{card_id}/review")
def api_review_flashcard(card_id: int, payload: FlashcardReviewPayload):
    with get_db() as db:
        card = db.fetchone("SELECT * FROM flashcards WHERE id = %s", (card_id,))
        if not card:
            raise HTTPException(404, "Flashcard tidak ditemukan")
        interval = int(card["interval_days"])
        ease = int(card["ease"])
        if payload.rating == "again":
            new_interval = 1
            new_ease = max(1, ease - 1)
            xp_val = 5
        elif payload.rating == "good":
            new_interval = max(2, interval * 2)
            new_ease = min(4, ease)
            xp_val = 12
        else:
            new_interval = max(4, interval * 3)
            new_ease = min(5, ease + 1)
            xp_val = 15

        next_date = (date.today() + timedelta(days=new_interval)).isoformat()
        db.execute(
            """
            UPDATE flashcards
            SET ease = %s, interval_days = %s, reviews_count = reviews_count + 1,
                next_review_date = %s, updated_at = NOW()
            WHERE id = %s
            """,
            (new_ease, new_interval, next_date, card_id),
        )
        reward_event = grant_xp(
            db, xp_val, "flashcard", f"Review flashcard ({card['deck']})", stat_type="INT", stat_bonus=0
        )
        return {
            "card": db.fetchone("SELECT * FROM flashcards WHERE id = %s", (card_id,)),
            "reward": reward_event,
        }


@app.delete("/api/study/flashcards/{card_id}")
def api_delete_flashcard(card_id: int):
    with get_db() as db:
        db.execute("DELETE FROM flashcards WHERE id = %s", (card_id,))
        return {"deleted": True}


# -------------------- Routes: Chatbot & AI Settings --------------------


@app.get("/api/chat/history")
def api_chat_history():
    with get_db() as db:
        msgs = db.fetchall("SELECT * FROM chat_messages ORDER BY id ASC LIMIT 200")
        cfg = get_ai_settings(db)
        masked = {**cfg, "has_api_key": bool(cfg.get("chat_api_key")), "chat_api_key": ""}
        return {"messages": msgs, "settings": masked}


@app.post("/api/chat/send")
def api_chat_send(payload: ChatSendPayload):
    text = payload.message.strip()
    if not text:
        raise HTTPException(400, "Pesan tidak boleh kosong")
    with get_db() as db:
        res = ask_chatbot(db, text)
        uid = db.execute(
            "INSERT INTO chat_messages (role, content, provider) VALUES ('user', %s, %s)",
            (text, res.get("provider", "offline")),
        )
        aid = db.execute(
            "INSERT INTO chat_messages (role, content, provider) VALUES ('assistant', %s, %s)",
            (res["reply"], res.get("provider", "offline")),
        )
        return {
            "user_message": db.fetchone("SELECT * FROM chat_messages WHERE id = %s", (uid,)),
            "assistant_message": db.fetchone("SELECT * FROM chat_messages WHERE id = %s", (aid,)),
            "meta": res,
        }


@app.delete("/api/chat/clear")
def api_chat_clear():
    with get_db() as db:
        db.execute("DELETE FROM chat_messages")
        db.execute(
            "INSERT INTO chat_messages (role, content, provider) VALUES ('assistant', %s, 'offline')",
            ("[SYSTEM] Riwayat obrolan telah dibersihkan. Siap menerima perintah baru, Hunter.",),
        )
        return {"cleared": True}


@app.put("/api/chat/settings")
def api_save_ai_settings(payload: AISettingsPayload):
    with get_db() as db:
        updates = {
            "chat_provider": payload.chat_provider.strip(),
            "chat_api_base": payload.chat_api_base.strip(),
            "chat_model": payload.chat_model.strip(),
            "chat_persona": payload.chat_persona,
            "chat_include_context": "1" if payload.chat_include_context else "0",
        }
        # Only overwrite key when user provides a non-empty string OR explicitly clears via "__CLEAR__"
        if payload.chat_api_key == "__CLEAR__":
            updates["chat_api_key"] = ""
        elif payload.chat_api_key:
            updates["chat_api_key"] = payload.chat_api_key.strip()

        for k, v in updates.items():
            db.execute(
                """
                INSERT INTO app_settings (setting_key, setting_value) VALUES (%s, %s)
                ON DUPLICATE KEY UPDATE setting_value = VALUES(setting_value)
                """
                if db.engine == "mysql"
                else """
                INSERT INTO app_settings (setting_key, setting_value) VALUES (%s, %s)
                ON CONFLICT(setting_key) DO UPDATE SET setting_value = excluded.setting_value, updated_at = datetime('now', 'localtime')
                """,
                (k, v),
            )
        cfg = get_ai_settings(db)
        return {**cfg, "has_api_key": bool(cfg.get("chat_api_key")), "chat_api_key": ""}


@app.post("/api/chat/test")
def api_test_ai_connection():
    with get_db() as db:
        cfg = get_ai_settings(db)
        if cfg.get("chat_provider") == "offline":
            return {"ok": True, "provider": "offline", "message": "Mode Offline Smart Assistant selalu siap!"}
        try:
            reply = call_openai_compatible_api(
                api_base=cfg.get("chat_api_base", ""),
                api_key=cfg.get("chat_api_key", ""),
                model=cfg.get("chat_model", ""),
                messages=[{"role": "user", "content": "Balas singkat: SYSTEM OK"}],
                timeout=20,
            )
            return {"ok": True, "provider": cfg.get("chat_provider"), "message": reply[:200]}
        except Exception as exc:
            return JSONResponse(status_code=502, content={"ok": False, "error": str(exc)})


# -------------------- Routes: Export & Global Search --------------------


@app.get("/api/export")
def api_export_backup():
    with get_db() as db:
        data = {
            "exported_at": _today_str(),
            "db_engine": db.engine,
            "profile": db.fetchone("SELECT * FROM player_profile WHERE id = 1"),
            "daily_checkups": db.fetchall("SELECT * FROM daily_checkups ORDER BY checkup_date DESC"),
            "quest_templates": db.fetchall("SELECT * FROM quest_templates ORDER BY sort_order ASC"),
            "daily_quest_logs": db.fetchall("SELECT * FROM daily_quest_logs ORDER BY quest_date DESC"),
            "todos": db.fetchall("SELECT * FROM todos ORDER BY id DESC"),
            "transactions": db.fetchall("SELECT * FROM transactions ORDER BY tx_date DESC"),
            "saving_goals": db.fetchall("SELECT * FROM saving_goals ORDER BY id DESC"),
            "notes": db.fetchall("SELECT * FROM notes ORDER BY id DESC"),
            "study_sessions": db.fetchall("SELECT * FROM study_sessions ORDER BY id DESC"),
            "flashcards": db.fetchall("SELECT * FROM flashcards ORDER BY id DESC"),
            "achievements": db.fetchall("SELECT * FROM achievements"),
            "xp_logs": db.fetchall("SELECT * FROM xp_logs ORDER BY id DESC LIMIT 200"),
        }
        return JSONResponse(
            content=data,
            headers={"Content-Disposition": f'attachment; filename="dailylevel-backup-{_today_str()}.json"'},
        )


@app.get("/api/search")
def api_global_search(q: str = Query(min_length=1)):
    like = f"%{q}%"
    with get_db() as db:
        todos = db.fetchall("SELECT id, title, priority, completed FROM todos WHERE title LIKE %s LIMIT 5", (like,))
        notes = db.fetchall("SELECT id, title, category FROM notes WHERE title LIKE %s OR content LIKE %s LIMIT 5", (like, like))
        quests = db.fetchall("SELECT id, title, stat_type, xp_reward FROM quest_templates WHERE title LIKE %s LIMIT 5", (like,))
        cards = db.fetchall("SELECT id, deck, question FROM flashcards WHERE question LIKE %s OR answer LIKE %s LIMIT 5", (like, like))
        return {"todos": todos, "notes": notes, "quests": quests, "flashcards": cards}


# -------------------- Static Frontend --------------------

if FRONTEND_DIR.exists():
    app.mount("/dist", StaticFiles(directory=str(FRONTEND_DIR / "dist")), name="dist")
    app.mount("/js", StaticFiles(directory=str(FRONTEND_DIR / "js")), name="js")
    if (FRONTEND_DIR / "icons").exists():
        app.mount("/icons", StaticFiles(directory=str(FRONTEND_DIR / "icons")), name="icons")


@app.get("/styles.css")
def serve_css():
    return FileResponse(str(FRONTEND_DIR / "styles.css"))


@app.get("/manifest.webmanifest")
def serve_manifest():
    return FileResponse(str(FRONTEND_DIR / "manifest.webmanifest"), media_type="application/manifest+json")


@app.get("/sw.js")
def serve_sw():
    return FileResponse(str(FRONTEND_DIR / "sw.js"), media_type="application/javascript")


@app.get("/")
def serve_index():
    return FileResponse(str(FRONTEND_DIR / "index.html"))
