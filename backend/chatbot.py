from __future__ import annotations

import json
import urllib.error
import urllib.request
from datetime import date
from typing import Any

from backend.db import DB
from backend.progression import enrich_profile

PERSONA_PROMPTS = {
    "system": (
        "Kamu adalah SYSTEM AI dari dunia Solo Leveling yang menjadi asisten harian pribadi pengguna di aplikasi DailyLevel. "
        "Gunakan Bahasa Indonesia yang keren, ringkas, tegas namun mendukung, sesekali gunakan awalan '[SYSTEM]'. "
        "Bantu pengguna mengelola To-Do, Daily Quest, keuangan (Rupiah), catatan, dan belajar."
    ),
    "mentor": (
        "Kamu adalah Mentor Belajar pribadi yang sabar, terstruktur, dan jelas. "
        "Gunakan Bahasa Indonesia. Jelaskan konsep rumit dengan analogi sederhana, beri latihan soal singkat bila diminta."
    ),
    "casual": (
        "Kamu adalah asisten harian santai dan ramah dalam Bahasa Indonesia. "
        "Bantu pengguna mengatur rutinitas, belajar, dan keuangan tanpa terlalu kaku."
    ),
}


def format_rp(amount: int | float) -> str:
    val = int(round(amount))
    sign = "-" if val < 0 else ""
    s = f"{abs(val):,}".replace(",", ".")
    return f"{sign}Rp {s}"


def get_ai_settings(db: DB) -> dict[str, str]:
    rows = db.fetchall("SELECT setting_key, setting_value FROM app_settings")
    result = {
        "chat_provider": "offline",
        "chat_api_base": "http://localhost:11434/v1",
        "chat_api_key": "",
        "chat_model": "llama3.2",
        "chat_persona": "system",
        "chat_include_context": "1",
    }
    for r in rows:
        result[r["setting_key"]] = r["setting_value"]
    return result


def build_daily_context(db: DB) -> dict[str, Any]:
    today = date.today().isoformat()
    month_prefix = today[:7]

    raw_profile = db.fetchone("SELECT * FROM player_profile WHERE id = 1") or {}
    profile = enrich_profile(raw_profile) if raw_profile else {}

    pending_todos = db.fetchall(
        "SELECT title, priority, due_date FROM todos WHERE completed = 0 ORDER BY CASE priority WHEN 'critical' THEN 1 WHEN 'high' THEN 2 WHEN 'medium' THEN 3 ELSE 4 END LIMIT 8"
    )
    done_todo_cnt = int((db.fetchone("SELECT COUNT(*) AS c FROM todos WHERE completed = 1") or {"c": 0})["c"])

    quests = db.fetchall(
        """
        SELECT t.title, COALESCE(l.progress, 0) AS progress, t.target_value, t.unit, COALESCE(l.completed, 0) AS completed
        FROM quest_templates t
        LEFT JOIN daily_quest_logs l ON l.template_id = t.id AND l.quest_date = %s
        WHERE t.is_active = 1
        ORDER BY t.sort_order ASC, t.id ASC
        """,
        (today,),
    )
    quests_done = sum(1 for q in quests if int(q["completed"]) == 1)

    income_all = int((db.fetchone("SELECT COALESCE(SUM(amount), 0) AS s FROM transactions WHERE tx_type = 'income'") or {"s": 0})["s"])
    expense_all = int((db.fetchone("SELECT COALESCE(SUM(amount), 0) AS s FROM transactions WHERE tx_type = 'expense'") or {"s": 0})["s"])
    month_income = int((db.fetchone("SELECT COALESCE(SUM(amount), 0) AS s FROM transactions WHERE tx_type = 'income' AND tx_date LIKE %s", (f"{month_prefix}%",)) or {"s": 0})["s"])
    month_expense = int((db.fetchone("SELECT COALESCE(SUM(amount), 0) AS s FROM transactions WHERE tx_type = 'expense' AND tx_date LIKE %s", (f"{month_prefix}%",)) or {"s": 0})["s"])

    top_cats = db.fetchall(
        """
        SELECT category, SUM(amount) AS total
        FROM transactions
        WHERE tx_type = 'expense' AND tx_date LIKE %s
        GROUP BY category
        ORDER BY total DESC
        LIMIT 3
        """,
        (f"{month_prefix}%",),
    )

    study_today = int((db.fetchone("SELECT COALESCE(SUM(duration_min), 0) AS s FROM study_sessions WHERE mode = 'focus' AND session_date = %s", (today,)) or {"s": 0})["s"])
    due_cards = int((db.fetchone("SELECT COUNT(*) AS c FROM flashcards WHERE next_review_date <= %s", (today,)) or {"c": 0})["c"])
    checkup = db.fetchone("SELECT * FROM daily_checkups WHERE checkup_date = %s", (today,))
    recent_notes = db.fetchall("SELECT title, category FROM notes ORDER BY updated_at DESC LIMIT 5")

    return {
        "today": today,
        "profile": profile,
        "pending_todos": pending_todos,
        "done_todo_cnt": done_todo_cnt,
        "quests": quests,
        "quests_done": quests_done,
        "quests_total": len(quests),
        "balance": income_all - expense_all,
        "month_income": month_income,
        "month_expense": month_expense,
        "top_cats": top_cats,
        "study_today": study_today,
        "due_cards": due_cards,
        "checkup": checkup,
        "recent_notes": recent_notes,
    }


