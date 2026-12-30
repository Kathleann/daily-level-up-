import type {
  AISettings,
  Achievement,
  AuthStatus,
  ChatMessage,
  DashboardData,
  FinanceData,
  NoteItem,
  PlayerProfile,
  QuestItem,
  StatKey,
  StudyData,
  TodoItem,
  XPLog,
} from './types.js';
import {
  esc,
  formatRp,
  formatShortDate,
  renderCashflowTrend,
  renderCategoryBars,
  renderMarkdown,
  renderRadarSVG,
  renderWeeklyXPChart,
} from './ui.js';

const STAT_DESC: Record<StatKey, string> = {
  STR: 'Fisik & Olahraga',
  INT: 'Belajar & Fokus',
  DIS: 'Disiplin & To-Do',
  FIN: 'Keuangan & Hemat',
  VIT: 'Kesehatan & Tidur',
  WIS: 'Catatan & Refleksi',
};

function cornerMarks(): string {
  return '<div class="corner tl"></div><div class="corner tr"></div><div class="corner bl"></div><div class="corner br"></div>';
}

export function renderDashboardView(d: DashboardData): string {
  const p = d.profile;
  const budgetPct = d.finance.monthly_budget > 0 ? Math.min(100, Math.round((d.finance.month_expense / d.finance.monthly_budget) * 100)) : 0;
  const allQuestsDone = d.quests_total > 0 && d.quests_done >= d.quests_total;
  const studyPct = d.study.target_min > 0 ? Math.min(100, Math.round((d.study.today_min / d.study.target_min) * 100)) : 0;
  const statKeys: StatKey[] = ['STR', 'INT', 'DIS', 'FIN', 'VIT', 'WIS'];

  return `
    ${
      allQuestsDone
        ? `<div class="alert-box success" style="margin-bottom:16px">
            <div>
              <div class="sys-tag" style="color:var(--emerald)">[SYSTEM // DAILY CLEAR]</div>
              <div><strong>Selamat!</strong> Semua Daily Quest hari ini (${d.quests_done}/${d.quests_total}) selesai. ${d.quest_bonus_claimed ? 'Bonus peti +100 XP sudah diklaim!' : ''}</div>
            </div>
            <button class="ghost-btn compact" data-goto="quests">Lihat Quest</button>
          </div>`
        : `<div class="alert-box" style="margin-bottom:16px">
            <div>
              <div class="sys-tag" style="color:var(--rose)">[ALARM // DAILY QUEST BELUM SELESAI]</div>
              <div>Tersisa <strong>${Math.max(0, d.quests_total - d.quests_done)}</strong> Daily Quest hari ini. Selesaikan semuanya untuk bonus peti <strong>+100 XP</strong>!</div>
            </div>
            <button class="primary-btn compact" data-goto="quests">Kerjakan Sekarang</button>
          </div>`
    }

    <div class="grid-kpi">
      <div class="kpi-card">
        <div class="kpi-label">Hunter Level</div>
        <div class="kpi-value">LV.${p.level} <span class="badge" style="color:${esc(p.rank_color)};border-color:${esc(p.rank_color)}">${esc(p.rank)}</span></div>
        <div class="kpi-sub">${p.current_xp} / ${p.xp_to_next} XP (${p.xp_percent}%)</div>
      </div>
      <div class="kpi-card emerald">
        <div class="kpi-label">Daily Quest</div>
        <div class="kpi-value">${d.quests_done} / ${d.quests_total}</div>
        <div class="kpi-sub">${allQuestsDone ? 'FULL CLEAR ✓' : 'Selesaikan sebelum tengah malam'}</div>
      </div>
      <div class="kpi-card amber">
        <div class="kpi-label">Saldo Treasury</div>
        <div class="kpi-value" style="font-size:19px">${esc(formatRp(d.finance.balance))}</div>
        <div class="kpi-sub">Keluar hari ini: ${esc(formatRp(d.finance.today_expense))}</div>
      </div>
      <div class="kpi-card violet">
        <div class="kpi-label">Belajar Hari Ini</div>
        <div class="kpi-value">${d.study.today_min}m</div>
        <div class="kpi-sub">Target ${d.study.target_min}m (${studyPct}%) • ${d.study.due_cards} card due</div>
      </div>
      <div class="kpi-card rose">
        <div class="kpi-label">Streak & Mission</div>
        <div class="kpi-value">🔥 ${p.streak_days}d</div>
        <div class="kpi-sub">To-Do selesai: ${d.todos.done}/${d.todos.total} • ${d.notes_count} catatan</div>
      </div>
    </div>

    <div class="grid-asymmetric">
      <section class="sys-window">
        ${cornerMarks()}
        <div class="panel-head">
          <div>
            <div class="sys-tag">[STATUS // STATS WINDOW]</div>
            <h2 class="panel-title">${esc(p.hunter_name)} — ${esc(p.title)}</h2>
          </div>
          ${
            p.stat_points > 0
              ? `<span class="badge xp">+${p.stat_points} SP Tersedia</span>`
              : `<span class="badge">Power ${p.power_score}</span>`
          }
        </div>
        <div class="grid-2" style="margin-bottom:0;align-items:center">
          <div class="radar-wrap">${renderRadarSVG(p.stats)}</div>
          <div class="stack" style="gap:10px">
            ${statKeys
              .map((k) => {
                const val = p.stats[k];
                const pct = Math.min(100, Math.round((val / Math.max(30, ...Object.values(p.stats))) * 100));
                return `
                  <div>
                    <div class="stat-row">
                      <span class="stat-code">${k}</span>
                      <div class="stat-track"><div class="stat-fill" style="width:${pct}%"></div></div>
                      <span class="stat-val">${val}</span>
                      ${
                        p.stat_points > 0
                          ? `<button class="icon-btn" style="width:26px;height:26px;font-size:13px" data-alloc-stat="${k}" title="Tambah +1 SP ke ${k}">+</button>`
                          : `<span style="width:26px"></span>`
                      }
                    </div>
                    <div style="font-size:10.5px;color:var(--text-muted);margin-left:54px">${STAT_DESC[k]}</div>
                  </div>
                `;
              })
              .join('')}
          </div>
        </div>
      </section>

      <section class="sys-window">
        ${cornerMarks()}
        <div class="panel-head">
          <div>
            <div class="sys-tag">[DAILY CHECK-UP]</div>
            <h2 class="panel-title">${d.checkup_today ? 'Kondisi Hari Ini ✓' : 'Isi Check-up (+40 XP)'}</h2>
          </div>
          <button class="primary-btn compact" id="btn-dash-checkup">${d.checkup_today ? 'Edit' : 'Isi Sekarang'}</button>
        </div>
        ${
          d.checkup_today
            ? `<div class="stack" style="gap:10px">
                <div class="grid-3" style="margin-bottom:0;gap:10px">
                  <div class="kpi-card" style="padding:10px"><div class="kpi-label">Mood</div><div style="font-size:20px;font-weight:700">${'😫😕😐🙂😄'[Math.max(0, Math.min(4, d.checkup_today.mood - 1))]} ${d.checkup_today.mood}/5</div></div>
                  <div class="kpi-card" style="padding:10px"><div class="kpi-label">Energi</div><div style="font-size:20px;font-weight:700">⚡ ${d.checkup_today.energy}/5</div></div>
                  <div class="kpi-card" style="padding:10px"><div class="kpi-label">Tidur</div><div style="font-size:20px;font-weight:700">🌙 ${d.checkup_today.sleep_hours}j</div></div>
                </div>
                <div class="grid-2" style="margin-bottom:0;gap:10px">
                  <div class="kpi-card" style="padding:10px"><div class="kpi-label">Air Minum</div><div style="font-size:18px;font-weight:700">💧 ${d.checkup_today.water_glasses} gelas</div></div>
                  <div class="kpi-card" style="padding:10px"><div class="kpi-label">Fokus</div><div style="font-size:18px;font-weight:700">🎯 ${d.checkup_today.focus_score}/5</div></div>
                </div>
                ${d.checkup_today.gratitude ? `<div style="font-size:12.5px;padding:10px;border-radius:6px;background:rgba(0,212,255,0.06);border:1px solid var(--border-dim)"><strong>Syukur:</strong> ${esc(d.checkup_today.gratitude)}</div>` : ''}
                ${d.checkup_today.reflection ? `<div style="font-size:12.5px;padding:10px;border-radius:6px;background:rgba(157,92,255,0.06);border:1px solid rgba(157,92,255,0.28)"><strong>Refleksi:</strong> ${esc(d.checkup_today.reflection)}</div>` : ''}
              </div>`
            : `<div class="empty-state">
                <p>Pantau mood, energi, tidur, air minum, dan fokusmu hari ini.</p>
                <p class="muted" style="margin-bottom:14px">Hadiah: <strong>+40 XP</strong> & <strong>+1 VIT</strong></p>
                <button class="primary-btn" id="btn-empty-checkup">Mulai Daily Check-up</button>
              </div>`
        }
        <div style="margin-top:14px">
          <div class="row-between" style="font-size:12px;margin-bottom:5px">
            <span class="muted">Budget Bulan Ini</span>
            <span class="mono" style="color:${budgetPct >= 80 ? 'var(--rose)' : 'var(--amber)'}">${esc(formatRp(d.finance.month_expense))} / ${esc(formatRp(d.finance.monthly_budget))} (${budgetPct}%)</span>
          </div>
          <div class="stat-track"><div class="stat-fill" style="width:${budgetPct}%;background:${budgetPct >= 80 ? 'linear-gradient(90deg,#f5b041,#ff4d6d)' : 'linear-gradient(90deg,#10e09b,#00d4ff)'}"></div></div>
        </div>
      </section>
    </div>

    <div class="grid-2">
      <section class="sys-window">
        ${cornerMarks()}
        <div class="panel-head">
          <div>
            <div class="sys-tag">[DAILY QUESTS]</div>
            <h2 class="panel-title">Quest Harian Cepat</h2>
          </div>
          <button class="ghost-btn compact" data-goto="quests">Kelola →</button>
        </div>
        <div class="stack" style="gap:9px">
          ${d.quests.slice(0, 5).map((q) => renderQuestRow(q, true)).join('') || '<div class="empty-state">Belum ada quest aktif.</div>'}
        </div>
      </section>

      <section class="sys-window">
        ${cornerMarks()}
        <div class="panel-head">
          <div>
            <div class="sys-tag">[MISSION LOG]</div>
            <h2 class="panel-title">Tugas Prioritas</h2>
          </div>
          <button class="ghost-btn compact" data-goto="todos">Semua Tugas →</button>
        </div>
        <div class="stack" style="gap:9px">
          ${d.todos.urgent.length ? d.todos.urgent.map((t) => renderTodoRow(t, true)).join('') : '<div class="empty-state">Semua misi beres! Tambah tugas baru di Mission Log.</div>'}
        </div>
      </section>
    </div>

    <div class="grid-2">
      <section class="sys-window">
        ${cornerMarks()}
        <div class="panel-head">
          <div>
            <div class="sys-tag">[ACTIVITY // 7 DAYS]</div>
            <h2 class="panel-title">Perolehan XP Mingguan</h2>
          </div>
        </div>
        ${renderWeeklyXPChart(d.weekly_xp)}
      </section>

      <section class="sys-window">
        ${cornerMarks()}
        <div class="panel-head">
          <div>
            <div class="sys-tag">[CONSISTENCY // 35 DAYS]</div>
            <h2 class="panel-title">Heatmap Kebiasaan Hunter</h2>
          </div>
          <span class="badge">Best ${p.best_streak}d</span>
        </div>
        <div class="heatmap-grid">
          ${d.heatmap
            .map(
              (c) => `<div class="heat-cell lvl-${c.level}" title="${esc(c.date)} • Quest: ${c.quests_done} • Belajar: ${c.study_min}m • Check-up: ${c.checkup ? 'Ya' : 'Belum'}"></div>`
            )
            .join('')}
        </div>
        <div class="row-between" style="margin-top:10px;font-size:11px;color:var(--text-muted)">
          <span>35 hari lalu</span>
          <div class="row" style="gap:4px">
            <span>Sepi</span>
            <span class="heat-cell" style="width:12px;height:12px;display:inline-block"></span>
            <span class="heat-cell lvl-1" style="width:12px;height:12px;display:inline-block"></span>
            <span class="heat-cell lvl-2" style="width:12px;height:12px;display:inline-block"></span>
            <span class="heat-cell lvl-3" style="width:12px;height:12px;display:inline-block"></span>
            <span class="heat-cell lvl-4" style="width:12px;height:12px;display:inline-block"></span>
            <span>Penuh</span>
          </div>
        </div>
      </section>
    </div>
  `;
}

export function renderQuestRow(q: QuestItem, compact = false): string {
  const pct = q.target_value > 0 ? Math.min(100, Math.round((q.progress / q.target_value) * 100)) : 0;
  const done = Number(q.completed) === 1;
  return `
    <div class="quest-item ${done ? 'completed' : ''}">
      <div class="quest-rank">${esc(q.rank_label)}</div>
      <div class="quest-body">
        <div class="row" style="gap:6px">
          <span class="quest-title">${esc(q.title)}</span>
          <span class="badge stat-${esc(q.stat_type)}">${esc(q.stat_type)}</span>
          <span class="badge xp">+${q.xp_reward} XP</span>
        </div>
        ${!compact && q.description ? `<div class="quest-desc">${esc(q.description)}</div>` : ''}
        <div class="quest-progress-bar">
          <div class="quest-progress-fill" style="width:${pct}%"></div>
        </div>
      </div>
      <div class="quest-controls">
        ${
          q.target_value > 1
            ? `<button class="icon-btn" style="width:28px;height:28px" data-quest-delta="${q.id}:-1" title="Kurangi">−</button>
               <span class="progress-counter">${q.progress}/${q.target_value}</span>
               <button class="icon-btn" style="width:28px;height:28px" data-quest-delta="${q.id}:1" title="Tambah">+</button>`
            : ''
        }
        <button class="${done ? 'ghost-btn' : 'primary-btn'} compact" data-quest-toggle="${q.id}:${done ? 0 : 1}">
          ${done ? 'Batal' : 'Selesai'}
        </button>
        ${
          !compact
            ? `<button class="icon-btn" data-quest-edit="${q.id}" title="Edit">✎</button>
               <button class="icon-btn danger" data-quest-del="${q.id}" title="Hapus">✕</button>`
            : ''
        }
      </div>
    </div>
  `;
}

export function renderQuestsView(data: { quest_date: string; quests: QuestItem[]; done: number; total: number; bonus_claimed: boolean }): string {
  const pct = data.total > 0 ? Math.round((data.done / data.total) * 100) : 0;
  return `
    <section class="sys-window" style="margin-bottom:18px">
      ${cornerMarks()}
      <div class="row-between">
        <div>
          <div class="sys-tag">[DAILY QUEST // ${esc(data.quest_date)}]</div>
          <h2 class="panel-title">Progres Hari Ini: ${data.done} / ${data.total} (${pct}%)</h2>
          <div class="muted" style="font-size:12.5px;margin-top:2px">
            Otomatis reset setiap pergantian hari. ${data.bonus_claimed ? '🎁 Peti bonus Full Clear (+100 XP) sudah diklaim!' : 'Selesaikan 100% quest untuk bonus peti +100 XP & +1 DIS!'}
          </div>
        </div>
        <button class="primary-btn" id="btn-new-quest">+ Quest Baru</button>
      </div>
      <div class="quest-progress-bar" style="height:10px;margin-top:14px">
        <div class="quest-progress-fill" style="width:${pct}%"></div>
      </div>
    </section>

    <section class="sys-window">
      ${cornerMarks()}
      <div class="panel-head">
        <div>
          <div class="sys-tag">[ACTIVE QUEST LIST]</div>
          <h2 class="panel-title">Daftar Daily Quest</h2>
        </div>
      </div>
      <div class="stack">
        ${data.quests.length ? data.quests.map((q) => renderQuestRow(q, false)).join('') : '<div class="empty-state">Belum ada template Daily Quest. Klik "+ Quest Baru".</div>'}
      </div>
    </section>
  `;
}

export function renderTodoRow(t: TodoItem, compact = false): string {
  const done = Number(t.completed) === 1;
  return `
    <div class="todo-item ${done ? 'done' : ''}">
      <button class="check-box ${done ? 'checked' : ''}" data-todo-toggle="${t.id}:${done ? 0 : 1}" title="Tandai Selesai">
        ${done ? '✓' : ''}
      </button>
      <div class="todo-main">
        <div class="row" style="gap:6px">
          <span class="todo-title">${esc(t.title)}</span>
          <span class="badge prio-${esc(t.priority)}">${esc(t.priority.toUpperCase())}</span>
          <span class="badge xp">+${t.xp_reward} XP</span>
        </div>
        ${!compact && t.description ? `<div class="todo-desc">${esc(t.description)}</div>` : ''}
        <div class="row" style="gap:8px;margin-top:5px;font-size:11.5px;color:var(--text-muted)">
          <span>📁 ${esc(t.category)}</span>
          ${t.due_date ? `<span>📅 ${esc(formatShortDate(t.due_date))}</span>` : ''}
        </div>
      </div>
      ${
        !compact
          ? `<div class="row" style="gap:5px">
              <button class="icon-btn" data-todo-edit="${t.id}" title="Edit">✎</button>
              <button class="icon-btn danger" data-todo-del="${t.id}" title="Hapus">✕</button>
            </div>`
          : ''
      }
    </div>
  `;
}

export function renderTodosView(items: TodoItem[], filter: { status: string; priority: string; q: string }): string {
  return `
    <section class="sys-window" style="margin-bottom:18px">
      ${cornerMarks()}
      <div class="row-between">
        <div class="row">
          <div class="tabs">
            <button class="tab-btn ${filter.status === 'all' ? 'active' : ''}" data-todo-status="all">Semua</button>
            <button class="tab-btn ${filter.status === 'active' ? 'active' : ''}" data-todo-status="active">Aktif</button>
            <button class="tab-btn ${filter.status === 'done' ? 'active' : ''}" data-todo-status="done">Selesai</button>
          </div>
          <select id="todo-priority-filter" style="width:140px">
            <option value="all" ${filter.priority === 'all' ? 'selected' : ''}>Semua Prioritas</option>
            <option value="critical" ${filter.priority === 'critical' ? 'selected' : ''}>Critical</option>
            <option value="high" ${filter.priority === 'high' ? 'selected' : ''}>High</option>
            <option value="medium" ${filter.priority === 'medium' ? 'selected' : ''}>Medium</option>
            <option value="low" ${filter.priority === 'low' ? 'selected' : ''}>Low</option>
          </select>
          <input type="text" id="todo-search-input" placeholder="Cari tugas..." value="${esc(filter.q)}" style="width:200px" />
        </div>
        <button class="primary-btn" id="btn-new-todo">+ Tugas Baru</button>
      </div>
    </section>

    <section class="sys-window">
      ${cornerMarks()}
      <div class="stack">
        ${items.length ? items.map((t) => renderTodoRow(t, false)).join('') : '<div class="empty-state">Tidak ada tugas yang cocok. Tambahkan misi baru!</div>'}
      </div>
    </section>
  `;
}

export function renderFinanceView(data: FinanceData, filter: { month: string; tx_type: string; q: string }): string {
  const s = data.summary;
  const pct = Math.min(100, s.budget_pct);
  return `
    <div class="grid-kpi">
      <div class="kpi-card amber">
        <div class="kpi-label">Saldo Total</div>
        <div class="kpi-value" style="font-size:20px">${esc(formatRp(s.balance))}</div>
        <div class="kpi-sub">Selisih bulan ini: ${esc(formatRp(s.month_net))}</div>
      </div>
      <div class="kpi-card emerald">
        <div class="kpi-label">Pemasukan (${esc(data.month)})</div>
        <div class="kpi-value" style="font-size:20px;color:var(--emerald)">${esc(formatRp(s.month_income))}</div>
        <div class="kpi-sub">Rasio tabungan: ${s.savings_rate}%</div>
      </div>
      <div class="kpi-card rose">
        <div class="kpi-label">Pengeluaran (${esc(data.month)})</div>
        <div class="kpi-value" style="font-size:20px;color:var(--rose)">${esc(formatRp(s.month_expense))}</div>
        <div class="kpi-sub">Budget: ${s.budget_pct}% dari ${esc(formatRp(s.monthly_budget))}</div>
      </div>
    </div>

    <section class="sys-window" style="margin-bottom:18px">
      ${cornerMarks()}
      <div class="row-between">
        <div>
          <div class="sys-tag">[TREASURY BUDGET]</div>
          <div style="font-size:13px;color:var(--text-soft)">Pemakaian anggaran bulan ${esc(data.month)}: <strong style="color:${s.budget_pct >= 80 ? 'var(--rose)' : 'var(--cyan)'}">${s.budget_pct}%</strong></div>
        </div>
        <div class="row">
          <input type="month" id="fin-month-input" value="${esc(filter.month)}" style="width:165px" />
          <button class="primary-btn emerald" id="btn-new-income">+ Pemasukan</button>
          <button class="primary-btn violet" id="btn-new-expense">− Pengeluaran</button>
        </div>
      </div>
      <div class="stat-track" style="height:10px;margin-top:12px">
        <div class="stat-fill" style="width:${pct}%;background:${s.budget_pct >= 100 ? 'var(--rose)' : s.budget_pct >= 80 ? 'linear-gradient(90deg,#f5b041,#ff4d6d)' : 'linear-gradient(90deg,#10e09b,#00d4ff)'}"></div>
      </div>
    </section>

    <div class="grid-2">
      <section class="sys-window">
        ${cornerMarks()}
        <div class="panel-head">
          <div>
            <div class="sys-tag">[CASHFLOW 7 HARI]</div>
            <h2 class="panel-title">Arus Kas Harian</h2>
          </div>
        </div>
        ${renderCashflowTrend(data.trend)}
      </section>

      <section class="sys-window">
        ${cornerMarks()}
        <div class="panel-head">
          <div>
            <div class="sys-tag">[BREAKDOWN PENGELUARAN]</div>
            <h2 class="panel-title">Kategori Terbesar</h2>
          </div>
        </div>
        ${renderCategoryBars(data.by_category)}
      </section>
    </div>

    <div class="grid-asymmetric">
      <section class="sys-window">
        ${cornerMarks()}
        <div class="panel-head">
          <div>
            <div class="sys-tag">[RIWAYAT TRANSAKSI]</div>
            <h2 class="panel-title">Catatan Uang Keluar Masuk</h2>
          </div>
          <div class="row">
            <select id="fin-type-filter" style="width:140px">
              <option value="all" ${filter.tx_type === 'all' ? 'selected' : ''}>Semua Tipe</option>
              <option value="income" ${filter.tx_type === 'income' ? 'selected' : ''}>Pemasukan</option>
              <option value="expense" ${filter.tx_type === 'expense' ? 'selected' : ''}>Pengeluaran</option>
            </select>
            <input type="text" id="fin-search-input" placeholder="Cari catatan..." value="${esc(filter.q)}" style="width:160px" />
          </div>
        </div>
        <div class="table-wrap">
          <table class="sys-table">
            <thead>
              <tr><th>Tanggal</th><th>Tipe</th><th>Kategori</th><th>Metode</th><th>Catatan</th><th>Jumlah</th><th></th></tr>
            </thead>
            <tbody>
              ${
                data.transactions.length
                  ? data.transactions
                      .map(
                        (tx) => `
                        <tr>
                          <td class="mono">${esc(formatShortDate(tx.tx_date))}</td>
                          <td><span class="badge ${tx.tx_type}">${tx.tx_type === 'income' ? 'Masuk' : 'Keluar'}</span></td>
                          <td>${esc(tx.category)}</td>
                          <td class="muted">${esc(tx.payment_method)}</td>
                          <td class="muted">${esc(tx.note || '-')}</td>
                          <td class="${tx.tx_type === 'income' ? 'amt-income' : 'amt-expense'}">${tx.tx_type === 'income' ? '+' : '-'}${esc(formatRp(tx.amount))}</td>
                          <td><button class="icon-btn danger" style="width:28px;height:28px" data-tx-del="${tx.id}" title="Hapus">✕</button></td>
                        </tr>`
                      )
                      .join('')
                  : `<tr><td colspan="7"><div class="empty-state">Belum ada transaksi di bulan ini.</div></td></tr>`
              }
            </tbody>
          </table>
        </div>
      </section>

      <section class="sys-window">
        ${cornerMarks()}
        <div class="panel-head">
          <div>
            <div class="sys-tag">[SAVING GOALS]</div>
            <h2 class="panel-title">Target Tabungan</h2>
          </div>
          <button class="primary-btn compact" id="btn-new-goal">+ Target</button>
        </div>
        <div class="stack" style="gap:12px">
          ${
            data.saving_goals.length
              ? data.saving_goals
                  .map((g) => {
                    const gp = g.target_amount > 0 ? Math.min(100, Math.round((g.current_amount / g.target_amount) * 100)) : 0;
                    return `
                      <div class="quest-item" style="flex-direction:column;align-items:stretch;gap:8px">
                        <div class="row-between">
                          <strong>${esc(g.name)}</strong>
                          <span class="badge ${gp >= 100 ? 'income' : 'xp'}">${gp}%</span>
                        </div>
                        <div class="mono" style="font-size:12px;color:var(--text-soft)">${esc(formatRp(g.current_amount))} / ${esc(formatRp(g.target_amount))}</div>
                        <div class="stat-track"><div class="stat-fill" style="width:${gp}%;background:linear-gradient(90deg,#f5b041,#10e09b)"></div></div>
                        <div class="row-between">
                          <span class="muted" style="font-size:11px">${g.deadline ? `Target: ${esc(formatShortDate(g.deadline))}` : 'Tanpa deadline'}</span>
                          <div class="row" style="gap:6px">
                            <button class="ghost-btn compact" data-goal-deposit="${g.id}">+ Setor</button>
                            <button class="icon-btn danger" style="width:28px;height:28px" data-goal-del="${g.id}">✕</button>
                          </div>
                        </div>
                      </div>`;
                  })
                  .join('')
              : '<div class="empty-state">Buat target tabungan (misal: Laptop baru, Dana darurat).</div>'
          }
        </div>
      </section>
    </div>
  `;
}

export function renderStudyView(
  data: StudyData,
  pomo: { mode: 'focus' | 'break'; running: boolean; remainingSec: number; totalSec: number; subject: string },
  fcState: { deck: string; index: number; flipped: boolean }
): string {
  const mins = String(Math.floor(pomo.remainingSec / 60)).padStart(2, '0');
  const secs = String(pomo.remainingSec % 60).padStart(2, '0');
  const ringR = 96;
  const circ = 2 * Math.PI * ringR;
  const frac = pomo.totalSec > 0 ? pomo.remainingSec / pomo.totalSec : 1;
  const dashOffset = circ * (1 - frac);
  const studyPct = data.target_min > 0 ? Math.min(100, Math.round((data.today_min / data.target_min) * 100)) : 0;

  const filteredCards = fcState.deck === 'all' ? data.flashcards : data.flashcards.filter((c) => c.deck === fcState.deck);
  const activeCard = filteredCards.length ? filteredCards[fcState.index % filteredCards.length] : null;

  return `
    <div class="grid-kpi">
      <div class="kpi-card">
        <div class="kpi-label">Belajar Hari Ini</div>
        <div class="kpi-value">${data.today_min}m</div>
        <div class="kpi-sub">Target ${data.target_min}m (${studyPct}%)</div>
      </div>
      <div class="kpi-card violet">
        <div class="kpi-label">Total Jam Belajar</div>
        <div class="kpi-value">${(data.total_min / 60).toFixed(1)} jam</div>
        <div class="kpi-sub">${data.sessions.length} sesi tercatat</div>
      </div>
      <div class="kpi-card amber">
        <div class="kpi-label">Flashcard Jatuh Tempo</div>
        <div class="kpi-value">${data.due_cards_count}</div>
        <div class="kpi-sub">Total ${data.flashcards.length} kartu di ${data.decks.length} deck</div>
      </div>
    </div>

    <div class="grid-asymmetric">
      <section class="sys-window">
        ${cornerMarks()}
        <div class="panel-head">
          <div>
            <div class="sys-tag">[POMODORO // DEEP FOCUS]</div>
            <h2 class="panel-title">Timer Fokus Belajar</h2>
          </div>
          <div class="tabs">
            <button class="tab-btn ${pomo.mode === 'focus' ? 'active' : ''}" data-pomo-preset="focus:25">25m</button>
            <button class="tab-btn" data-pomo-preset="focus:45">45m</button>
            <button class="tab-btn" data-pomo-preset="focus:50">50m</button>
            <button class="tab-btn ${pomo.mode === 'break' ? 'active' : ''}" data-pomo-preset="break:5">Break</button>
          </div>
        </div>
        <div class="pomodoro-box">
          <input type="text" id="pomo-subject" value="${esc(pomo.subject)}" placeholder="Topik belajar (mis: Matematika, Coding, Bahasa Inggris)" style="max-width:360px;text-align:center" />
          <div class="pomo-ring-wrap">
            <svg width="220" height="220">
              <circle cx="110" cy="110" r="${ringR}" fill="none" stroke="rgba(0,212,255,0.12)" stroke-width="10"/>
              <circle id="pomo-ring-circle" cx="110" cy="110" r="${ringR}" fill="none" stroke="${pomo.mode === 'focus' ? '#00d4ff' : '#10e09b'}" stroke-width="10" stroke-linecap="round"
                stroke-dasharray="${circ}" stroke-dashoffset="${dashOffset}"/>
            </svg>
            <div class="pomo-time">
              <div class="pomo-clock" id="pomo-clock">${mins}:${secs}</div>
              <div class="pomo-phase">${pomo.mode === 'focus' ? 'DEEP FOCUS' : 'RECOVERY BREAK'}</div>
            </div>
          </div>
          <div class="row">
            <button class="primary-btn" id="btn-pomo-toggle">${pomo.running ? '⏸ Pause' : '▶ Mulai Fokus'}</button>
            <button class="ghost-btn" id="btn-pomo-reset">↺ Reset</button>
            <button class="ghost-btn" id="btn-pomo-finish">✓ Simpan Sesi</button>
          </div>
          <div class="muted" style="font-size:12px">Menyelesaikan sesi otomatis menambah <strong>INT XP</strong> & progres Daily Quest belajar!</div>
        </div>
      </section>

      <section class="sys-window">
        ${cornerMarks()}
        <div class="panel-head">
          <div>
            <div class="sys-tag">[SUBJECT BREAKDOWN]</div>
            <h2 class="panel-title">Statistik per Topik</h2>
          </div>
          <button class="ghost-btn compact" id="btn-log-manual-study">+ Log Manual</button>
        </div>
        ${
          data.by_subject.length
            ? `<div class="stack" style="gap:10px;margin-bottom:16px">
                ${data.by_subject
                  .map((s) => {
                    const max = Math.max(1, ...data.by_subject.map((x) => x.minutes));
                    const w = Math.round((s.minutes / max) * 100);
                    return `
                      <div>
                        <div class="row-between" style="font-size:12.5px;margin-bottom:4px">
                          <span>${esc(s.subject)}</span>
                          <span class="mono">${s.minutes} menit</span>
                        </div>
                        <div class="stat-track"><div class="stat-fill" style="width:${w}%;background:linear-gradient(90deg,#9d5cff,#00d4ff)"></div></div>
                      </div>`;
                  })
                  .join('')}
              </div>`
            : '<div class="empty-state" style="margin-bottom:16px">Belum ada sesi belajar tercatat.</div>'
        }
        <div class="sys-tag" style="margin-bottom:8px">[SESI TERAKHIR]</div>
        <div class="stack" style="gap:7px;max-height:190px;overflow-y:auto">
          ${data.sessions.slice(0, 6).map((s) => `
            <div class="row-between" style="font-size:12.5px;padding:7px 10px;border-radius:6px;background:rgba(255,255,255,0.03);border:1px solid rgba(255,255,255,0.06)">
              <div><strong>${esc(s.subject)}</strong> <span class="muted">• ${esc(formatShortDate(s.session_date))}</span></div>
              <div class="row" style="gap:6px">
                <span class="badge xp">${s.duration_min}m</span>
                <button class="icon-btn danger" style="width:24px;height:24px;font-size:11px" data-study-del="${s.id}">✕</button>
              </div>
            </div>
          `).join('')}
        </div>
      </section>
    </div>

    <section class="sys-window">
      ${cornerMarks()}
      <div class="panel-head">
        <div>
          <div class="sys-tag">[ACTIVE RECALL // FLASHCARDS]</div>
          <h2 class="panel-title">Latihan Flashcard (Spaced Repetition)</h2>
        </div>
        <div class="row">
          <select id="fc-deck-filter" style="width:180px">
            <option value="all" ${fcState.deck === 'all' ? 'selected' : ''}>Semua Deck (${data.flashcards.length})</option>
            ${data.decks.map((dk) => `<option value="${esc(dk)}" ${fcState.deck === dk ? 'selected' : ''}>${esc(dk)}</option>`).join('')}
          </select>
          <button class="primary-btn compact" id="btn-new-flashcard">+ Flashcard</button>
        </div>
      </div>

      ${
        activeCard
          ? `<div class="stack" style="align-items:center">
              <div class="flashcard-stage">
                <div class="flashcard-inner ${fcState.flipped ? 'flipped' : ''}" id="flashcard-flip">
                  <div class="fc-face front">
                    <span class="badge">${esc(activeCard.deck)} • Kartu ${(fcState.index % filteredCards.length) + 1}/${filteredCards.length}</span>
                    <div class="fc-content">${esc(activeCard.question)}</div>
                    <div class="fc-hint">Klik kartu untuk membalik & melihat jawaban</div>
                  </div>
                  <div class="fc-face back">
                    <span class="badge stat-DIS">JAWABAN</span>
                    <div class="fc-content">${esc(activeCard.answer)}</div>
                    <div class="fc-hint">Nilai penguasaanmu di bawah untuk jadwal review otomatis</div>
                  </div>
                </div>
              </div>
              <div class="row" style="margin-top:6px">
                <button class="ghost-btn danger" data-fc-rate="${activeCard.id}:again">Ulangi (1h) +5 XP</button>
                <button class="primary-btn compact" data-fc-rate="${activeCard.id}:good">Lumayan +12 XP</button>
                <button class="primary-btn emerald compact" data-fc-rate="${activeCard.id}:easy">Mudah +15 XP</button>
                <button class="ghost-btn compact" id="btn-fc-next">Lewati →</button>
                <button class="icon-btn danger" data-fc-del="${activeCard.id}" title="Hapus Kartu">✕</button>
              </div>
            </div>`
          : '<div class="empty-state">Belum ada flashcard. Klik "+ Flashcard" untuk membuat kartu belajar pertamamu!</div>'
      }
    </section>
  `;
}

export function renderNotesView(notes: NoteItem[], filter: { category: string; q: string }): string {
  const cats = ['all', 'Harian', 'Belajar', 'Ide', 'Keuangan', 'Penting'];
  return `
    <section class="sys-window" style="margin-bottom:18px">
      ${cornerMarks()}
      <div class="row-between">
        <div class="row">
          <select id="note-cat-filter" style="width:150px">
            ${cats.map((c) => `<option value="${c}" ${filter.category === c ? 'selected' : ''}>${c === 'all' ? 'Semua Kategori' : c}</option>`).join('')}
          </select>
          <input type="text" id="note-search-input" placeholder="Cari judul, isi, atau tag..." value="${esc(filter.q)}" style="width:240px" />
        </div>
        <button class="primary-btn" id="btn-new-note">+ Catatan Baru</button>
      </div>
    </section>

    <div class="notes-grid">
      ${
        notes.length
          ? notes
              .map(
                (n) => `
                  <article class="note-card accent-${esc(n.color_accent)}" data-note-open="${n.id}">
                    <div class="row-between">
                      <span class="badge">${esc(n.category)}</span>
                      <span class="muted mono" style="font-size:11px">${n.is_pinned ? '📌 ' : ''}${esc(formatShortDate(n.updated_at))}</span>
                    </div>
                    <div class="note-title">${esc(n.title)}</div>
                    <div class="note-snippet">${esc(n.content.replace(/[#*`>]/g, ''))}</div>
                    <div class="row-between" style="margin-top:auto">
                      <div class="muted" style="font-size:11px">${n.tags ? esc(n.tags.split(',').map((t) => `#${t.trim()}`).join(' ')) : ''}</div>
                      <button class="icon-btn danger" style="width:26px;height:26px;font-size:11px" data-note-del="${n.id}" title="Hapus">✕</button>
                    </div>
                  </article>`
              )
              .join('')
          : '<div class="empty-state" style="grid-column:1/-1">Shadow Grimoire kosong. Tulis catatan pertamamu untuk dapat +20 XP!</div>'
      }
    </div>
  `;
}

export function renderLevelView(data: { profile: PlayerProfile; achievements: Achievement[]; xp_logs: XPLog[] }): string {
  const p = data.profile;
  const statKeys: StatKey[] = ['STR', 'INT', 'DIS', 'FIN', 'VIT', 'WIS'];
  return `
    <div class="grid-asymmetric">
      <section class="sys-window">
        ${cornerMarks()}
        <div class="row-between">
          <div>
            <div class="sys-tag">[HUNTER ASCENSION]</div>
            <h2 class="panel-title">LV.${p.level} — ${esc(p.rank_name)}</h2>
            <div class="muted">Total Akumulasi XP: <strong class="mono">${p.total_xp} XP</strong> • Title Aktif: <strong>${esc(p.title)}</strong></div>
          </div>
          <div class="rank-badge" style="width:54px;height:54px;font-size:24px;color:${esc(p.rank_color)};border-color:${esc(p.rank_color)}">${esc(p.rank)}</div>
        </div>
        <div style="margin:16px 0 8px">
          <div class="row-between mono" style="font-size:12px;margin-bottom:6px">
            <span>XP Menuju LV.${p.level + 1}</span>
            <span>${p.current_xp} / ${p.xp_to_next} (${p.xp_percent}%)</span>
          </div>
          <div class="xp-bar-wrap" style="height:12px"><div class="xp-bar-fill" style="width:${p.xp_percent}%"></div></div>
        </div>
        <div class="row-between" style="margin-top:14px">
          <span class="badge xp">Stat Points Tersedia: ${p.stat_points} SP</span>
          <span class="muted" style="font-size:12px">Setiap naik level memberikan +3 SP</span>
        </div>
        <div class="grid-3" style="margin-top:14px;margin-bottom:0;gap:10px">
          ${statKeys
            .map(
              (k) => `
                <div class="kpi-card" style="padding:11px;display:flex;justify-content:space-between;align-items:center">
                  <div>
                    <div class="kpi-label">${k}</div>
                    <div style="font-family:var(--font-display);font-size:20px;font-weight:700">${p.stats[k]}</div>
                    <div style="font-size:10.5px;color:var(--text-muted)">${STAT_DESC[k]}</div>
                  </div>
                  ${p.stat_points > 0 ? `<button class="primary-btn compact" data-alloc-stat="${k}">+1</button>` : ''}
                </div>`
            )
            .join('')}
        </div>
      </section>

      <section class="sys-window">
        ${cornerMarks()}
        <div class="panel-head">
          <div>
            <div class="sys-tag">[XP ACTIVITY LOG]</div>
            <h2 class="panel-title">Riwayat Perolehan XP</h2>
          </div>
        </div>
        <div class="stack" style="gap:7px;max-height:330px;overflow-y:auto">
          ${data.xp_logs
            .map(
              (l) => `
                <div class="row-between" style="font-size:12.5px;padding:7px 10px;border-radius:6px;background:rgba(255,255,255,0.03);border:1px solid rgba(255,255,255,0.05)">
                  <div style="min-width:0;flex:1">
                    <div>${esc(l.reason)}</div>
                    <div class="muted mono" style="font-size:10.5px">${esc(l.created_at)}</div>
                  </div>
                  <span class="badge ${l.amount > 0 ? 'xp' : ''}">${l.amount > 0 ? '+' : ''}${l.amount} XP</span>
                </div>`
            )
            .join('')}
        </div>
      </section>
    </div>

    <section class="sys-window">
      ${cornerMarks()}
      <div class="panel-head">
        <div>
          <div class="sys-tag">[TITLES & ACHIEVEMENTS]</div>
          <h2 class="panel-title">Pencapaian (${data.achievements.filter((a) => a.unlocked).length}/${data.achievements.length})</h2>
        </div>
      </div>
      <div class="grid-3" style="margin-bottom:0">
        ${data.achievements
          .map(
            (a) => `
              <div class="ach-card ${a.unlocked ? 'unlocked' : ''}">
                <div class="ach-icon">${a.unlocked ? '🏆' : '🔒'}</div>
                <div style="flex:1;min-width:0">
                  <div class="row-between" style="gap:6px">
                    <strong style="font-size:14px">${esc(a.name)}</strong>
                    <span class="badge">${esc(a.rank_tier)}</span>
                  </div>
                  <div class="muted" style="font-size:12px;margin:4px 0">${esc(a.description)}</div>
                  <div class="row-between">
                    <span class="mono" style="font-size:11px;color:var(--cyan)">+${a.xp_bonus} XP</span>
                    ${a.unlocked ? `<button class="ghost-btn compact" style="padding:3px 8px;font-size:11px" data-equip-title="${esc(a.name)}">Pakai Title</button>` : ''}
                  </div>
                </div>
              </div>`
          )
          .join('')}
      </div>
    </section>
  `;
}

export function renderChatMessageBubble(m: ChatMessage): string {
  const isUser = m.role === 'user';
  return `
    <div class="chat-msg ${isUser ? 'user' : 'assistant'}">
      ${isUser ? esc(m.content) : renderMarkdown(m.content)}
      <div class="chat-msg-meta">
        <span>${isUser ? 'Hunter' : `SYSTEM AI • ${esc(m.provider)}`}</span>
        ${!isUser ? `<button class="ghost-btn compact" style="padding:2px 7px;font-size:10.5px" data-save-note-msg="${m.id}">Simpan ke Catatan</button>` : ''}
      </div>
    </div>
  `;
}

export function renderChatbotView(messages: ChatMessage[], cfg: AISettings): string {
  const includeCtx = cfg.chat_include_context === true || cfg.chat_include_context === '1';
  return `
    <div class="chat-layout">
      <section class="sys-window chat-panel">
        ${cornerMarks()}
        <div class="panel-head" style="margin-bottom:8px">
          <div>
            <div class="sys-tag">[SYSTEM AI ASSISTANT]</div>
            <h2 class="panel-title">Konsol Obrolan Lokal & API Bebas</h2>
          </div>
          <div class="row">
            <span class="badge">${esc(cfg.chat_provider.toUpperCase())}</span>
            <button class="ghost-btn compact danger" id="btn-chat-clear">Bersihkan Chat</button>
          </div>
        </div>
        <div class="chat-messages" id="full-chat-messages">
          ${messages.map(renderChatMessageBubble).join('')}
        </div>
        <div class="chat-quick-chips">
          <button class="chip-btn" data-quick-chat="Ringkas status hari ini">Ringkas hari ini</button>
          <button class="chip-btn" data-quick-chat="Analisis keuangan bulan ini">Cek keuangan</button>
          <button class="chip-btn" data-quick-chat="Cek quest harian yang belum selesai">Quest harian</button>
          <button class="chip-btn" data-quick-chat="Apa prioritas tugas To-Do saya?">Prioritas tugas</button>
          <button class="chip-btn" data-quick-chat="Beri tips belajar & mini kuis">Tips & Kuis</button>
          <button class="chip-btn" data-quick-chat="Beri saya motivasi Solo Leveling">Motivasi</button>
        </div>
        <form class="chat-input-bar" id="full-chat-form">
          <input type="text" id="full-chat-input" placeholder="Ketik pesan ke SYSTEM AI..." autocomplete="off" />
          <button type="submit" class="primary-btn" id="btn-chat-send">Kirim</button>
        </form>
      </section>

      <aside class="sys-window" style="overflow-y:auto">
        ${cornerMarks()}
        <div class="sys-tag">[AI ENGINE CONFIG]</div>
        <h2 class="panel-title" style="margin-bottom:12px">Pengaturan API Bebas</h2>
        <form id="ai-settings-form" class="stack" style="gap:11px">
          <label class="field">
            Provider Preset
            <select id="ai-provider">
              <option value="offline" ${cfg.chat_provider === 'offline' ? 'selected' : ''}>Offline Smart Assistant (Gratis, Tanpa Key)</option>
              <option value="ollama" ${cfg.chat_provider === 'ollama' ? 'selected' : ''}>Ollama Lokal (localhost:11434)</option>
              <option value="lmstudio" ${cfg.chat_provider === 'lmstudio' ? 'selected' : ''}>LM Studio Lokal (localhost:1234)</option>
              <option value="groq" ${cfg.chat_provider === 'groq' ? 'selected' : ''}>Groq API (OpenAI-Compatible)</option>
              <option value="openrouter" ${cfg.chat_provider === 'openrouter' ? 'selected' : ''}>OpenRouter (Model Gratis/Berbayar)</option>
              <option value="gemini" ${cfg.chat_provider === 'gemini' ? 'selected' : ''}>Google Gemini (OpenAI Endpoint)</option>
              <option value="custom" ${cfg.chat_provider === 'custom' ? 'selected' : ''}>Custom OpenAI-Compatible API</option>
            </select>
          </label>
          <label class="field">
            API Base URL
            <input type="url" id="ai-base-url" value="${esc(cfg.chat_api_base)}" placeholder="http://localhost:11434/v1" />
          </label>
          <label class="field">
            Model Name
            <input type="text" id="ai-model" value="${esc(cfg.chat_model)}" placeholder="llama3.2 / gemini-2.0-flash / ..." />
          </label>
          <label class="field">
            API Key ${cfg.has_api_key ? '<span style="color:var(--emerald)">(tersimpan ✓)</span>' : '(opsional untuk lokal)'}
            <input type="password" id="ai-api-key" placeholder="${cfg.has_api_key ? 'Biarkan kosong untuk tetap pakai key lama' : 'Masukkan API key bila diperlukan'}" />
          </label>
          <label class="field">
            Persona Assistant
            <select id="ai-persona">
              <option value="system" ${cfg.chat_persona === 'system' ? 'selected' : ''}>SYSTEM Solo Leveling</option>
              <option value="mentor" ${cfg.chat_persona === 'mentor' ? 'selected' : ''}>Mentor Belajar Sabar</option>
              <option value="casual" ${cfg.chat_persona === 'casual' ? 'selected' : ''}>Asisten Harian Santai</option>
            </select>
          </label>
          <label class="row" style="font-size:12.5px;color:var(--text-soft);cursor:pointer">
            <input type="checkbox" id="ai-context" ${includeCtx ? 'checked' : ''} style="width:auto" />
            <span>Kirim konteks harian (Level, Quest, Saldo, Belajar)</span>
          </label>
          <button type="submit" class="primary-btn">Simpan Pengaturan AI</button>
          <button type="button" class="ghost-btn" id="btn-ai-test">Tes Koneksi API</button>
        </form>
        <div style="margin-top:12px;font-size:11.5px;color:var(--text-muted)">
          Tip: Untuk LLM 100% lokal di PC, instal <strong>Ollama</strong> lalu jalankan <code>ollama run llama3.2</code> dan pilih preset <strong>Ollama Lokal</strong>!
        </div>
      </aside>
    </div>
  `;
}

export function renderSettingsView(
  p: PlayerProfile,
  dbInfo: { engine?: string; database?: string; status?: string; warning?: string },
  auth?: AuthStatus | null
): string {
  const authEnabled = Boolean(auth?.enabled);
  const envManaged = Boolean(auth?.env_managed);
  return `
    <div class="grid-2">
      <section class="sys-window">
        ${cornerMarks()}
        <div class="panel-head">
          <div>
            <div class="sys-tag">[HUNTER PROFILE]</div>
            <h2 class="panel-title">Identitas & Target Harian</h2>
          </div>
        </div>
        <form id="settings-profile-form" class="stack" style="gap:12px">
          <label class="field">
            Nama Hunter
            <input type="text" id="set-name" value="${esc(p.hunter_name)}" required />
          </label>
          <label class="field">
            Title Aktif
            <input type="text" id="set-title" value="${esc(p.title)}" required />
          </label>
          <label class="field">
            Batas Budget Bulanan (Rp)
            <input type="number" id="set-budget" value="${p.monthly_budget}" min="0" step="50000" required />
          </label>
          <label class="field">
            Target Belajar Harian (menit)
            <input type="number" id="set-study-target" value="${p.daily_study_target_min}" min="10" max="720" required />
          </label>
          <label class="row" style="font-size:13px;cursor:pointer">
            <input type="checkbox" id="set-sound" ${p.sound_enabled ? 'checked' : ''} style="width:auto" />
            <span>Aktifkan efek suara notifikasi SYSTEM</span>
          </label>
          <button type="submit" class="primary-btn">Simpan Profil</button>
        </form>
      </section>

      <div class="stack" style="gap:18px">
        <section class="sys-window">
          ${cornerMarks()}
          <div class="panel-head">
            <div>
              <div class="sys-tag">[SECURITY // ACCESS GATE]</div>
              <h2 class="panel-title">Kunci Login Password / PIN</h2>
            </div>
            <span class="badge ${authEnabled ? 'income' : 'prio-high'}">${authEnabled ? 'AKTIF 🔒' : 'NONAKTIF'}</span>
          </div>
          ${
            envManaged
              ? `<div class="muted" style="font-size:13px">Password saat ini dikelola melalui environment variable <code>APP_PASSWORD</code>.</div>
                 <button type="button" class="ghost-btn danger" id="btn-logout" style="margin-top:12px">Logout</button>`
              : `<form id="settings-auth-form" class="stack" style="gap:10px">
                  ${
                    authEnabled
                      ? `<label class="field">Password / PIN Saat Ini<input type="password" id="auth-cur-pw" placeholder="Masukkan password lama" required /></label>`
                      : `<div class="muted" style="font-size:12.5px">Aktifkan password/PIN agar catatan & keuanganmu aman saat website dibuka online (mis. di Vercel).</div>`
                  }
                  <label class="field">${authEnabled ? 'Password / PIN Baru' : 'Buat Password / PIN (min. 4 karakter)'}<input type="password" id="auth-new-pw" placeholder="Minimal 4 karakter" minlength="4" required /></label>
                  <div class="row" style="gap:8px">
                    <button type="submit" class="primary-btn compact">${authEnabled ? 'Ganti Password' : 'Aktifkan Kunci Login'}</button>
                    ${
                      authEnabled
                        ? `<button type="button" class="ghost-btn compact" id="btn-logout">Logout</button>
                           <button type="button" class="ghost-btn compact danger" id="btn-auth-disable">Matikan Kunci</button>`
                        : ''
                    }
                  </div>
                </form>`
          }
        </section>

        <section class="sys-window">
          ${cornerMarks()}
          <div class="panel-head">
            <div>
              <div class="sys-tag">[DATABASE & BACKUP]</div>
              <h2 class="panel-title">Status Sistem & Ekspor Data</h2>
            </div>
          </div>
          <div class="stack" style="gap:12px">
            <div class="kpi-card">
              <div class="kpi-label">Database Engine Aktif</div>
              <div class="kpi-value" style="font-size:20px;color:${dbInfo.engine === 'mysql' ? 'var(--emerald)' : 'var(--amber)'}">${esc((dbInfo.engine || 'unknown').toUpperCase())}</div>
              <div class="kpi-sub">Status: ${esc(dbInfo.status || '-')} ${dbInfo.database ? `• ${esc(dbInfo.database)}` : ''}</div>
            </div>
            ${dbInfo.warning ? `<div class="warning-banner" style="margin:0">${esc(dbInfo.warning)}</div>` : ''}
            <a class="primary-btn emerald" href="/api/export" download style="text-decoration:none">⬇ Download Backup Data (JSON)</a>
            <div style="font-size:12px;color:var(--text-soft)">
              Buka di HP? Klik menu browser → <strong>Add to Home Screen / Install App</strong> untuk memasang DailyLevel seperti aplikasi (PWA).
            </div>
          </div>
        </section>
      </div>
    </div>
  `;
}
