from __future__ import annotations

from datetime import date, timedelta
from typing import Any

from backend.db import DB

STAT_COLUMN_MAP = {
    "STR": "stat_str",
    "INT": "stat_int",
    "DIS": "stat_dis",
    "FIN": "stat_fin",
    "VIT": "stat_vit",
    "WIS": "stat_wis",
}


def xp_for_next_level(level: int) -> int:
    lvl = max(1, int(level))
    return int(round(150 * (1.22 ** (lvl - 1))))


def get_rank_info(level: int) -> dict[str, str]:
    lvl = int(level)
    if lvl >= 50:
        return {"rank": "SM", "rank_name": "Shadow Monarch", "rank_color": "#a855f7"}
    if lvl >= 35:
        return {"rank": "S", "rank_name": "S-Rank Hunter", "rank_color": "#f59e0b"}
    if lvl >= 25:
        return {"rank": "A", "rank_name": "A-Rank Hunter", "rank_color": "#ef4444"}
    if lvl >= 17:
        return {"rank": "B", "rank_name": "B-Rank Hunter", "rank_color": "#8b5cf6"}
    if lvl >= 10:
        return {"rank": "C", "rank_name": "C-Rank Hunter", "rank_color": "#3b82f6"}
    if lvl >= 5:
        return {"rank": "D", "rank_name": "D-Rank Hunter", "rank_color": "#06b6d4"}
    return {"rank": "E", "rank_name": "E-Rank Hunter", "rank_color": "#64748b"}


def enrich_profile(profile: dict[str, Any]) -> dict[str, Any]:
    level = int(profile.get("level", 1))
    current_xp = int(profile.get("current_xp", 0))
    needed = xp_for_next_level(level)
    rank = get_rank_info(level)
    return {
        **profile,
        "xp_to_next": needed,
        "xp_percent": min(100, round((current_xp / needed) * 100, 1)) if needed > 0 else 0,
        **rank,
        "stats": {
            "STR": int(profile.get("stat_str", 10)),
            "INT": int(profile.get("stat_int", 10)),
            "DIS": int(profile.get("stat_dis", 10)),
            "FIN": int(profile.get("stat_fin", 10)),
            "VIT": int(profile.get("stat_vit", 10)),
            "WIS": int(profile.get("stat_wis", 10)),
        },
        "power_score": (
            int(profile.get("stat_str", 10))
            + int(profile.get("stat_int", 10))
            + int(profile.get("stat_dis", 10))
            + int(profile.get("stat_fin", 10))
            + int(profile.get("stat_vit", 10))
            + int(profile.get("stat_wis", 10))
        ),
    }


def _update_streak(db: DB, profile: dict[str, Any]) -> tuple[int, int]:
    today = date.today()
    today_str = today.isoformat()
    yesterday_str = (today - timedelta(days=1)).isoformat()
    last_active = profile.get("last_active_date")
    streak = int(profile.get("streak_days", 0))
    best = int(profile.get("best_streak", 0))

    if last_active == today_str:
        return streak, best
    if last_active == yesterday_str:
        streak += 1
    else:
        streak = 1
    if streak > best:
        best = streak
    db.execute(
        "UPDATE player_profile SET streak_days = %s, best_streak = %s, last_active_date = %s WHERE id = 1",
        (streak, best, today_str),
    )
    return streak, best


def grant_xp(
    db: DB,
    amount: int,
    source_type: str,
    reason: str,
    stat_type: str | None = None,
    stat_bonus: int = 0,
    touch_streak: bool = True,
) -> dict[str, Any]:
    """Adds (or removes) XP, handles level ups/downs, updates streak & unlocks achievements."""
    profile = db.fetchone("SELECT * FROM player_profile WHERE id = 1")
    if not profile:
        return {"level_up": False, "unlocked": [], "xp_delta": 0}

    old_level = int(profile["level"])
    level = old_level
    current_xp = int(profile["current_xp"]) + int(amount)
    total_xp = max(0, int(profile["total_xp"]) + int(amount))
    stat_points = int(profile["stat_points"])

    if amount >= 0:
        while current_xp >= xp_for_next_level(level):
            current_xp -= xp_for_next_level(level)
            level += 1
            stat_points += 3
    else:
        while current_xp < 0 and level > 1:
            level -= 1
            current_xp += xp_for_next_level(level)
            stat_points = max(0, stat_points - 3)
        if current_xp < 0:
            current_xp = 0

    stat_col = STAT_COLUMN_MAP.get(stat_type or "")
    new_stat_val = None
    if stat_col and stat_bonus != 0:
        new_stat_val = max(1, int(profile[stat_col]) + int(stat_bonus))
        db.execute(
            f"""
            UPDATE player_profile
            SET level = %s, current_xp = %s, total_xp = %s, stat_points = %s, {stat_col} = %s
            WHERE id = 1
            """,
            (level, current_xp, total_xp, stat_points, new_stat_val),
        )
    else:
        db.execute(
            """
            UPDATE player_profile
            SET level = %s, current_xp = %s, total_xp = %s, stat_points = %s
            WHERE id = 1
            """,
            (level, current_xp, total_xp, stat_points),
        )

    db.execute(
        """
        INSERT INTO xp_logs (source_type, amount, stat_type, reason)
        VALUES (%s, %s, %s, %s)
        """,
        (source_type, int(amount), stat_type, reason),
    )

    if touch_streak and amount > 0:
        _update_streak(db, profile)

    unlocked = []
    if amount > 0 and source_type != "achievement":
        unlocked = check_and_unlock_achievements(db)

    updated = db.fetchone("SELECT * FROM player_profile WHERE id = 1")
    level_up = level > old_level
    return {
        "xp_delta": int(amount),
        "level_up": level_up,
        "old_level": old_level,
        "new_level": level,
        "rank": get_rank_info(level),
        "stat_type": stat_type,
        "stat_bonus": stat_bonus if stat_col else 0,
        "unlocked_achievements": unlocked,
        "profile": enrich_profile(updated) if updated else None,
    }