def _context_as_text(ctx: dict[str, Any]) -> str:
    p = ctx["profile"]
    todo_list = ", ".join(f"{t['title']} ({t['priority']})" for t in ctx["pending_todos"]) or "tidak ada"
    unfinished_q = ", ".join(
        f"{q['title']} ({q['progress']}/{q['target_value']} {q['unit']})"
        for q in ctx["quests"]
        if int(q["completed"]) == 0
    ) or "semua selesai!"
    return (
        f"[KONTEKS PENGGUNA HARI INI: {ctx['today']}]\n"
        f"- Hunter: {p.get('hunter_name', 'Hunter')} | Lv.{p.get('level', 1)} ({p.get('rank_name', 'E-Rank')}) | XP {p.get('current_xp', 0)}/{p.get('xp_to_next', 150)} | Streak {p.get('streak_days', 0)} hari\n"
        f"- Stats: STR {p.get('stat_str', 10)}, INT {p.get('stat_int', 10)}, DIS {p.get('stat_dis', 10)}, FIN {p.get('stat_fin', 10)}, VIT {p.get('stat_vit', 10)}, WIS {p.get('stat_wis', 10)}\n"
        f"- Daily Quest: {ctx['quests_done']}/{ctx['quests_total']} selesai. Belum selesai: {unfinished_q}\n"
        f"- To-Do belum selesai: {todo_list}\n"
        f"- Keuangan: Saldo total {format_rp(ctx['balance'])}, Pemasukan bulan ini {format_rp(ctx['month_income'])}, Pengeluaran bulan ini {format_rp(ctx['month_expense'])}, Budget {format_rp(p.get('monthly_budget', 0))}\n"
        f"- Belajar hari ini: {ctx['study_today']} menit (target {p.get('daily_study_target_min', 60)} menit) | Flashcard jatuh tempo: {ctx['due_cards']}\n"
        f"- Daily Check-up hari ini: {'Sudah diisi (Mood ' + str(ctx['checkup']['mood']) + '/5, Energi ' + str(ctx['checkup']['energy']) + '/5, Tidur ' + str(ctx['checkup']['sleep_hours']) + ' jam)' if ctx['checkup'] else 'Belum diisi'}"
    )


