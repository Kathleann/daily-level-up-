from __future__ import annotations

import re
import sqlite3
from contextlib import contextmanager
from datetime import date, datetime, timedelta
from decimal import Decimal
from typing import Any, Generator, Iterable

from backend.config import SCHEMA_PATH, settings

try:
    import pymysql
    from pymysql.cursors import DictCursor
except ImportError:  # pragma: no cover
    pymysql = None  # type: ignore
    DictCursor = None  # type: ignore


ACTIVE_ENGINE = settings.DB_ENGINE
LAST_DB_ERROR: str | None = None


def _normalize_value(value: Any) -> Any:
    if isinstance(value, Decimal):
        return float(value)
    if isinstance(value, datetime):
        return value.strftime("%Y-%m-%d %H:%M:%S")
    if isinstance(value, date):
        return value.isoformat()
    return value


def _normalize_row(row: dict[str, Any] | None) -> dict[str, Any] | None:
    if row is None:
        return None
    return {k: _normalize_value(v) for k, v in row.items()}


def _mysql_connect(include_db: bool = True):
    if pymysql is None:
        raise RuntimeError(
            "PyMySQL belum terpasang. Jalankan: pip install -r backend/requirements.txt"
        )
    kwargs: dict[str, Any] = {
        "host": settings.MYSQL_HOST,
        "port": settings.MYSQL_PORT,
        "user": settings.MYSQL_USER,
        "password": settings.MYSQL_PASSWORD,
        "charset": "utf8mb4",
        "cursorclass": DictCursor,
        "autocommit": False,
        "connect_timeout": 5,
    }
    if include_db:
        kwargs["database"] = settings.MYSQL_DATABASE
    if settings.MYSQL_SSL:
        if settings.MYSQL_SSL_CA:
            kwargs["ssl"] = {"ca": settings.MYSQL_SSL_CA}
        else:
            kwargs["ssl"] = {"check_hostname": False}
    return pymysql.connect(**kwargs)