def check_and_unlock_achievements(db: DB) -> list[dict[str, Any]]:
    profile = db.fetchone("SELECT * FROM player_profile WHERE id = 1")
    if not profile:
        return []

    checkup_cnt = int((db.fetchone("SELECT COUNT(*) AS c FROM daily_checkups") or {"c": 0})["c"])
    bonus_cnt = int((db.fetchone("SELECT COUNT(*) AS c FROM quest_bonus_claims") or {"c": 0})["c"])
    todo_done_cnt = int((db.fetchone("SELECT COUNT(*) AS c FROM todos WHERE completed = 1") or {"c": 0})["c"])
    study_cnt = int((db.fetchone("SELECT COUNT(*) AS c FROM study_sessions WHERE mode = 'focus' AND completed = 1") or {"c": 0})["c"])
    fc_reviews = int((db.fetchone("SELECT COALESCE(SUM(reviews_count), 0) AS c FROM flashcards") or {"c": 0})["c"])
    tx_cnt = int((db.fetchone("SELECT COUNT(*) AS c FROM transactions") or {"c": 0})["c"])
    note_cnt = int((db.fetchone("SELECT COUNT(*) AS c FROM notes") or {"c": 0})["c"])
    streak = int(profile.get("streak_days", 0))
    best_streak = int(profile.get("best_streak", 0))
    level = int(profile.get("level", 1))

    conditions = {
        "first_awakening": checkup_cnt >= 1,
        "quest_clear": bonus_cnt >= 1,
        "streak_3": max(streak, best_streak) >= 3,
        "streak_7": max(streak, best_streak) >= 7,
        "todo_10": todo_done_cnt >= 10,
        "scholar_5": study_cnt >= 5,
        "flashcard_master": fc_reviews >= 10,
        "finance_tracker": tx_cnt >= 10,
        "chronicler": note_cnt >= 5,
        "level_5": level >= 5,
        "level_10": level >= 10,
        "level_20": level >= 20,
    }

    rows = db.fetchall("SELECT * FROM achievements WHERE unlocked = 0")
    newly_unlocked: list[dict[str, Any]] = []
    for row in rows:
        code = row["code"]
        if conditions.get(code):
            db.execute(
                "UPDATE achievements SET unlocked = 1, unlocked_at = NOW() WHERE code = %s",
                (code,),
            )
            xp_bonus = int(row.get("xp_bonus", 50))
            db.execute(
                "INSERT INTO xp_logs (source_type, amount, stat_type, reason) VALUES (%s, %s, NULL, %s)",
                ("achievement", xp_bonus, f"[ACHIEVEMENT] {row['name']} (+{xp_bonus} XP)"),
            )
            # Apply achievement XP directly (avoid recursive loop)
            p = db.fetchone("SELECT * FROM player_profile WHERE id = 1")
            if p:
                lvl = int(p["level"])
                cxp = int(p["current_xp"]) + xp_bonus
                txp = int(p["total_xp"]) + xp_bonus
                sp = int(p["stat_points"])
                while cxp >= xp_for_next_level(lvl):
                    cxp -= xp_for_next_level(lvl)
                    lvl += 1
                    sp += 3
                db.execute(
                    "UPDATE player_profile SET level = %s, current_xp = %s, total_xp = %s, stat_points = %s WHERE id = 1",
                    (lvl, cxp, txp, sp),
                )
            newly_unlocked.append({**row, "unlocked": 1})
    return newly_unlocked