def generate_offline_reply(db: DB, message: str) -> str:
    msg = message.lower().strip()
    ctx = build_daily_context(db)
    p = ctx["profile"]

    if any(k in msg for k in ["ringkas", "summary", "status", "hari ini", "rekap", "evaluasi", "laporan"]):
        checkup_line = (
            f"Mood **{ctx['checkup']['mood']}/5**, Energi **{ctx['checkup']['energy']}/5**, Tidur **{ctx['checkup']['sleep_hours']} jam**"
            if ctx["checkup"]
            else "Belum diisi — jangan lupa isi agar dapat **+40 XP** & naikkan `VIT`!"
        )
        return (
            f"[SYSTEM] **Laporan Status Harian — {ctx['today']}**\n\n"
            f"- **Hunter:** {p.get('hunter_name')} — **Lv.{p.get('level')}** ({p.get('rank_name')})\n"
            f"- **XP:** {p.get('current_xp')} / {p.get('xp_to_next')} | **Streak:** {p.get('streak_days')} hari\n"
            f"- **Daily Check-up:** {checkup_line}\n"
            f"- **Daily Quest:** {ctx['quests_done']} / {ctx['quests_total']} selesai\n"
            f"- **To-Do Tersisa:** {len(ctx['pending_todos'])} tugas aktif\n"
            f"- **Keuangan Bulan Ini:** Masuk {format_rp(ctx['month_income'])} | Keluar {format_rp(ctx['month_expense'])} | Saldo {format_rp(ctx['balance'])}\n"
            f"- **Belajar Hari Ini:** {ctx['study_today']} / {p.get('daily_study_target_min', 60)} menit | Flashcard review: {ctx['due_cards']} kartu\n\n"
            + ("**Rekomendasi:** Selesaikan sisa Daily Quest untuk membuka bonus **+100 XP**!" if ctx["quests_done"] < ctx["quests_total"] else "**Luar biasa!** Semua Daily Quest hari ini sudah bersih.")
        )

    if any(k in msg for k in ["uang", "keuangan", "saldo", "budget", "pengeluaran", "pemasukan", "hemat"]):
        budget = int(p.get("monthly_budget", 0) or 0)
        pct = round((ctx["month_expense"] / budget) * 100, 1) if budget > 0 else 0
        top_txt = (
            "\n".join(f"  - {c['category']}: **{format_rp(c['total'])}**" for c in ctx["top_cats"])
            if ctx["top_cats"]
            else "  - Belum ada pengeluaran bulan ini."
        )
        warn = (
            "\n\n**[PERINGATAN SYSTEM]** Pengeluaran sudah melewati **80%** batas budget! Kurangi pengeluaran non-esensial."
            if pct >= 80
            else "\n\n**Status Budget:** Masih aman. Pertahankan rasio tabungan minimal 20%!"
        )
        return (
            f"[SYSTEM] **Analisis Treasury Bulan Ini**\n\n"
            f"- **Saldo Total:** {format_rp(ctx['balance'])}\n"
            f"- **Pemasukan:** {format_rp(ctx['month_income'])}\n"
            f"- **Pengeluaran:** {format_rp(ctx['month_expense'])} ({pct}% dari budget {format_rp(budget)})\n"
            f"- **Top Kategori Pengeluaran:**\n{top_txt}"
            f"{warn}"
        )

    if any(k in msg for k in ["quest", "misi", "harian"]):
        lines = []
        for q in ctx["quests"]:
            mark = "✅" if int(q["completed"]) == 1 else "⬜"
            lines.append(f"- {mark} **{q['title']}** ({q['progress']}/{q['target_value']} {q['unit']})")
        return (
            f"[SYSTEM] **Status Daily Quest ({ctx['quests_done']}/{ctx['quests_total']})**\n\n"
            + ("\n".join(lines) if lines else "- Belum ada template quest.")
            + "\n\n> Selesaikan semuanya sebelum hari berganti untuk klaim peti bonus **+100 XP**!"
        )

    if any(k in msg for k in ["todo", "to-do", "tugas", "prioritas"]):
        if not ctx["pending_todos"]:
            return "[SYSTEM] **Mission Log Bersih!** Tidak ada tugas To-Do aktif saat ini. Saatnya istirahat atau tambah target baru!"
        lines = [
            f"- **[{t['priority'].upper()}]** {t['title']}" + (f" *(deadline: {t['due_date']})*" if t["due_date"] else "")
            for t in ctx["pending_todos"]
        ]
        return (
            f"[SYSTEM] **Prioritas Mission Log Kamu:**\n\n"
            + "\n".join(lines)
            + "\n\nMulai dari 1 tugas berprioritas tertinggi selama 25 menit fokus tanpa distraksi."
        )

    if any(k in msg for k in ["belajar", "study", "pomodoro", "flashcard", "quiz", "kuis", "fokus", "tips belajar"]):
        if "kuis" in msg or "quiz" in msg:
            card = db.fetchone("SELECT deck, question, answer FROM flashcards ORDER BY reviews_count ASC, id DESC LIMIT 1")
            if card:
                return (
                    f"[SYSTEM] **Mini Quiz — Deck: {card['deck']}**\n\n"
                    f"**Pertanyaan:** {card['question']}\n\n"
                    f"*(Coba jawab di kepalamu dulu, lalu buka jawabannya di tab **Belajar → Flashcards** atau ketik apa saja untuk lanjut!)*\n"
                    f"||Jawaban: {card['answer']}||"
                )
        remain = max(0, int(p.get("daily_study_target_min", 60)) - ctx["study_today"])
        return (
            f"[SYSTEM] **Laporan Training Ground**\n\n"
            f"- Waktu belajar hari ini: **{ctx['study_today']} menit** (sisa target: **{remain} menit**)\n"
            f"- Flashcard jatuh tempo: **{ctx['due_cards']} kartu**\n\n"
            "**Strategi Belajar Efektif (Arise Method):**\n"
            "1. **Pomodoro 25/5** — fokus total 1 topik, jauhkan HP.\n"
            "2. **Active Recall** — tutup catatan, jelaskan ulang dengan bahasamu sendiri.\n"
            "3. **Spaced Repetition** — review flashcard yang jatuh tempo setiap hari.\n"
            "4. Catat poin penting ke **Shadow Grimoire** untuk bonus `WIS` XP!"
        )

    if any(k in msg for k in ["catatan", "note", "grimoire"]):
        if not ctx["recent_notes"]:
            return "[SYSTEM] Shadow Grimoire masih kosong. Buat catatan pertamamu untuk menaikkan stat `WIS`!"
        lines = [f"- **{n['title']}** *({n['category']})*" for n in ctx["recent_notes"]]
        return "[SYSTEM] **Catatan Terakhir di Shadow Grimoire:**\n\n" + "\n".join(lines)

    if any(k in msg for k in ["motivasi", "semangat", "capek", "malas", "mager"]):
        return (
            f"[SYSTEM] Dengarkan, **{p.get('hunter_name')}**.\n\n"
            "Bahkan **Shadow Monarch** memulai semuanya dari **E-Rank**. Kamu tidak perlu sempurna hari ini — "
            "cukup selesaikan **1 quest kecil** atau **10 menit belajar**. Konsistensi mengalahkan bakat.\n\n"
            f"Streak saat ini: **{p.get('streak_days')} hari**. Jangan biarkan api itu padam. **ARISE!**"
        )

    if any(k in msg for k in ["halo", "hai", "hi", "hello", "pagi", "siang", "sore", "malam"]):
        return (
            f"[SYSTEM] Halo, **{p.get('hunter_name')}** (Lv.{p.get('level')} {p.get('rank_name')})!\n\n"
            "Coba tanyakan hal seperti:\n"
            "- `ringkas hari ini` — laporan status lengkap\n"
            "- `cek keuangan` — analisis saldo & budget\n"
            "- `quest harian` — progres daily quest\n"
            "- `prioritas tugas` — daftar To-Do mendesak\n"
            "- `tips belajar` atau `kuis` — bantuan Training Ground\n"
            "- `motivasi` — dorongan saat mager\n\n"
            "> Atau hubungkan API bebas (Ollama, Groq, OpenRouter, Gemini) di **Pengaturan AI** untuk percakapan bebas tanpa batas!"
        )

    return (
        f"[SYSTEM] Perintah diterima: *\"{message[:80]}\"*\n\n"
        "Saat ini aku berjalan dalam mode **Offline Smart Assistant** (gratis tanpa API key). "
        "Untuk jawaban bebas layaknya ChatGPT/LLM penuh, klik tombol **Pengaturan AI** di halaman ini dan pilih **Ollama (lokal)**, **LM Studio**, **Groq**, **OpenRouter**, atau **Gemini**.\n\n"
        "Sementara itu, kamu bisa ketik: `ringkas hari ini`, `cek keuangan`, `quest harian`, `prioritas tugas`, `tips belajar`, `kuis`, atau `motivasi`!"
    )