SQLITE_SCHEMA = """
CREATE TABLE IF NOT EXISTS player_profile (
  id INTEGER PRIMARY KEY,
  hunter_name TEXT NOT NULL DEFAULT 'Hunter',
  title TEXT NOT NULL DEFAULT 'Awakened Novice',
  level INTEGER NOT NULL DEFAULT 1,
  current_xp INTEGER NOT NULL DEFAULT 0,
  total_xp INTEGER NOT NULL DEFAULT 0,
  stat_points INTEGER NOT NULL DEFAULT 3,
  stat_str INTEGER NOT NULL DEFAULT 10,
  stat_int INTEGER NOT NULL DEFAULT 10,
  stat_dis INTEGER NOT NULL DEFAULT 10,
  stat_fin INTEGER NOT NULL DEFAULT 10,
  stat_vit INTEGER NOT NULL DEFAULT 10,
  stat_wis INTEGER NOT NULL DEFAULT 10,
  streak_days INTEGER NOT NULL DEFAULT 0,
  best_streak INTEGER NOT NULL DEFAULT 0,
  last_active_date TEXT NULL,
  monthly_budget INTEGER NOT NULL DEFAULT 2500000,
  daily_study_target_min INTEGER NOT NULL DEFAULT 60,
  sound_enabled INTEGER NOT NULL DEFAULT 1,
  updated_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
);

CREATE TABLE IF NOT EXISTS daily_checkups (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  checkup_date TEXT NOT NULL UNIQUE,
  mood INTEGER NOT NULL DEFAULT 3,
  energy INTEGER NOT NULL DEFAULT 3,
  sleep_hours REAL NOT NULL DEFAULT 7.0,
  water_glasses INTEGER NOT NULL DEFAULT 0,
  focus_score INTEGER NOT NULL DEFAULT 3,
  gratitude TEXT NULL,
  reflection TEXT NULL,
  xp_awarded INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
);

CREATE TABLE IF NOT EXISTS quest_templates (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  description TEXT NULL,
  category TEXT NOT NULL DEFAULT 'Umum',
  stat_type TEXT NOT NULL DEFAULT 'DIS',
  target_value INTEGER NOT NULL DEFAULT 1,
  unit TEXT NOT NULL DEFAULT 'kali',
  xp_reward INTEGER NOT NULL DEFAULT 35,
  rank_label TEXT NOT NULL DEFAULT 'E',
  is_active INTEGER NOT NULL DEFAULT 1,
  sort_order INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
);

CREATE TABLE IF NOT EXISTS daily_quest_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  template_id INTEGER NOT NULL,
  quest_date TEXT NOT NULL,
  progress INTEGER NOT NULL DEFAULT 0,
  target_value INTEGER NOT NULL DEFAULT 1,
  completed INTEGER NOT NULL DEFAULT 0,
  xp_awarded INTEGER NOT NULL DEFAULT 0,
  completed_at TEXT NULL,
  UNIQUE(template_id, quest_date),
  FOREIGN KEY (template_id) REFERENCES quest_templates(id) ON DELETE CASCADE
);

CREATE TABLE IF NOT EXISTS quest_bonus_claims (
  quest_date TEXT PRIMARY KEY,
  xp_awarded INTEGER NOT NULL DEFAULT 100,
  claimed_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
);

CREATE TABLE IF NOT EXISTS todos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  description TEXT NULL,
  priority TEXT NOT NULL DEFAULT 'medium',
  category TEXT NOT NULL DEFAULT 'Umum',
  due_date TEXT NULL,
  completed INTEGER NOT NULL DEFAULT 0,
  xp_reward INTEGER NOT NULL DEFAULT 25,
  xp_awarded INTEGER NOT NULL DEFAULT 0,
  completed_at TEXT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
);

CREATE TABLE IF NOT EXISTS transactions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  tx_type TEXT NOT NULL,
  amount INTEGER NOT NULL,
  category TEXT NOT NULL DEFAULT 'Lainnya',
  payment_method TEXT NOT NULL DEFAULT 'Cash',
  note TEXT NULL,
  tx_date TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
);

CREATE TABLE IF NOT EXISTS saving_goals (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  name TEXT NOT NULL,
  target_amount INTEGER NOT NULL,
  current_amount INTEGER NOT NULL DEFAULT 0,
  deadline TEXT NULL,
  note TEXT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
);

CREATE TABLE IF NOT EXISTS notes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  title TEXT NOT NULL,
  content TEXT NOT NULL,
  category TEXT NOT NULL DEFAULT 'Harian',
  tags TEXT NULL,
  color_accent TEXT NOT NULL DEFAULT 'cyan',
  is_pinned INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
);

CREATE TABLE IF NOT EXISTS study_sessions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  subject TEXT NOT NULL DEFAULT 'Fokus Umum',
  mode TEXT NOT NULL DEFAULT 'focus',
  duration_min INTEGER NOT NULL DEFAULT 25,
  completed INTEGER NOT NULL DEFAULT 1,
  note TEXT NULL,
  session_date TEXT NOT NULL,
  xp_awarded INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
);

CREATE TABLE IF NOT EXISTS flashcards (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  deck TEXT NOT NULL DEFAULT 'Umum',
  question TEXT NOT NULL,
  answer TEXT NOT NULL,
  ease INTEGER NOT NULL DEFAULT 2,
  interval_days INTEGER NOT NULL DEFAULT 1,
  reviews_count INTEGER NOT NULL DEFAULT 0,
  next_review_date TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime')),
  updated_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
);

CREATE TABLE IF NOT EXISTS achievements (
  code TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  description TEXT NOT NULL,
  rank_tier TEXT NOT NULL DEFAULT 'E-Rank',
  xp_bonus INTEGER NOT NULL DEFAULT 50,
  unlocked INTEGER NOT NULL DEFAULT 0,
  unlocked_at TEXT NULL
);

CREATE TABLE IF NOT EXISTS xp_logs (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  source_type TEXT NOT NULL,
  amount INTEGER NOT NULL,
  stat_type TEXT NULL,
  reason TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
);

CREATE TABLE IF NOT EXISTS chat_messages (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  role TEXT NOT NULL,
  content TEXT NOT NULL,
  provider TEXT NOT NULL DEFAULT 'offline',
  created_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
);

CREATE TABLE IF NOT EXISTS app_settings (
  setting_key TEXT PRIMARY KEY,
  setting_value TEXT NOT NULL,
  updated_at TEXT NOT NULL DEFAULT (datetime('now', 'localtime'))
);
"""


def _sqlite_connect() -> sqlite3.Connection:
    settings.SQLITE_PATH.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(settings.SQLITE_PATH))
    conn.row_factory = sqlite3.Row
    conn.execute("PRAGMA foreign_keys = ON")
    return conn


def _translate_query_for_sqlite(sql: str) -> str:
    q = sql.replace("%s", "?")
    q = re.sub(r"\bNOW\(\)", "datetime('now', 'localtime')", q, flags=re.IGNORECASE)
    q = q.replace("INSERT IGNORE INTO", "INSERT OR IGNORE INTO")
    return q


