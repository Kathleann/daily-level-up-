import type { RewardEvent, StatKey } from './types.js';

export function esc(value: unknown): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export function formatRp(amount: number): string {
  const n = Math.round(Number(amount || 0));
  const sign = n < 0 ? '-' : '';
  return `${sign}Rp ${Math.abs(n).toLocaleString('id-ID')}`;
}

export function formatShortDate(iso: string | null | undefined): string {
  if (!iso) return '-';
  const parts = iso.slice(0, 10).split('-');
  if (parts.length !== 3) return iso;
  const months = ['Jan', 'Feb', 'Mar', 'Apr', 'Mei', 'Jun', 'Jul', 'Agu', 'Sep', 'Okt', 'Nov', 'Des'];
  const m = Number(parts[1]) - 1;
  return `${Number(parts[2])} ${months[m] || parts[1]}`;
}

export function formatLongDate(iso: string): string {
  const d = new Date(`${iso.slice(0, 10)}T00:00:00`);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString('id-ID', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
}

export function todayISO(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  return `${y}-${m}-${d}`;
}

export function currentMonthISO(): string {
  return todayISO().slice(0, 7);
}

/** Lightweight safe Markdown renderer for Notes & SYSTEM AI replies */
export function renderMarkdown(raw: string): string {
  let safe = esc(raw);
  // Spoilers for quiz answers: ||text||
  safe = safe.replace(/\|\|(.+?)\|\|/g, '<details style="margin-top:6px"><summary style="cursor:pointer;color:#00d4ff">Lihat Jawaban</summary><div style="margin-top:4px;color:#e8f3ff">$1</div></details>');
  // Inline code
  safe = safe.replace(/`([^`]+)`/g, '<code>$1</code>');
  // Bold & italic
  safe = safe.replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>');
  safe = safe.replace(/\*([^*]+)\*/g, '<em>$1</em>');

  const lines = safe.split('\n');
  const out: string[] = [];
  let inList = false;

  const closeList = () => {
    if (inList) {
      out.push('</ul>');
      inList = false;
    }
  };

  for (const line of lines) {
    const t = line.trim();
    if (!t) {
      closeList();
      continue;
    }
    if (t.startsWith('### ')) {
      closeList();
      out.push(`<h3>${t.slice(4)}</h3>`);
    } else if (t.startsWith('## ')) {
      closeList();
      out.push(`<h2>${t.slice(3)}</h2>`);
    } else if (t.startsWith('# ')) {
      closeList();
      out.push(`<h1>${t.slice(2)}</h1>`);
    } else if (t.startsWith('&gt; ')) {
      closeList();
      out.push(`<blockquote>${t.slice(5)}</blockquote>`);
    } else if (t.startsWith('- [x] ') || t.startsWith('- [X] ')) {
      if (!inList) {
        out.push('<ul style="list-style:none;margin-left:4px">');
        inList = true;
      }
      out.push(`<li><span class="md-check">☑</span>${t.slice(6)}</li>`);
    } else if (t.startsWith('- [ ] ')) {
      if (!inList) {
        out.push('<ul style="list-style:none;margin-left:4px">');
        inList = true;
      }
      out.push(`<li><span class="md-check">☐</span>${t.slice(6)}</li>`);
    } else if (t.startsWith('- ') || /^\d+\.\s/.test(t)) {
      if (!inList) {
        out.push('<ul>');
        inList = true;
      }
      out.push(`<li>${t.replace(/^(-|\d+\.)\s+/, '')}</li>`);
    } else {
      closeList();
      out.push(`<p>${t}</p>`);
    }
  }
  closeList();
  return `<div class="md-body">${out.join('')}</div>`;
}

export function showToast(
  message: string,
  kind: 'info' | 'success' | 'warn' | 'error' = 'info',
  title = '[SYSTEM]'
): void {
  const stack = document.getElementById('toast-stack');
  if (!stack) return;
  const el = document.createElement('div');
  el.className = `toast ${kind}`;
  el.innerHTML = `<div class="toast-title">${esc(title)}</div><div>${esc(message)}</div>`;
  stack.appendChild(el);
  setTimeout(() => {
    el.style.opacity = '0';
    el.style.transform = 'translateX(24px)';
    el.style.transition = 'all 0.25s ease';
    setTimeout(() => el.remove(), 260);
  }, 3600);
}

export function showLevelUp(oldLevel: number, newLevel: number, rankName: string): void {
  const overlay = document.getElementById('levelup-overlay');
  if (!overlay) return;
  (document.getElementById('lu-old') as HTMLElement).textContent = `LV.${oldLevel}`;
  (document.getElementById('lu-new') as HTMLElement).textContent = `LV.${newLevel}`;
  (document.getElementById('lu-rank') as HTMLElement).textContent = rankName;
  overlay.classList.remove('hidden');
  window.DailyLevelFX?.playLevelUp();
}

export function announceReward(ev: RewardEvent | null | undefined, label?: string): void {
  if (!ev) return;
  if (ev.xp_delta > 0) {
    const statMsg = ev.stat_type && ev.stat_bonus ? ` • ${ev.stat_type} +${ev.stat_bonus}` : '';
    showToast(`${label ? `${label} — ` : ''}+${ev.xp_delta} XP${statMsg}`, 'success', '[SYSTEM REWARD]');
    if (!ev.level_up) window.DailyLevelFX?.playComplete();
  } else if (ev.xp_delta < 0) {
    showToast(`${ev.xp_delta} XP dikembalikan`, 'warn', '[SYSTEM]');
  }
  if (ev.unlocked_achievements && ev.unlocked_achievements.length > 0) {
    for (const a of ev.unlocked_achievements) {
      showToast(`Title terbuka: "${a.name}" (+${a.xp_bonus} XP)`, 'success', '[ACHIEVEMENT]');
    }
  }
  if (ev.level_up) {
    showLevelUp(ev.old_level, ev.new_level, ev.rank?.rank_name || 'Hunter');
  }
}

export function openModal(title: string, bodyHtml: string, tag = '[SYSTEM]'): HTMLElement {
  const backdrop = document.getElementById('modal-backdrop')!;
  (document.getElementById('modal-tag') as HTMLElement).textContent = tag;
  (document.getElementById('modal-title') as HTMLElement).textContent = title;
  const body = document.getElementById('modal-body')!;
  body.innerHTML = bodyHtml;
  backdrop.classList.remove('hidden');
  return body;
}

export function closeModal(): void {
  document.getElementById('modal-backdrop')?.classList.add('hidden');
}

/** SVG Hexagonal Radar Chart for Hunter Stats */
export function renderRadarSVG(stats: Record<StatKey, number>): string {
  const keys: StatKey[] = ['STR', 'INT', 'DIS', 'FIN', 'VIT', 'WIS'];
  const cx = 130;
  const cy = 120;
  const maxR = 84;
  const maxVal = Math.max(25, ...keys.map((k) => stats[k] || 10));

  const pt = (idx: number, ratio: number) => {
    const angle = (Math.PI * 2 * idx) / 6 - Math.PI / 2;
    return [cx + Math.cos(angle) * maxR * ratio, cy + Math.sin(angle) * maxR * ratio];
  };

  const rings = [0.25, 0.5, 0.75, 1]
    .map((r) => {
      const coords = keys.map((_, i) => pt(i, r).join(',')).join(' ');
      return `<polygon points="${coords}" fill="none" stroke="rgba(0,212,255,0.18)" stroke-width="1"/>`;
    })
    .join('');

  const axes = keys
    .map((k, i) => {
      const [x, y] = pt(i, 1);
      const [lx, ly] = pt(i, 1.24);
      return `
        <line x1="${cx}" y1="${cy}" x2="${x}" y2="${y}" stroke="rgba(0,212,255,0.16)" stroke-width="1"/>
        <text x="${lx}" y="${ly + 4}" text-anchor="middle" fill="#9bb3d4" font-family="Orbitron, sans-serif" font-size="11" font-weight="700">${k}</text>
      `;
    })
    .join('');

  const dataPts = keys.map((k, i) => pt(i, Math.min(1, (stats[k] || 10) / maxVal)).join(',')).join(' ');
  const dots = keys
    .map((k, i) => {
      const [x, y] = pt(i, Math.min(1, (stats[k] || 10) / maxVal));
      return `<circle cx="${x}" cy="${y}" r="3.6" fill="#00d4ff" stroke="#040812" stroke-width="1.5"/>`;
    })
    .join('');

  return `
    <svg width="260" height="240" viewBox="0 0 260 240" aria-label="Hunter Stat Radar">
      <defs>
        <linearGradient id="radarGrad" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0%" stop-color="rgba(0,212,255,0.45)"/>
          <stop offset="100%" stop-color="rgba(157,92,255,0.35)"/>
        </linearGradient>
      </defs>
      ${rings}
      ${axes}
      <polygon points="${dataPts}" fill="url(#radarGrad)" stroke="#00d4ff" stroke-width="2"/>
      ${dots}
    </svg>
  `;
}

/** SVG Bar Chart for Weekly XP */
export function renderWeeklyXPChart(items: Array<{ date: string; xp: number }>): string {
  const max = Math.max(100, ...items.map((d) => d.xp));
  return `
    <div style="display:grid;grid-template-columns:repeat(${items.length},1fr);gap:10px;align-items:end;height:150px;padding:12px 4px 0">
      ${items
        .map((d) => {
          const pct = Math.max(4, Math.round((d.xp / max) * 100));
          return `
            <div style="display:flex;flex-direction:column;align-items:center;gap:6px;height:100%">
              <div style="font-family:var(--font-mono);font-size:10px;color:#7ef9ff">${d.xp}</div>
              <div style="flex:1;width:100%;display:flex;align-items:flex-end;justify-content:center">
                <div style="width:72%;max-width:34px;height:${pct}%;border-radius:5px 5px 2px 2px;background:linear-gradient(180deg,#00d4ff,#2d7dff);box-shadow:0 0 12px rgba(0,212,255,0.35);transition:height 0.4s ease"></div>
              </div>
              <div style="font-family:var(--font-mono);font-size:10px;color:var(--text-muted)">${esc(formatShortDate(d.date).split(' ')[0])}</div>
            </div>
          `;
        })
        .join('')}
    </div>
  `;
}

/** SVG Dual Bar Chart for 7-Day Cashflow */
export function renderCashflowTrend(items: Array<{ date: string; income: number; expense: number }>): string {
  const max = Math.max(50000, ...items.map((d) => Math.max(d.income, d.expense)));
  return `
    <div style="display:grid;grid-template-columns:repeat(${items.length},1fr);gap:8px;align-items:end;height:150px;padding:12px 2px 0">
      ${items
        .map((d) => {
          const ih = Math.max(d.income > 0 ? 6 : 2, Math.round((d.income / max) * 100));
          const eh = Math.max(d.expense > 0 ? 6 : 2, Math.round((d.expense / max) * 100));
          return `
            <div style="display:flex;flex-direction:column;align-items:center;gap:6px;height:100%" title="${esc(d.date)} | Masuk: ${esc(formatRp(d.income))} | Keluar: ${esc(formatRp(d.expense))}">
              <div style="flex:1;width:100%;display:flex;align-items:flex-end;justify-content:center;gap:3px">
                <div style="width:12px;height:${ih}%;border-radius:3px 3px 1px 1px;background:#10e09b;opacity:${d.income ? 0.95 : 0.16}"></div>
                <div style="width:12px;height:${eh}%;border-radius:3px 3px 1px 1px;background:#ff4d6d;opacity:${d.expense ? 0.95 : 0.16}"></div>
              </div>
              <div style="font-family:var(--font-mono);font-size:10px;color:var(--text-muted)">${esc(formatShortDate(d.date).split(' ')[0])}</div>
            </div>
          `;
        })
        .join('')}
    </div>
    <div class="row" style="justify-content:center;margin-top:8px;font-size:11.5px;color:var(--text-soft)">
      <span><span style="color:#10e09b">■</span> Pemasukan</span>
      <span><span style="color:#ff4d6d">■</span> Pengeluaran</span>
    </div>
  `;
}

export function renderCategoryBars(items: Array<{ category: string; total: number }>, color = '#ff4d6d'): string {
  if (!items.length) return '<div class="empty-state">Belum ada data kategori.</div>';
  const sum = items.reduce((a, b) => a + Number(b.total || 0), 0) || 1;
  return `
    <div class="stack" style="gap:10px">
      ${items
        .map((it) => {
          const pct = Math.round((Number(it.total) / sum) * 100);
          return `
            <div>
              <div class="row-between" style="font-size:12.5px;margin-bottom:4px">
                <span>${esc(it.category)}</span>
                <span class="mono">${esc(formatRp(Number(it.total)))} <span class="muted">(${pct}%)</span></span>
              </div>
              <div class="stat-track"><div class="stat-fill" style="width:${pct}%;background:${color}"></div></div>
            </div>
          `;
        })
        .join('')}
    </div>
  `;
}