def call_openai_compatible_api(
    api_base: str,
    api_key: str,
    model: str,
    messages: list[dict[str, str]],
    timeout: int = 45,
) -> str:
    base = api_base.rstrip("/")
    if not base.endswith("/chat/completions"):
        endpoint = f"{base}/chat/completions"
    else:
        endpoint = base

    payload = {
        "model": model or "llama3.2",
        "messages": messages,
        "temperature": 0.7,
    }
    headers = {"Content-Type": "application/json"}
    if api_key:
        headers["Authorization"] = f"Bearer {api_key}"

    req = urllib.request.Request(
        endpoint,
        data=json.dumps(payload).encode("utf-8"),
        headers=headers,
        method="POST",
    )
    try:
        with urllib.request.urlopen(req, timeout=timeout) as resp:
            raw = resp.read().decode("utf-8")
            data = json.loads(raw)
            choices = data.get("choices") or []
            if not choices:
                raise RuntimeError("Respons API tidak memiliki field 'choices'.")
            content = choices[0].get("message", {}).get("content", "")
            return content.strip() or "(Respons kosong dari model)"
    except urllib.error.HTTPError as exc:
        body = exc.read().decode("utf-8", errors="ignore")[:300]
        raise RuntimeError(f"HTTP {exc.code}: {body}") from exc
    except urllib.error.URLError as exc:
        raise RuntimeError(f"Tidak dapat menghubungi server API ({endpoint}): {exc.reason}") from exc