class DB:
    """Thin dual-engine wrapper: uses MySQL 8 (PyMySQL) by default, SQLite if configured/fallback."""

    def __init__(self, conn: Any, engine: str) -> None:
        self.conn = conn
        self.engine = engine

    def execute(self, sql: str, params: Iterable[Any] | None = None) -> int:
        p = tuple(params or ())
        if self.engine == "mysql":
            with self.conn.cursor() as cur:
                cur.execute(sql, p)
                return int(cur.lastrowid or 0)
        q = _translate_query_for_sqlite(sql)
        cur = self.conn.execute(q, p)
        return int(cur.lastrowid or 0)

    def fetchone(self, sql: str, params: Iterable[Any] | None = None) -> dict[str, Any] | None:
        p = tuple(params or ())
        if self.engine == "mysql":
            with self.conn.cursor() as cur:
                cur.execute(sql, p)
                row = cur.fetchone()
                return _normalize_row(row) if row else None
        q = _translate_query_for_sqlite(sql)
        cur = self.conn.execute(q, p)
        row = cur.fetchone()
        return _normalize_row(dict(row)) if row else None

    def fetchall(self, sql: str, params: Iterable[Any] | None = None) -> list[dict[str, Any]]:
        p = tuple(params or ())
        if self.engine == "mysql":
            with self.conn.cursor() as cur:
                cur.execute(sql, p)
                rows = cur.fetchall()
                return [_normalize_row(r) for r in rows if r is not None]
        q = _translate_query_for_sqlite(sql)
        cur = self.conn.execute(q, p)
        return [_normalize_row(dict(r)) for r in cur.fetchall() if r is not None]  # type: ignore

    def commit(self) -> None:
        self.conn.commit()


@contextmanager
def get_db() -> Generator[DB, None, None]:
    if ACTIVE_ENGINE == "mysql":
        conn = _mysql_connect(include_db=True)
    else:
        conn = _sqlite_connect()
    db = DB(conn, ACTIVE_ENGINE)
    try:
        yield db
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def _init_mysql_schema() -> None:
    if not SCHEMA_PATH.exists():
        raise FileNotFoundError(f"Schema tidak ditemukan: {SCHEMA_PATH}")
    # Ensure database exists first (skip gracefully if cloud MySQL user only has access to pre-created DB)
    try:
        root_conn = _mysql_connect(include_db=False)
        try:
            with root_conn.cursor() as cur:
                cur.execute(
                    f"CREATE DATABASE IF NOT EXISTS `{settings.MYSQL_DATABASE}` "
                    "CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci"
                )
            root_conn.commit()
        finally:
            root_conn.close()
    except Exception:
        pass

    schema_sql = SCHEMA_PATH.read_text(encoding="utf-8")
    # Strip SQL line comments
    cleaned_lines = [
        line for line in schema_sql.splitlines() if not line.strip().startswith("--")
    ]
    cleaned_sql = "\n".join(cleaned_lines)
    statements = [s.strip() for s in cleaned_sql.split(";") if s.strip()]

    conn = _mysql_connect(include_db=True)
    try:
        with conn.cursor() as cur:
            for stmt in statements:
                upper = stmt.upper()
                if upper.startswith("CREATE DATABASE") or upper.startswith("USE "):
                    continue
                cur.execute(stmt)
        conn.commit()
    finally:
        conn.close()


def _init_sqlite_schema() -> None:
    conn = _sqlite_connect()
    try:
        conn.executescript(SQLITE_SCHEMA)
        conn.commit()
    finally:
        conn.close()


DEFAULT_ACHIEVEMENTS = [
    ("first_awakening", "First Awakening", "Selesaikan Daily Check-up pertamamu.", "E-Rank", 50),
    ("quest_clear", "Daily Hunter", "Selesaikan 100% Daily Quest dalam satu hari.", "D-Rank", 100),
    ("streak_3", "Rising Shadow", "Pertahankan streak aktif selama 3 hari berturut-turut.", "D-Rank", 80),
    ("streak_7", "Iron Streak", "Pertahankan streak aktif selama 7 hari berturut-turut.", "C-Rank", 180),
    ("todo_10", "Mission Executor", "Selesaikan 10 misi di To-Do List.", "C-Rank", 120),
    ("scholar_5", "Scholar of Shadows", "Selesaikan 5 sesi belajar fokus / Pomodoro.", "C-Rank", 140),
    ("flashcard_master", "Memory Monarch", "Review minimal 10 flashcard.", "B-Rank", 150),
    ("finance_tracker", "Treasure Keeper", "Catat minimal 10 transaksi keuangan.", "D-Rank", 90),
    ("chronicler", "Grimoire Keeper", "Buat minimal 5 catatan di Shadow Grimoire.", "D-Rank", 90),
    ("level_5", "Awakened Rank D", "Capai Level 5.", "D-Rank", 120),
    ("level_10", "Awakened Rank C", "Capai Level 10.", "C-Rank", 220),
    ("level_20", "Elite Hunter", "Capai Level 20.", "B-Rank", 400),
]

DEFAULT_QUESTS = [
    ("Minum Air Putih 8 Gelas", "Jaga hidrasi tubuh sepanjang hari.", "Kesehatan", "VIT", 8, "gelas", 35, "E", 1),
    ("Olahraga / Jalan Kaki 20 Menit", "Push-up, stretching, atau jalan kaki.", "Fisik", "STR", 20, "menit", 50, "D", 2),
    ("Belajar Fokus 45 Menit", "Gunakan timer Pomodoro di Training Ground.", "Belajar", "INT", 45, "menit", 60, "C", 3),
    ("Catat Uang Keluar Masuk", "Input seluruh pemasukan atau pengeluaran hari ini.", "Keuangan", "FIN", 1, "kali", 35, "E", 4),
    ("Tulis Refleksi / Catatan", "Tulis evaluasi singkat atau rangkuman belajar.", "Refleksi", "WIS", 1, "catatan", 40, "D", 5),
    ("Selesaikan 3 Tugas To-Do", "Eksekusi prioritas utama dari Mission Log.", "Disiplin", "DIS", 3, "tugas", 55, "C", 6),
]

DEFAULT_SETTINGS = {
    "chat_provider": "offline",
    "chat_api_base": "http://localhost:11434/v1",
    "chat_api_key": "",
    "chat_model": "llama3.2",
    "chat_persona": "system",
    "chat_include_context": "1",
}