def ask_chatbot(db: DB, user_message: str) -> dict[str, Any]:
    cfg = get_ai_settings(db)
    provider = cfg.get("chat_provider", "offline")

    if provider == "offline":
        reply = generate_offline_reply(db, user_message)
        return {"reply": reply, "provider": "offline", "model": "DailyLevel Built-in"}

    persona = PERSONA_PROMPTS.get(cfg.get("chat_persona", "system"), PERSONA_PROMPTS["system"])
    system_content = persona
    if cfg.get("chat_include_context", "1") == "1":
        ctx = build_daily_context(db)
        system_content += "\n\n" + _context_as_text(ctx)

    history_rows = db.fetchall(
        "SELECT role, content FROM chat_messages WHERE role IN ('user','assistant') ORDER BY id DESC LIMIT 10"
    )
    history_rows.reverse()

    messages: list[dict[str, str]] = [{"role": "system", "content": system_content}]
    for h in history_rows:
        messages.append({"role": h["role"], "content": h["content"]})
    messages.append({"role": "user", "content": user_message})

    try:
        reply = call_openai_compatible_api(
            api_base=cfg.get("chat_api_base", "http://localhost:11434/v1"),
            api_key=cfg.get("chat_api_key", ""),
            model=cfg.get("chat_model", "llama3.2"),
            messages=messages,
        )
        return {"reply": reply, "provider": provider, "model": cfg.get("chat_model", "")}
    except Exception as exc:
        fallback = generate_offline_reply(db, user_message)
        reply = (
            f"**[SYSTEM NOTICE]** Gagal terhubung ke API `{provider}` ({exc}).\n\n"
            f"Menampilkan jawaban mode Offline sementara:\n\n{fallback}"
        )
        return {"reply": reply, "provider": "offline-fallback", "error": str(exc)}