def seed_initial_data() -> None:
    today = date.today().isoformat()
    with get_db() as db:
        profile = db.fetchone("SELECT id FROM player_profile WHERE id = 1")
        if not profile:
            db.execute(
                """
                INSERT INTO player_profile (id, hunter_name, title, level, current_xp, total_xp, stat_points)
                VALUES (%s, %s, %s, %s, %s, %s, %s)
                """,
                (1, "Hunter", "Awakened Novice", 1, 0, 0, 3),
            )
            db.execute(
                """
                INSERT INTO xp_logs (source_type, amount, stat_type, reason)
                VALUES (%s, %s, %s, %s)
                """,
                ("system", 0, None, "[SYSTEM] Player Awakened! Selamat datang di DailyLevel."),
            )

        for code, name, desc, tier, xp_bonus in DEFAULT_ACHIEVEMENTS:
            db.execute(
                """
                INSERT IGNORE INTO achievements (code, name, description, rank_tier, xp_bonus, unlocked)
                VALUES (%s, %s, %s, %s, %s, 0)
                """,
                (code, name, desc, tier, xp_bonus),
            )

        for key, value in DEFAULT_SETTINGS.items():
            db.execute(
                "INSERT IGNORE INTO app_settings (setting_key, setting_value) VALUES (%s, %s)",
                (key, value),
            )

        q_count = db.fetchone("SELECT COUNT(*) AS cnt FROM quest_templates")
        if q_count and int(q_count["cnt"]) == 0:
            for title, desc, cat, st, tgt, unit, xp, rnk, order in DEFAULT_QUESTS:
                db.execute(
                    """
                    INSERT INTO quest_templates
                    (title, description, category, stat_type, target_value, unit, xp_reward, rank_label, is_active, sort_order)
                    VALUES (%s, %s, %s, %s, %s, %s, %s, %s, 1, %s)
                    """,
                    (title, desc, cat, st, tgt, unit, xp, rnk, order),
                )

        # Starter welcome note
        n_count = db.fetchone("SELECT COUNT(*) AS cnt FROM notes")
        if n_count and int(n_count["cnt"]) == 0:
            db.execute(
                """
                INSERT INTO notes (title, content, category, tags, color_accent, is_pinned)
                VALUES (%s, %s, %s, %s, %s, 1)
                """,
                (
                    "[SYSTEM] Panduan Awal Hunter",
                    "## Selamat Datang di DailyLevel!\n\n"
                    "Ini adalah **Shadow Grimoire** — tempat menyimpan catatan harian, rangkuman belajar, dan ide pentingmu.\n\n"
                    "### Rutinitas Harian yang Disarankan:\n"
                    "- [ ] Isi **Daily Check-up** di Dashboard untuk memantau mood, energi & tidur\n"
                    "- [ ] Selesaikan semua **Daily Quest** untuk bonus peti **+100 XP**\n"
                    "- [ ] Gunakan **Training Ground** (Pomodoro & Flashcard) saat belajar\n"
                    "- [ ] Catat semua uang keluar/masuk di **Treasury**\n"
                    "- [ ] Konsultasi dengan **SYSTEM AI** kapan saja (klik ikon chatbot atau tekan `Ctrl+K`)\n\n"
                    "> Tip: Sambungkan API bebas seperti **Ollama lokal**, **Groq**, **OpenRouter**, atau **Gemini** di tab **Chatbot / Settings**!",
                    "Harian",
                    "panduan,system,daily",
                    "cyan",
                ),
            )

        # Starter flashcards
        f_count = db.fetchone("SELECT COUNT(*) AS cnt FROM flashcards")
        if f_count and int(f_count["cnt"]) == 0:
            starters = [
                ("Belajar Efektif", "Apa itu teknik Pomodoro?", "Teknik manajemen waktu dengan fokus penuh 25 menit diikuti istirahat 5 menit."),
                ("Belajar Efektif", "Apa manfaat Active Recall?", "Melatih otak mengambil informasi dari ingatan secara aktif sehingga daya ingat jauh lebih kuat dibanding membaca ulang."),
                ("Keuangan", "Apa prinsip anggaran 50/30/20?", "50% untuk kebutuhan pokok, 30% untuk keinginan, dan 20% untuk tabungan atau investasi."),
            ]
            for deck, q, a in starters:
                db.execute(
                    """
                    INSERT INTO flashcards (deck, question, answer, ease, interval_days, reviews_count, next_review_date)
                    VALUES (%s, %s, %s, 2, 1, 0, %s)
                    """,
                    (deck, q, a, today),
                )

        # Starter welcome todo
        t_count = db.fetchone("SELECT COUNT(*) AS cnt FROM todos")
        if t_count and int(t_count["cnt"]) == 0:
            db.execute(
                """
                INSERT INTO todos (title, description, priority, category, due_date, xp_reward)
                VALUES (%s, %s, 'high', 'Umum', %s, 30)
                """,
                ("Lakukan Daily Check-up & atur target hari ini", "Ubah nama Hunter, atur budget bulanan, dan mulai quest pertamamu.", today),
            )

        # Starter welcome chat message
        c_count = db.fetchone("SELECT COUNT(*) AS cnt FROM chat_messages")
        if c_count and int(c_count["cnt"]) == 0:
            db.execute(
                """
                INSERT INTO chat_messages (role, content, provider)
                VALUES ('assistant', %s, 'offline')
                """,
                (
                    "[SYSTEM] Sinkronisasi selesai. Aku adalah **SYSTEM AI** asisten harianmu.\n\n"
                    "Saat ini aku berjalan dalam mode **Offline Smart Assistant** — aku bisa langsung membaca status Level, Quest Harian, To-Do, Keuangan, dan Statistik Belajarmu.\n\n"
                    "Ingin menghubungkan LLM seperti **Ollama (lokal)**, **LM Studio**, **Groq**, **OpenRouter**, atau **Gemini**? Buka **Pengaturan AI** di kanan atas halaman Chatbot.",
                ),
            )


def init_database() -> dict[str, Any]:
    global ACTIVE_ENGINE, LAST_DB_ERROR
    if settings.DB_ENGINE == "mysql":
        try:
            _init_mysql_schema()
            ACTIVE_ENGINE = "mysql"
            LAST_DB_ERROR = None
            seed_initial_data()
            return {"engine": "mysql", "status": "connected", "database": settings.MYSQL_DATABASE}
        except Exception as exc:
            LAST_DB_ERROR = str(exc)
            if settings.IS_VERCEL:
                raise RuntimeError(
                    f"Gagal terhubung ke MySQL di Vercel ({exc}). "
                    "Pastikan env MYSQL_HOST, MYSQL_PORT, MYSQL_USER, MYSQL_PASSWORD, MYSQL_DATABASE, dan MYSQL_SSL=true sudah diset."
                ) from exc
            # Fall back to SQLite automatically so app still boots cleanly even if Laragon MySQL isn't started yet
            _init_sqlite_schema()
            ACTIVE_ENGINE = "sqlite"
            seed_initial_data()
            return {
                "engine": "sqlite",
                "status": "fallback",
                "warning": (
                    f"MySQL belum aktif/terhubung ({exc}). Sementara berjalan dengan SQLite lokal. "
                    "Jalankan MySQL di Laragon lalu restart server untuk memakai MySQL."
                ),
            }
    else:
        _init_sqlite_schema()
        ACTIVE_ENGINE = "sqlite"
        LAST_DB_ERROR = None
        seed_initial_data()
        return {"engine": "sqlite", "status": "connected", "database": str(settings.SQLITE_PATH)}
