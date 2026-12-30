import { api, setUnauthorizedHandler } from './api.js';
import type {
  AISettings,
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
  ViewName,
} from './types.js';
import {
  announceReward,
  closeModal,
  currentMonthISO,
  esc,
  formatLongDate,
  formatRp,
  openModal,
  showToast,
  todayISO,
} from './ui.js';
import {
  renderChatbotView,
  renderChatMessageBubble,
  renderDashboardView,
  renderFinanceView,
  renderLevelView,
  renderNotesView,
  renderQuestsView,
  renderSettingsView,
  renderStudyView,
  renderTodosView,
} from './views.js';

const VIEW_META: Record<ViewName, { title: string; crumb: string }> = {
  dashboard: { title: 'Status Window', crumb: '[SYSTEM // STATUS WINDOW]' },
  quests: { title: 'Daily Quest', crumb: '[SYSTEM // DAILY QUESTS]' },
  todos: { title: 'Mission Log', crumb: '[SYSTEM // TO-DO LIST]' },
  finance: { title: 'Treasury & Keuangan', crumb: '[SYSTEM // GOLD & BUDGET]' },
  study: { title: 'Training Ground', crumb: '[SYSTEM // STUDY & FLASHCARDS]' },
  notes: { title: 'Shadow Grimoire', crumb: '[SYSTEM // NOTES]' },
  level: { title: 'Level & Titles', crumb: '[SYSTEM // PROGRESSION]' },
  chatbot: { title: 'SYSTEM AI Assistant', crumb: '[SYSTEM // LOCAL CHATBOT]' },
  settings: { title: 'Pengaturan', crumb: '[SYSTEM // CONFIGURATION]' },
};

const AI_PRESETS: Record<string, { base: string; model: string }> = {
  offline: { base: 'http://localhost:11434/v1', model: 'DailyLevel Built-in' },
  ollama: { base: 'http://localhost:11434/v1', model: 'llama3.2' },
  lmstudio: { base: 'http://localhost:1234/v1', model: 'local-model' },
  groq: { base: 'https://api.groq.com/openai/v1', model: 'llama-3.3-70b-versatile' },
  openrouter: { base: 'https://openrouter.ai/api/v1', model: 'meta-llama/llama-3.2-3b-instruct:free' },
  gemini: { base: 'https://generativelanguage.googleapis.com/v1beta/openai', model: 'gemini-2.0-flash' },
  custom: { base: '', model: '' },
};

interface AppState {
  view: ViewName;
  auth: AuthStatus | null;
  dashboard: DashboardData | null;
  questsData: { quest_date: string; quests: QuestItem[]; done: number; total: number; bonus_claimed: boolean } | null;
  todos: TodoItem[];
  todoFilter: { status: string; priority: string; q: string };
  finance: FinanceData | null;
  financeFilter: { month: string; tx_type: string; q: string };
  study: StudyData | null;
  notes: NoteItem[];
  noteFilter: { category: string; q: string };
  chatMessages: ChatMessage[];
  aiSettings: AISettings | null;
  pomo: {
    mode: 'focus' | 'break';
    running: boolean;
    remainingSec: number;
    totalSec: number;
    subject: string;
    timerId: number | null;
  };
  fc: { deck: string; index: number; flipped: boolean };
}

const state: AppState = {
  view: 'dashboard',
  auth: null,
  dashboard: null,
  questsData: null,
  todos: [],
  todoFilter: { status: 'all', priority: 'all', q: '' },
  finance: null,
  financeFilter: { month: currentMonthISO(), tx_type: 'all', q: '' },
  study: null,
  notes: [],
  noteFilter: { category: 'all', q: '' },
  chatMessages: [],
  aiSettings: null,
  pomo: {
    mode: 'focus',
    running: false,
    remainingSec: 25 * 60,
    totalSec: 25 * 60,
    subject: 'Fokus Belajar',
    timerId: null,
  },
  fc: { deck: 'all', index: 0, flipped: false },
};

function updateHUD(d: DashboardData): void {
  const p = d.profile;
  window.DailyLevelFX?.setSoundEnabled(Boolean(p.sound_enabled));
  (document.getElementById('sb-hunter-name') as HTMLElement).textContent = p.hunter_name;
  (document.getElementById('sb-hunter-title') as HTMLElement).textContent = p.title;
  (document.getElementById('sb-level') as HTMLElement).textContent = String(p.level);
  const rankBadge = document.getElementById('sb-rank-badge') as HTMLElement;
  rankBadge.textContent = p.rank;
  rankBadge.style.color = p.rank_color;
  rankBadge.style.borderColor = p.rank_color;
  (document.getElementById('sb-xp-fill') as HTMLElement).style.width = `${p.xp_percent}%`;
  (document.getElementById('sb-xp-text') as HTMLElement).textContent = `${p.current_xp} / ${p.xp_to_next} XP`;
  (document.getElementById('sb-streak') as HTMLElement).textContent = `🔥 ${p.streak_days} hari`;
  (document.getElementById('nav-quest-badge') as HTMLElement).textContent = `${d.quests_done}/${d.quests_total}`;
  (document.getElementById('nav-todo-badge') as HTMLElement).textContent = String(Math.max(0, d.todos.total - d.todos.done));
  const spBadge = document.getElementById('nav-sp-badge') as HTMLElement;
  if (p.stat_points > 0) {
    spBadge.textContent = `${p.stat_points} SP`;
    spBadge.classList.remove('hidden');
  } else {
    spBadge.classList.add('hidden');
  }
  (document.getElementById('hud-date') as HTMLElement).textContent = formatLongDate(d.today);
  (document.getElementById('hud-balance') as HTMLElement).textContent = formatRp(d.finance.balance);
  (document.getElementById('btn-sound-toggle') as HTMLElement).textContent = p.sound_enabled ? '🔊' : '🔇';

  const dbPill = document.getElementById('db-status-pill') as HTMLElement;
  const dbText = document.getElementById('db-status-text') as HTMLElement;
  const warn = document.getElementById('db-warning-banner') as HTMLElement;
  if (d.db.engine === 'mysql') {
    dbPill.classList.remove('warn');
    dbText.textContent = `MySQL • ${d.db.database || 'dailylevel'}`;
    warn.classList.add('hidden');
  } else {
    dbPill.classList.add('warn');
    dbText.textContent = 'SQLite Fallback';
    if (d.db.warning) {
      warn.textContent = `⚠ ${d.db.warning}`;
      warn.classList.remove('hidden');
    }
  }
  (document.getElementById('drawer-ai-status') as HTMLElement).textContent = `Mode: ${d.ai_provider.toUpperCase()}`;
}

async function refreshDashboardSilently(): Promise<void> {
  try {
    state.dashboard = await api.dashboard();
    updateHUD(state.dashboard);
  } catch {
    /* ignore */
  }
}

async function navigate(view: ViewName): Promise<void> {
  state.view = view;
  document.querySelectorAll('.nav-item').forEach((el) => {
    el.classList.toggle('active', (el as HTMLElement).dataset.view === view);
  });
  (document.getElementById('page-title') as HTMLElement).textContent = VIEW_META[view].title;
  (document.getElementById('page-crumb') as HTMLElement).textContent = VIEW_META[view].crumb;
  document.getElementById('sidebar')?.classList.remove('open');
  window.DailyLevelFX?.playClick();
  await renderCurrentView();
}

async function renderCurrentView(): Promise<void> {
  const root = document.getElementById('view-root')!;
  try {
    if (state.view === 'dashboard') {
      state.dashboard = await api.dashboard();
      updateHUD(state.dashboard);
      root.innerHTML = renderDashboardView(state.dashboard);
      bindDashboardEvents();
    } else if (state.view === 'quests') {
      state.questsData = await api.quests();
      root.innerHTML = renderQuestsView(state.questsData);
      bindQuestsEvents();
      refreshDashboardSilently();
    } else if (state.view === 'todos') {
      const res = await api.todos(state.todoFilter);
      state.todos = res.items;
      root.innerHTML = renderTodosView(state.todos, state.todoFilter);
      bindTodosEvents();
      refreshDashboardSilently();
    } else if (state.view === 'finance') {
      state.finance = await api.finance(state.financeFilter);
      root.innerHTML = renderFinanceView(state.finance, state.financeFilter);
      bindFinanceEvents();
      refreshDashboardSilently();
    } else if (state.view === 'study') {
      state.study = await api.study();
      root.innerHTML = renderStudyView(state.study, state.pomo, state.fc);
      bindStudyEvents();
      refreshDashboardSilently();
    } else if (state.view === 'notes') {
      const res = await api.notes(state.noteFilter);
      state.notes = res.items;
      root.innerHTML = renderNotesView(state.notes, state.noteFilter);
      bindNotesEvents();
      refreshDashboardSilently();
    } else if (state.view === 'level') {
      const prog = await api.progression();
      root.innerHTML = renderLevelView(prog);
      bindLevelEvents();
      refreshDashboardSilently();
    } else if (state.view === 'chatbot') {
      const res = await api.chatHistory();
      state.chatMessages = res.messages;
      state.aiSettings = res.settings;
      root.innerHTML = renderChatbotView(state.chatMessages, state.aiSettings);
      bindChatbotEvents();
      scrollChatBottom('full-chat-messages');
    } else if (state.view === 'settings') {
      const [dash, auth] = await Promise.all([api.dashboard(), api.authStatus()]);
      state.dashboard = dash;
      state.auth = auth;
      updateHUD(state.dashboard);
      root.innerHTML = renderSettingsView(state.dashboard.profile, state.dashboard.db, state.auth);
      bindSettingsEvents();
    }
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Gagal memuat data';
    root.innerHTML = `<div class="sys-window"><div class="sys-tag" style="color:var(--rose)">[SYSTEM ERROR]</div><p>${esc(msg)}</p><button class="primary-btn compact" id="btn-retry">Coba Lagi</button></div>`;
    document.getElementById('btn-retry')?.addEventListener('click', () => renderCurrentView());
  }
}

function bindGotoButtons(): void {
  document.querySelectorAll('[data-goto]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const v = (btn as HTMLElement).dataset.goto as ViewName;
      if (v) navigate(v);
    });
  });
}

function bindStatAllocButtons(): void {
  document.querySelectorAll('[data-alloc-stat]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const stat = (btn as HTMLElement).dataset.allocStat as StatKey;
      try {
        await api.allocateStat(stat, 1);
        window.DailyLevelFX?.playComplete();
        showToast(`+1 SP dialokasikan ke ${stat}!`, 'success', '[STATUS UP]');
        await renderCurrentView();
      } catch (e) {
        showToast(e instanceof Error ? e.message : 'Gagal alokasi SP', 'error');
      }
    });
  });
}

function bindDashboardEvents(): void {
  bindGotoButtons();
  bindStatAllocButtons();
  document.getElementById('btn-dash-checkup')?.addEventListener('click', openCheckupModal);
  document.getElementById('btn-empty-checkup')?.addEventListener('click', openCheckupModal);
  bindQuestActionButtons();
  bindTodoActionButtons();
}

function bindQuestActionButtons(): void {
  document.querySelectorAll('[data-quest-delta]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const [idStr, dStr] = ((btn as HTMLElement).dataset.questDelta || '').split(':');
      const res = await api.questProgress(Number(idStr), { delta: Number(dStr) });
      announceReward(res.reward, res.quest.title);
      announceReward(res.bonus_reward, 'FULL CLEAR BONUS!');
      await renderCurrentView();
    });
  });
  document.querySelectorAll('[data-quest-toggle]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const [idStr, doneStr] = ((btn as HTMLElement).dataset.questToggle || '').split(':');
      const res = await api.questProgress(Number(idStr), { completed: doneStr === '1' });
      announceReward(res.reward, res.quest.title);
      announceReward(res.bonus_reward, 'FULL CLEAR BONUS!');
      await renderCurrentView();
    });
  });
  document.querySelectorAll('[data-quest-edit]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = Number((btn as HTMLElement).dataset.questEdit);
      const q = state.questsData?.quests.find((x) => x.id === id);
      if (q) openQuestModal(q);
    });
  });
  document.querySelectorAll('[data-quest-del]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (!confirm('Hapus Daily Quest ini?')) return;
      await api.deleteQuestTemplate(Number((btn as HTMLElement).dataset.questDel));
      showToast('Quest dihapus', 'warn');
      await renderCurrentView();
    });
  });
}

function bindQuestsEvents(): void {
  document.getElementById('btn-new-quest')?.addEventListener('click', () => openQuestModal());
  bindQuestActionButtons();
}

function bindTodoActionButtons(): void {
  document.querySelectorAll('[data-todo-toggle]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const [idStr, doneStr] = ((btn as HTMLElement).dataset.todoToggle || '').split(':');
      const res = await api.updateTodo(Number(idStr), { completed: doneStr === '1' });
      announceReward(res.reward, res.todo.title);
      announceReward(res.bonus_reward, 'FULL CLEAR BONUS!');
      await renderCurrentView();
    });
  });
  document.querySelectorAll('[data-todo-edit]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = Number((btn as HTMLElement).dataset.todoEdit);
      const t = state.todos.find((x) => x.id === id);
      if (t) openTodoModal(t);
    });
  });
  document.querySelectorAll('[data-todo-del]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      await api.deleteTodo(Number((btn as HTMLElement).dataset.todoDel));
      showToast('Tugas dihapus', 'warn');
      await renderCurrentView();
    });
  });
}

function bindTodosEvents(): void {
  document.getElementById('btn-new-todo')?.addEventListener('click', () => openTodoModal());
  document.querySelectorAll('[data-todo-status]').forEach((btn) => {
    btn.addEventListener('click', () => {
      state.todoFilter.status = (btn as HTMLElement).dataset.todoStatus || 'all';
      renderCurrentView();
    });
  });
  document.getElementById('todo-priority-filter')?.addEventListener('change', (e) => {
    state.todoFilter.priority = (e.target as HTMLSelectElement).value;
    renderCurrentView();
  });
  document.getElementById('todo-search-input')?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      state.todoFilter.q = (e.target as HTMLInputElement).value.trim();
      renderCurrentView();
    }
  });
  bindTodoActionButtons();
}

function bindFinanceEvents(): void {
  document.getElementById('fin-month-input')?.addEventListener('change', (e) => {
    state.financeFilter.month = (e.target as HTMLInputElement).value || currentMonthISO();
    renderCurrentView();
  });
  document.getElementById('fin-type-filter')?.addEventListener('change', (e) => {
    state.financeFilter.tx_type = (e.target as HTMLSelectElement).value;
    renderCurrentView();
  });
  document.getElementById('fin-search-input')?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      state.financeFilter.q = (e.target as HTMLInputElement).value.trim();
      renderCurrentView();
    }
  });
  document.getElementById('btn-new-income')?.addEventListener('click', () => openTransactionModal('income'));
  document.getElementById('btn-new-expense')?.addEventListener('click', () => openTransactionModal('expense'));
  document.getElementById('btn-new-goal')?.addEventListener('click', openGoalModal);
  document.querySelectorAll('[data-tx-del]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      await api.deleteTransaction(Number((btn as HTMLElement).dataset.txDel));
      showToast('Transaksi dihapus', 'warn');
      renderCurrentView();
    });
  });
  document.querySelectorAll('[data-goal-deposit]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = Number((btn as HTMLElement).dataset.goalDeposit);
      const raw = prompt('Nominal setoran tabungan (Rp):', '50000');
      const amt = Number((raw || '').replace(/[^\d]/g, ''));
      if (!amt || amt <= 0) return;
      const res = await api.depositGoal(id, amt);
      showToast(`Berhasil setor ${formatRp(amt)} ke ${res.goal.name}!`, 'success');
      announceReward(res.reward, 'Target Tabungan Tercapai!');
      renderCurrentView();
    });
  });
  document.querySelectorAll('[data-goal-del]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      await api.deleteGoal(Number((btn as HTMLElement).dataset.goalDel));
      showToast('Target tabungan dihapus', 'warn');
      renderCurrentView();
    });
  });
}

function updatePomoClockDOM(): void {
  const clock = document.getElementById('pomo-clock');
  const ring = document.getElementById('pomo-ring-circle');
  if (clock) {
    const m = String(Math.floor(state.pomo.remainingSec / 60)).padStart(2, '0');
    const s = String(state.pomo.remainingSec % 60).padStart(2, '0');
    clock.textContent = `${m}:${s}`;
  }
  if (ring) {
    const circ = 2 * Math.PI * 96;
    const frac = state.pomo.totalSec > 0 ? state.pomo.remainingSec / state.pomo.totalSec : 1;
    ring.setAttribute('stroke-dashoffset', String(circ * (1 - frac)));
  }
}

function stopPomoTimer(): void {
  if (state.pomo.timerId !== null) {
    window.clearInterval(state.pomo.timerId);
    state.pomo.timerId = null;
  }
  state.pomo.running = false;
}

async function finishPomoSession(): Promise<void> {
  stopPomoTimer();
  const elapsedMin = Math.max(1, Math.round((state.pomo.totalSec - state.pomo.remainingSec) / 60) || Math.round(state.pomo.totalSec / 60));
  const res = await api.logStudySession({
    subject: state.pomo.subject || 'Fokus Belajar',
    mode: state.pomo.mode,
    duration_min: elapsedMin,
    completed: 1,
    session_date: todayISO(),
  });
  window.DailyLevelFX?.playTimerDone();
  announceReward(res.reward, `Sesi belajar ${elapsedMin} menit selesai!`);
  announceReward(res.bonus_reward, 'FULL CLEAR BONUS!');
  state.pomo.remainingSec = state.pomo.totalSec;
  if (state.view === 'study') await renderCurrentView();
  else await refreshDashboardSilently();
}

function bindStudyEvents(): void {
  document.getElementById('pomo-subject')?.addEventListener('input', (e) => {
    state.pomo.subject = (e.target as HTMLInputElement).value;
  });
  document.querySelectorAll('[data-pomo-preset]').forEach((btn) => {
    btn.addEventListener('click', () => {
      stopPomoTimer();
      const [mode, minsStr] = ((btn as HTMLElement).dataset.pomoPreset || 'focus:25').split(':');
      const mins = Number(minsStr) || 25;
      state.pomo.mode = mode === 'break' ? 'break' : 'focus';
      state.pomo.totalSec = mins * 60;
      state.pomo.remainingSec = mins * 60;
      renderCurrentView();
    });
  });
  document.getElementById('btn-pomo-toggle')?.addEventListener('click', () => {
    if (state.pomo.running) {
      stopPomoTimer();
      renderCurrentView();
    } else {
      state.pomo.running = true;
      state.pomo.timerId = window.setInterval(() => {
        if (state.pomo.remainingSec <= 1) {
          finishPomoSession();
        } else {
          state.pomo.remainingSec -= 1;
          updatePomoClockDOM();
        }
      }, 1000);
      renderCurrentView();
    }
  });
  document.getElementById('btn-pomo-reset')?.addEventListener('click', () => {
    stopPomoTimer();
    state.pomo.remainingSec = state.pomo.totalSec;
    renderCurrentView();
  });
  document.getElementById('btn-pomo-finish')?.addEventListener('click', () => finishPomoSession());
  document.getElementById('btn-log-manual-study')?.addEventListener('click', openManualStudyModal);
  document.querySelectorAll('[data-study-del]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      await api.deleteStudySession(Number((btn as HTMLElement).dataset.studyDel));
      showToast('Sesi belajar dihapus', 'warn');
      renderCurrentView();
    });
  });

  // Flashcards
  document.getElementById('btn-new-flashcard')?.addEventListener('click', openFlashcardModal);
  document.getElementById('fc-deck-filter')?.addEventListener('change', (e) => {
    state.fc.deck = (e.target as HTMLSelectElement).value;
    state.fc.index = 0;
    state.fc.flipped = false;
    renderCurrentView();
  });
  document.getElementById('flashcard-flip')?.addEventListener('click', (e) => {
    state.fc.flipped = !state.fc.flipped;
    (e.currentTarget as HTMLElement).classList.toggle('flipped', state.fc.flipped);
  });
  document.getElementById('btn-fc-next')?.addEventListener('click', () => {
    state.fc.index += 1;
    state.fc.flipped = false;
    renderCurrentView();
  });
  document.querySelectorAll('[data-fc-rate]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const [idStr, rating] = ((btn as HTMLElement).dataset.fcRate || '').split(':');
      const res = await api.reviewFlashcard(Number(idStr), rating as 'again' | 'good' | 'easy');
      announceReward(res.reward, 'Flashcard direview');
      state.fc.index += 1;
      state.fc.flipped = false;
      renderCurrentView();
    });
  });
  document.querySelectorAll('[data-fc-del]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      await api.deleteFlashcard(Number((btn as HTMLElement).dataset.fcDel));
      showToast('Flashcard dihapus', 'warn');
      renderCurrentView();
    });
  });
}

function bindNotesEvents(): void {
  document.getElementById('btn-new-note')?.addEventListener('click', () => openNoteModal());
  document.getElementById('note-cat-filter')?.addEventListener('change', (e) => {
    state.noteFilter.category = (e.target as HTMLSelectElement).value;
    renderCurrentView();
  });
  document.getElementById('note-search-input')?.addEventListener('keydown', (e) => {
    if (e.key === 'Enter') {
      state.noteFilter.q = (e.target as HTMLInputElement).value.trim();
      renderCurrentView();
    }
  });
  document.querySelectorAll('[data-note-open]').forEach((card) => {
    card.addEventListener('click', (e) => {
      if ((e.target as HTMLElement).closest('[data-note-del]')) return;
      const id = Number((card as HTMLElement).dataset.noteOpen);
      const n = state.notes.find((x) => x.id === id);
      if (n) openNoteModal(n);
    });
  });
  document.querySelectorAll('[data-note-del]').forEach((btn) => {
    btn.addEventListener('click', async (e) => {
      e.stopPropagation();
      if (!confirm('Hapus catatan ini?')) return;
      await api.deleteNote(Number((btn as HTMLElement).dataset.noteDel));
      showToast('Catatan dihapus', 'warn');
      renderCurrentView();
    });
  });
}

function bindLevelEvents(): void {
  bindStatAllocButtons();
  document.querySelectorAll('[data-equip-title]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const title = (btn as HTMLElement).dataset.equipTitle || '';
      await api.updateProfile({ title });
      showToast(`Title "${title}" digunakan!`, 'success');
      renderCurrentView();
    });
  });
}

function scrollChatBottom(id: string): void {
  const el = document.getElementById(id);
  if (el) el.scrollTop = el.scrollHeight;
}

function bindSaveNoteFromChat(): void {
  document.querySelectorAll('[data-save-note-msg]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = Number((btn as HTMLElement).dataset.saveNoteMsg);
      const m = state.chatMessages.find((x) => x.id === id);
      if (!m) return;
      const res = await api.createNote({
        title: `Catatan SYSTEM AI (${todayISO()})`,
        content: m.content,
        category: 'Belajar',
        tags: 'ai,system',
        color_accent: 'violet',
        is_pinned: 0,
      });
      showToast('Balasan AI disimpan ke Shadow Grimoire!', 'success');
      announceReward(res.reward, 'Catatan tersimpan');
    });
  });
}

async function sendChatMessage(text: string, target: 'full' | 'drawer'): Promise<void> {
  if (!text.trim()) return;
  const containerId = target === 'full' ? 'full-chat-messages' : 'drawer-chat-messages';
  const container = document.getElementById(containerId);
  if (container) {
    container.insertAdjacentHTML(
      'beforeend',
      `<div class="chat-msg user">${esc(text)}<div class="chat-msg-meta"><span>Hunter</span></div></div>
       <div class="chat-msg assistant" id="chat-typing"><span class="muted">◎ [SYSTEM AI] Sedang menganalisis...</span></div>`
    );
    scrollChatBottom(containerId);
  }
  try {
    const res = await api.chatSend(text);
    state.chatMessages.push(res.user_message, res.assistant_message);
    document.getElementById('chat-typing')?.remove();
    if (container) {
      container.insertAdjacentHTML('beforeend', renderChatMessageBubble(res.assistant_message));
      scrollChatBottom(containerId);
    }
    bindSaveNoteFromChat();
  } catch (err) {
    document.getElementById('chat-typing')?.remove();
    showToast(err instanceof Error ? err.message : 'Gagal mengirim pesan', 'error');
  }
}

function bindChatbotEvents(): void {
  document.getElementById('full-chat-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const inp = document.getElementById('full-chat-input') as HTMLInputElement;
    const text = inp.value.trim();
    inp.value = '';
    await sendChatMessage(text, 'full');
  });
  document.querySelectorAll('[data-quick-chat]').forEach((btn) => {
    btn.addEventListener('click', () => sendChatMessage((btn as HTMLElement).dataset.quickChat || '', 'full'));
  });
  document.getElementById('btn-chat-clear')?.addEventListener('click', async () => {
    if (!confirm('Bersihkan semua riwayat obrolan?')) return;
    await api.chatClear();
    renderCurrentView();
  });
  bindSaveNoteFromChat();

  const provEl = document.getElementById('ai-provider') as HTMLSelectElement | null;
  provEl?.addEventListener('change', () => {
    const p = AI_PRESETS[provEl.value];
    if (p) {
      (document.getElementById('ai-base-url') as HTMLInputElement).value = p.base;
      (document.getElementById('ai-model') as HTMLInputElement).value = p.model;
    }
  });

  document.getElementById('ai-settings-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const payload: AISettings = {
      chat_provider: (document.getElementById('ai-provider') as HTMLSelectElement).value,
      chat_api_base: (document.getElementById('ai-base-url') as HTMLInputElement).value.trim(),
      chat_model: (document.getElementById('ai-model') as HTMLInputElement).value.trim(),
      chat_api_key: (document.getElementById('ai-api-key') as HTMLInputElement).value.trim() || undefined,
      chat_persona: (document.getElementById('ai-persona') as HTMLSelectElement).value as AISettings['chat_persona'],
      chat_include_context: (document.getElementById('ai-context') as HTMLInputElement).checked,
    };
    await api.saveAISettings(payload);
    showToast('Pengaturan SYSTEM AI disimpan!', 'success');
    await refreshDashboardSilently();
    renderCurrentView();
  });

  document.getElementById('btn-ai-test')?.addEventListener('click', async () => {
    showToast('Menguji koneksi ke API...', 'info');
    try {
      const res = await api.testAIConnection();
      if (res.ok) showToast(`Berhasil: ${res.message}`, 'success', '[API CONNECTED]');
      else showToast(res.error || 'Koneksi gagal', 'error');
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Koneksi gagal', 'error');
    }
  });
}

function bindSettingsEvents(): void {
  document.getElementById('settings-profile-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    await api.updateProfile({
      hunter_name: (document.getElementById('set-name') as HTMLInputElement).value.trim(),
      title: (document.getElementById('set-title') as HTMLInputElement).value.trim(),
      monthly_budget: Number((document.getElementById('set-budget') as HTMLInputElement).value || 0),
      daily_study_target_min: Number((document.getElementById('set-study-target') as HTMLInputElement).value || 60),
      sound_enabled: (document.getElementById('set-sound') as HTMLInputElement).checked ? 1 : 0,
    });
    showToast('Profil Hunter diperbarui!', 'success');
    await renderCurrentView();
  });

  document.getElementById('settings-auth-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const curEl = document.getElementById('auth-cur-pw') as HTMLInputElement | null;
    const newEl = document.getElementById('auth-new-pw') as HTMLInputElement;
    try {
      const res = await api.authChangePassword(newEl.value, curEl?.value);
      state.auth = res.status;
      showToast('Password / PIN berhasil disimpan!', 'success', '[SECURITY]');
      await renderCurrentView();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Gagal menyimpan password', 'error');
    }
  });

  document.getElementById('btn-logout')?.addEventListener('click', async () => {
    await api.authLogout();
    if (state.auth) state.auth.authenticated = false;
    showAuthGate(false);
  });

  document.getElementById('btn-auth-disable')?.addEventListener('click', async () => {
    const curEl = document.getElementById('auth-cur-pw') as HTMLInputElement | null;
    const pw = curEl?.value || prompt('Masukkan password saat ini untuk menonaktifkan kunci login:') || '';
    if (!pw) return;
    try {
      const res = await api.authDisable(pw);
      state.auth = res.status;
      showToast('Kunci login dinonaktifkan', 'warn', '[SECURITY]');
      await renderCurrentView();
    } catch (err) {
      showToast(err instanceof Error ? err.message : 'Password salah', 'error');
    }
  });
}

// ==================== Auth Gate (Login / Setup) ====================

let authGateMode: 'login' | 'setup' = 'login';

function showAuthGate(requiresSetup: boolean): void {
  authGateMode = requiresSetup ? 'setup' : 'login';
  const gate = document.getElementById('auth-gate')!;
  const tag = document.getElementById('auth-tag')!;
  const title = document.getElementById('auth-title')!;
  const sub = document.getElementById('auth-subtitle')!;
  const confirmEl = document.getElementById('auth-password-confirm') as HTMLInputElement;
  const pwEl = document.getElementById('auth-password') as HTMLInputElement;
  const errEl = document.getElementById('auth-error')!;
  const btn = document.getElementById('auth-submit-btn')!;

  errEl.classList.add('hidden');
  pwEl.value = '';
  confirmEl.value = '';

  if (requiresSetup) {
    tag.textContent = '[SYSTEM // FIRST-TIME SECURITY]';
    title.textContent = 'Buat Password / PIN';
    sub.textContent = 'Amankan DailyLevel sebelum digunakan secara online di Vercel.';
    confirmEl.classList.remove('hidden');
    confirmEl.required = true;
    btn.textContent = 'Aktifkan & Masuk';
  } else {
    tag.textContent = '[SYSTEM // ACCESS GATE]';
    title.textContent = 'Verifikasi Hunter';
    sub.textContent = 'Masukkan password atau PIN untuk membuka Status Window.';
    confirmEl.classList.add('hidden');
    confirmEl.required = false;
    btn.textContent = 'Buka Status Window';
  }

  gate.classList.remove('hidden');
  setTimeout(() => pwEl.focus(), 40);
}

function hideAuthGate(): void {
  document.getElementById('auth-gate')?.classList.add('hidden');
}

function bindAuthGate(): void {
  setUnauthorizedHandler((requiresSetup) => showAuthGate(requiresSetup));

  document.getElementById('auth-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const pw = (document.getElementById('auth-password') as HTMLInputElement).value;
    const confirmPw = (document.getElementById('auth-password-confirm') as HTMLInputElement).value;
    const errEl = document.getElementById('auth-error')!;
    errEl.classList.add('hidden');

    if (authGateMode === 'setup' && pw !== confirmPw) {
      errEl.textContent = 'Konfirmasi password tidak sama.';
      errEl.classList.remove('hidden');
      return;
    }

    try {
      const res = authGateMode === 'setup' ? await api.authSetup(pw) : await api.authLogin(pw);
      state.auth = res.status;
      hideAuthGate();
      window.DailyLevelFX?.playComplete();
      showToast(authGateMode === 'setup' ? 'Akses berhasil diamankan!' : 'Selamat datang kembali, Hunter!', 'success', '[ACCESS GRANTED]');
      await navigate('dashboard');
    } catch (err) {
      window.DailyLevelFX?.playAlert();
      errEl.textContent = err instanceof Error ? err.message : 'Akses ditolak.';
      errEl.classList.remove('hidden');
    }
  });
}

// ==================== Modals ====================

function openCheckupModal(): void {
  const cur = state.dashboard?.checkup_today;
  let mood = cur?.mood ?? 4;
  let energy = cur?.energy ?? 4;
  let focus = cur?.focus_score ?? 4;

  const ratingHTML = (id: string, val: number, labels: string[]) =>
    `<div class="rating-row" id="${id}">
      ${labels.map((lbl, i) => `<button type="button" class="rating-pill ${val === i + 1 ? 'active' : ''}" data-val="${i + 1}">${lbl}</button>`).join('')}
    </div>`;

  const body = openModal(
    `Daily Check-up (${todayISO()})`,
    `<form id="form-checkup" class="stack" style="gap:12px">
      <label class="field">Mood Hari Ini ${ratingHTML('ck-mood', mood, ['😫', '😕', '😐', '🙂', '😄'])}</label>
      <label class="field">Level Energi ${ratingHTML('ck-energy', energy, ['1', '2', '3', '4', '5'])}</label>
      <label class="field">Skor Fokus ${ratingHTML('ck-focus', focus, ['1', '2', '3', '4', '5'])}</label>
      <div class="form-grid">
        <label class="field">Durasi Tidur (jam)<input type="number" id="ck-sleep" step="0.5" min="0" max="24" value="${cur?.sleep_hours ?? 7}" /></label>
        <label class="field">Air Minum (gelas)<input type="number" id="ck-water" min="0" max="30" value="${cur?.water_glasses ?? 4}" /></label>
      </div>
      <label class="field">Hal yang disyukuri hari ini<input type="text" id="ck-gratitude" value="${esc(cur?.gratitude || '')}" placeholder="Contoh: sehat, bisa belajar hal baru..." /></label>
      <label class="field">Refleksi singkat<textarea id="ck-reflection" placeholder="Apa yang berjalan baik dan apa yang perlu diperbaiki besok?">${esc(cur?.reflection || '')}</textarea></label>
      <button type="submit" class="primary-btn">Simpan Check-up ${cur ? '' : '(+40 XP & +1 VIT)'}</button>
    </form>`,
    '[DAILY CHECK-UP]'
  );

  const wireRating = (id: string, cb: (v: number) => void) => {
    body.querySelectorAll(`#${id} .rating-pill`).forEach((btn) => {
      btn.addEventListener('click', () => {
        body.querySelectorAll(`#${id} .rating-pill`).forEach((b) => b.classList.remove('active'));
        btn.classList.add('active');
        cb(Number((btn as HTMLElement).dataset.val));
      });
    });
  };
  wireRating('ck-mood', (v) => (mood = v));
  wireRating('ck-energy', (v) => (energy = v));
  wireRating('ck-focus', (v) => (focus = v));

  body.querySelector('#form-checkup')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const res = await api.saveCheckup({
      checkup_date: todayISO(),
      mood,
      energy,
      focus_score: focus,
      sleep_hours: Number((body.querySelector('#ck-sleep') as HTMLInputElement).value || 7),
      water_glasses: Number((body.querySelector('#ck-water') as HTMLInputElement).value || 0),
      gratitude: (body.querySelector('#ck-gratitude') as HTMLInputElement).value.trim(),
      reflection: (body.querySelector('#ck-reflection') as HTMLTextAreaElement).value.trim(),
    });
    closeModal();
    if (res.reward) announceReward(res.reward, 'Daily Check-up selesai!');
    else showToast('Daily Check-up diperbarui!', 'success');
    await renderCurrentView();
  });
}

function openQuestModal(existing?: QuestItem): void {
  const body = openModal(
    existing ? 'Edit Daily Quest' : 'Buat Daily Quest Baru',
    `<form id="form-quest" class="form-grid">
      <label class="field full">Judul Quest<input type="text" id="q-title" required value="${esc(existing?.title || '')}" placeholder="Contoh: Push-up 30 kali" /></label>
      <label class="field full">Deskripsi<input type="text" id="q-desc" value="${esc(existing?.description || '')}" placeholder="Penjelasan singkat quest..." /></label>
      <label class="field">Stat yang Dinaikkan
        <select id="q-stat">
          ${(['STR', 'INT', 'DIS', 'FIN', 'VIT', 'WIS'] as StatKey[])
            .map((k) => `<option value="${k}" ${existing?.stat_type === k ? 'selected' : ''}>${k}</option>`)
            .join('')}
        </select>
      </label>
      <label class="field">Rank Quest
        <select id="q-rank">
          ${['E', 'D', 'C', 'B', 'A', 'S']
            .map((r) => `<option value="${r}" ${existing?.rank_label === r ? 'selected' : ''}>${r}-Rank</option>`)
            .join('')}
        </select>
      </label>
      <label class="field">Target Angka<input type="number" id="q-target" min="1" value="${existing?.target_value ?? 1}" required /></label>
      <label class="field">Satuan<input type="text" id="q-unit" value="${esc(existing?.unit || 'kali')}" placeholder="gelas / menit / kali" /></label>
      <label class="field">Kategori<input type="text" id="q-cat" value="${esc(existing?.category || 'Umum')}" /></label>
      <label class="field">Hadiah XP<input type="number" id="q-xp" min="5" max="500" value="${existing?.xp_reward ?? 40}" required /></label>
      <button type="submit" class="primary-btn full">Simpan Quest</button>
    </form>`,
    '[DAILY QUEST]'
  );

  body.querySelector('#form-quest')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const payload = {
      title: (body.querySelector('#q-title') as HTMLInputElement).value.trim(),
      description: (body.querySelector('#q-desc') as HTMLInputElement).value.trim(),
      stat_type: (body.querySelector('#q-stat') as HTMLSelectElement).value,
      rank_label: (body.querySelector('#q-rank') as HTMLSelectElement).value,
      target_value: Number((body.querySelector('#q-target') as HTMLInputElement).value || 1),
      unit: (body.querySelector('#q-unit') as HTMLInputElement).value.trim() || 'kali',
      category: (body.querySelector('#q-cat') as HTMLInputElement).value.trim() || 'Umum',
      xp_reward: Number((body.querySelector('#q-xp') as HTMLInputElement).value || 35),
      is_active: 1,
    };
    if (existing) await api.updateQuestTemplate(existing.id, payload);
    else await api.createQuestTemplate(payload);
    closeModal();
    showToast(existing ? 'Quest diperbarui!' : 'Daily Quest ditambahkan!', 'success');
    await renderCurrentView();
  });
}

function openTodoModal(existing?: TodoItem): void {
  const body = openModal(
    existing ? 'Edit Tugas' : 'Tambah Tugas Baru',
    `<form id="form-todo" class="form-grid">
      <label class="field full">Judul Tugas<input type="text" id="t-title" required value="${esc(existing?.title || '')}" placeholder="Contoh: Kerjakan tugas algoritma" /></label>
      <label class="field full">Catatan / Detail<textarea id="t-desc">${esc(existing?.description || '')}</textarea></label>
      <label class="field">Prioritas
        <select id="t-prio">
          <option value="low" ${existing?.priority === 'low' ? 'selected' : ''}>Low</option>
          <option value="medium" ${!existing || existing.priority === 'medium' ? 'selected' : ''}>Medium</option>
          <option value="high" ${existing?.priority === 'high' ? 'selected' : ''}>High</option>
          <option value="critical" ${existing?.priority === 'critical' ? 'selected' : ''}>Critical</option>
        </select>
      </label>
      <label class="field">Kategori
        <select id="t-cat">
          ${['Umum', 'Belajar', 'Kerja', 'Kesehatan', 'Keuangan', 'Pribadi']
            .map((c) => `<option value="${c}" ${existing?.category === c ? 'selected' : ''}>${c}</option>`)
            .join('')}
        </select>
      </label>
      <label class="field">Deadline<input type="date" id="t-due" value="${esc(existing?.due_date || todayISO())}" /></label>
      <label class="field">Hadiah XP<input type="number" id="t-xp" min="5" max="300" value="${existing?.xp_reward ?? 25}" /></label>
      <button type="submit" class="primary-btn full">Simpan Tugas</button>
    </form>`,
    '[MISSION LOG]'
  );

  body.querySelector('#form-todo')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const payload = {
      title: (body.querySelector('#t-title') as HTMLInputElement).value.trim(),
      description: (body.querySelector('#t-desc') as HTMLTextAreaElement).value.trim(),
      priority: (body.querySelector('#t-prio') as HTMLSelectElement).value,
      category: (body.querySelector('#t-cat') as HTMLSelectElement).value,
      due_date: (body.querySelector('#t-due') as HTMLInputElement).value || null,
      xp_reward: Number((body.querySelector('#t-xp') as HTMLInputElement).value || 25),
    };
    if (existing) await api.updateTodo(existing.id, payload);
    else await api.createTodo(payload);
    closeModal();
    showToast(existing ? 'Tugas diperbarui!' : 'Misi baru ditambahkan!', 'success');
    await renderCurrentView();
  });
}

function openTransactionModal(txType: 'income' | 'expense'): void {
  const cats =
    txType === 'income'
      ? ['Uang Saku', 'Gaji', 'Freelance', 'Bonus', 'Investasi', 'Lainnya']
      : ['Makan & Minum', 'Transport', 'Belajar & Buku', 'Hiburan', 'Belanja', 'Tagihan', 'Kesehatan', 'Lainnya'];

  const body = openModal(
    txType === 'income' ? 'Catat Pemasukan' : 'Catat Pengeluaran',
    `<form id="form-tx" class="form-grid">
      <label class="field full">Nominal (Rp)<input type="number" id="tx-amount" min="100" required placeholder="25000" /></label>
      <label class="field">Kategori<select id="tx-cat">${cats.map((c) => `<option value="${c}">${c}</option>`).join('')}</select></label>
      <label class="field">Metode Pembayaran
        <select id="tx-method">
          <option value="Cash">Cash</option>
          <option value="E-Wallet">E-Wallet</option>
          <option value="Transfer Bank">Transfer Bank</option>
          <option value="QRIS">QRIS</option>
        </select>
      </label>
      <label class="field">Tanggal<input type="date" id="tx-date" value="${todayISO()}" required /></label>
      <label class="field">Catatan<input type="text" id="tx-note" placeholder="Keterangan singkat..." /></label>
      <button type="submit" class="primary-btn ${txType === 'income' ? 'emerald' : 'violet'} full">Simpan Transaksi</button>
    </form>`,
    '[TREASURY]'
  );

  body.querySelector('#form-tx')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const res = await api.createTransaction({
      tx_type: txType,
      amount: Number((body.querySelector('#tx-amount') as HTMLInputElement).value),
      category: (body.querySelector('#tx-cat') as HTMLSelectElement).value,
      payment_method: (body.querySelector('#tx-method') as HTMLSelectElement).value,
      tx_date: (body.querySelector('#tx-date') as HTMLInputElement).value,
      note: (body.querySelector('#tx-note') as HTMLInputElement).value.trim(),
    });
    closeModal();
    showToast('Transaksi dicatat!', 'success');
    announceReward(res.reward, 'Disiplin Keuangan');
    announceReward(res.bonus_reward, 'FULL CLEAR BONUS!');
    await renderCurrentView();
  });
}

function openGoalModal(): void {
  const body = openModal(
    'Buat Target Tabungan',
    `<form id="form-goal" class="form-grid">
      <label class="field full">Nama Target<input type="text" id="g-name" required placeholder="Contoh: Laptop Baru / Dana Darurat" /></label>
      <label class="field">Target (Rp)<input type="number" id="g-target" min="1000" required placeholder="5000000" /></label>
      <label class="field">Saldo Awal (Rp)<input type="number" id="g-cur" min="0" value="0" /></label>
      <label class="field full">Target Tanggal (opsional)<input type="date" id="g-deadline" /></label>
      <button type="submit" class="primary-btn full">Buat Target</button>
    </form>`,
    '[SAVING GOAL]'
  );
  body.querySelector('#form-goal')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    await api.createGoal({
      name: (body.querySelector('#g-name') as HTMLInputElement).value.trim(),
      target_amount: Number((body.querySelector('#g-target') as HTMLInputElement).value),
      current_amount: Number((body.querySelector('#g-cur') as HTMLInputElement).value || 0),
      deadline: (body.querySelector('#g-deadline') as HTMLInputElement).value || null,
    });
    closeModal();
    showToast('Target tabungan dibuat!', 'success');
    await renderCurrentView();
  });
}

function openNoteModal(existing?: NoteItem): void {
  const body = openModal(
    existing ? 'Edit Catatan' : 'Catatan Baru',
    `<form id="form-note" class="form-grid">
      <label class="field full">Judul Catatan<input type="text" id="n-title" required value="${esc(existing?.title || '')}" placeholder="Judul catatan..." /></label>
      <label class="field">Kategori
        <select id="n-cat">
          ${['Harian', 'Belajar', 'Ide', 'Keuangan', 'Penting']
            .map((c) => `<option value="${c}" ${existing?.category === c ? 'selected' : ''}>${c}</option>`)
            .join('')}
        </select>
      </label>
      <label class="field">Aksen Warna
        <select id="n-color">
          ${['cyan', 'violet', 'blue', 'emerald', 'amber', 'rose']
            .map((c) => `<option value="${c}" ${existing?.color_accent === c ? 'selected' : ''}>${c}</option>`)
            .join('')}
        </select>
      </label>
      <label class="field full">Isi Catatan (Mendukung Markdown: **tebal**, \`kode\`, - [ ] checklist, ## heading)<textarea id="n-content" style="min-height:190px">${esc(existing?.content || '')}</textarea></label>
      <label class="field">Tags (pisahkan koma)<input type="text" id="n-tags" value="${esc(existing?.tags || '')}" placeholder="kuliah, ide, penting" /></label>
      <label class="field" style="justify-content:center">
        <span class="row" style="cursor:pointer"><input type="checkbox" id="n-pin" ${existing?.is_pinned ? 'checked' : ''} style="width:auto" /> Sematkan di atas (Pin)</span>
      </label>
      <button type="submit" class="primary-btn full">Simpan Catatan</button>
    </form>`,
    '[SHADOW GRIMOIRE]'
  );
  body.querySelector('#form-note')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const payload = {
      title: (body.querySelector('#n-title') as HTMLInputElement).value.trim(),
      content: (body.querySelector('#n-content') as HTMLTextAreaElement).value,
      category: (body.querySelector('#n-cat') as HTMLSelectElement).value,
      color_accent: (body.querySelector('#n-color') as HTMLSelectElement).value,
      tags: (body.querySelector('#n-tags') as HTMLInputElement).value.trim(),
      is_pinned: (body.querySelector('#n-pin') as HTMLInputElement).checked ? 1 : 0,
    };
    if (existing) {
      await api.updateNote(existing.id, payload);
      showToast('Catatan diperbarui!', 'success');
    } else {
      const res = await api.createNote(payload);
      announceReward(res.reward, 'Catatan tersimpan');
      announceReward(res.bonus_reward, 'FULL CLEAR BONUS!');
    }
    closeModal();
    await renderCurrentView();
  });
}

function openManualStudyModal(): void {
  const body = openModal(
    'Catat Sesi Belajar Manual',
    `<form id="form-study" class="form-grid">
      <label class="field full">Topik / Mata Pelajaran<input type="text" id="st-subj" required placeholder="Contoh: TypeScript, Kalkulus, English" /></label>
      <label class="field">Durasi (menit)<input type="number" id="st-dur" min="1" max="240" value="30" required /></label>
      <label class="field">Tanggal<input type="date" id="st-date" value="${todayISO()}" required /></label>
      <label class="field full">Catatan singkat<input type="text" id="st-note" placeholder="Apa yang dipelajari?" /></label>
      <button type="submit" class="primary-btn full">Simpan Sesi (+XP INT)</button>
    </form>`,
    '[TRAINING GROUND]'
  );
  body.querySelector('#form-study')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const res = await api.logStudySession({
      subject: (body.querySelector('#st-subj') as HTMLInputElement).value.trim(),
      duration_min: Number((body.querySelector('#st-dur') as HTMLInputElement).value || 30),
      mode: 'focus',
      session_date: (body.querySelector('#st-date') as HTMLInputElement).value,
      note: (body.querySelector('#st-note') as HTMLInputElement).value.trim(),
    });
    closeModal();
    announceReward(res.reward, 'Sesi belajar dicatat!');
    announceReward(res.bonus_reward, 'FULL CLEAR BONUS!');
    await renderCurrentView();
  });
}

function openFlashcardModal(): void {
  const body = openModal(
    'Buat Flashcard Baru',
    `<form id="form-fc" class="stack" style="gap:12px">
      <label class="field">Nama Deck<input type="text" id="fc-deck" value="Umum" required placeholder="Mis: Bahasa Inggris, Coding, Sejarah" /></label>
      <label class="field">Pertanyaan (Depan)<textarea id="fc-q" required placeholder="Tulis pertanyaan..."></textarea></label>
      <label class="field">Jawaban (Belakang)<textarea id="fc-a" required placeholder="Tulis jawaban..."></textarea></label>
      <button type="submit" class="primary-btn">Simpan Flashcard</button>
    </form>`,
    '[FLASHCARD]'
  );
  body.querySelector('#form-fc')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    await api.createFlashcard({
      deck: (body.querySelector('#fc-deck') as HTMLInputElement).value.trim() || 'Umum',
      question: (body.querySelector('#fc-q') as HTMLTextAreaElement).value.trim(),
      answer: (body.querySelector('#fc-a') as HTMLTextAreaElement).value.trim(),
    });
    closeModal();
    showToast('Flashcard ditambahkan!', 'success');
    await renderCurrentView();
  });
}

// ==================== Command Palette (Ctrl+K) ====================

function openCommandPalette(): void {
  const backdrop = document.getElementById('cmd-backdrop')!;
  const input = document.getElementById('cmd-input') as HTMLInputElement;
  backdrop.classList.remove('hidden');
  input.value = '';
  renderCmdResults('');
  setTimeout(() => input.focus(), 20);
}

function closeCommandPalette(): void {
  document.getElementById('cmd-backdrop')?.classList.add('hidden');
}

async function renderCmdResults(q: string): Promise<void> {
  const box = document.getElementById('cmd-results')!;
  const actions: Array<{ label: string; tag: string; run: () => void }> = [
    { label: 'Buka Status Window (Dashboard)', tag: 'NAV', run: () => navigate('dashboard') },
    { label: 'Buka Daily Quest', tag: 'NAV', run: () => navigate('quests') },
    { label: 'Buka Mission Log (To-Do)', tag: 'NAV', run: () => navigate('todos') },
    { label: 'Buka Keuangan (Treasury)', tag: 'NAV', run: () => navigate('finance') },
    { label: 'Buka Training Ground (Belajar)', tag: 'NAV', run: () => navigate('study') },
    { label: 'Buka Shadow Grimoire (Catatan)', tag: 'NAV', run: () => navigate('notes') },
    { label: 'Buka SYSTEM AI Chatbot', tag: 'NAV', run: () => navigate('chatbot') },
    { label: 'Isi Daily Check-up Sekarang', tag: 'ACTION', run: () => openCheckupModal() },
    { label: 'Tambah Tugas Baru', tag: 'ACTION', run: () => openTodoModal() },
    { label: 'Catat Pengeluaran Baru', tag: 'ACTION', run: () => openTransactionModal('expense') },
    { label: 'Catat Pemasukan Baru', tag: 'ACTION', run: () => openTransactionModal('income') },
    { label: 'Tulis Catatan Baru', tag: 'ACTION', run: () => openNoteModal() },
  ];

  const ql = q.toLowerCase().trim();
  const matched = ql ? actions.filter((a) => a.label.toLowerCase().includes(ql)) : actions;

  let remoteHTML = '';
  if (ql.length >= 2) {
    try {
      const r = await api.search(q);
      remoteHTML = [
        ...r.todos.map((t) => `<button class="cmd-item" data-cmd-nav="todos"><span>☰ ${esc(t.title)}</span><span class="badge">TODO</span></button>`),
        ...r.notes.map((n) => `<button class="cmd-item" data-cmd-nav="notes"><span>✦ ${esc(n.title)}</span><span class="badge">NOTE</span></button>`),
        ...r.quests.map((qs) => `<button class="cmd-item" data-cmd-nav="quests"><span>⚔ ${esc(qs.title)}</span><span class="badge">QUEST</span></button>`),
      ].join('');
    } catch {
      /* ignore */
    }
  }

  box.innerHTML =
    matched
      .map(
        (a, i) => `<button class="cmd-item" data-cmd-idx="${i}"><span>${esc(a.label)}</span><span class="badge">${a.tag}</span></button>`
      )
      .join('') + remoteHTML;

  box.querySelectorAll('[data-cmd-idx]').forEach((btn) => {
    btn.addEventListener('click', () => {
      closeCommandPalette();
      matched[Number((btn as HTMLElement).dataset.cmdIdx)]?.run();
    });
  });
  box.querySelectorAll('[data-cmd-nav]').forEach((btn) => {
    btn.addEventListener('click', () => {
      closeCommandPalette();
      navigate((btn as HTMLElement).dataset.cmdNav as ViewName);
    });
  });
}

// ==================== Floating Chat Drawer ====================

async function toggleChatDrawer(forceOpen?: boolean): Promise<void> {
  const drawer = document.getElementById('chat-drawer')!;
  const open = forceOpen !== undefined ? forceOpen : drawer.classList.contains('hidden');
  drawer.classList.toggle('hidden', !open);
  if (open) {
    const res = await api.chatHistory();
    state.chatMessages = res.messages;
    state.aiSettings = res.settings;
    (document.getElementById('drawer-ai-status') as HTMLElement).textContent = `Mode: ${res.settings.chat_provider.toUpperCase()}`;
    const box = document.getElementById('drawer-chat-messages')!;
    box.innerHTML = res.messages.slice(-20).map(renderChatMessageBubble).join('');
    bindSaveNoteFromChat();
    scrollChatBottom('drawer-chat-messages');
    (document.getElementById('drawer-chat-text') as HTMLInputElement).focus();
  }
}

// ==================== Bootstrap ====================

function bootstrap(): void {
  document.querySelectorAll('.nav-item').forEach((el) => {
    el.addEventListener('click', () => {
      const v = (el as HTMLElement).dataset.view as ViewName;
      if (v) navigate(v);
    });
  });

  document.getElementById('sidebar-open')?.addEventListener('click', () => document.getElementById('sidebar')?.classList.add('open'));
  document.getElementById('sidebar-close')?.addEventListener('click', () => document.getElementById('sidebar')?.classList.remove('open'));
  document.getElementById('modal-close')?.addEventListener('click', closeModal);
  document.getElementById('modal-backdrop')?.addEventListener('click', (e) => {
    if (e.target === e.currentTarget) closeModal();
  });
  document.getElementById('lu-close')?.addEventListener('click', () => document.getElementById('levelup-overlay')?.classList.add('hidden'));
  document.getElementById('btn-quick-checkup')?.addEventListener('click', openCheckupModal);

  document.getElementById('btn-sound-toggle')?.addEventListener('click', async () => {
    const next = !(window.DailyLevelFX?.isSoundEnabled() ?? true);
    window.DailyLevelFX?.setSoundEnabled(next);
    (document.getElementById('btn-sound-toggle') as HTMLElement).textContent = next ? '🔊' : '🔇';
    await api.updateProfile({ sound_enabled: next ? 1 : 0 });
    showToast(`Suara SYSTEM ${next ? 'aktif' : 'dimatikan'}`, 'info');
  });

  document.getElementById('fab-chat')?.addEventListener('click', () => toggleChatDrawer());
  document.getElementById('btn-drawer-close')?.addEventListener('click', () => toggleChatDrawer(false));
  document.getElementById('btn-drawer-expand')?.addEventListener('click', () => {
    toggleChatDrawer(false);
    navigate('chatbot');
  });
  document.getElementById('drawer-chat-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    const inp = document.getElementById('drawer-chat-text') as HTMLInputElement;
    const text = inp.value.trim();
    inp.value = '';
    await sendChatMessage(text, 'drawer');
  });

  document.getElementById('btn-open-cmd')?.addEventListener('click', openCommandPalette);
  document.getElementById('cmd-backdrop')?.addEventListener('click', (e) => {
    if (e.target === e.currentTarget) closeCommandPalette();
  });
  document.getElementById('cmd-input')?.addEventListener('input', (e) => {
    renderCmdResults((e.target as HTMLInputElement).value);
  });

  window.addEventListener('keydown', (e) => {
    if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') {
      e.preventDefault();
      openCommandPalette();
    } else if (e.key === 'Escape') {
      closeCommandPalette();
      closeModal();
    }
  });

  bindAuthGate();
  initApp();
}

async function initApp(): Promise<void> {
  try {
    state.auth = await api.authStatus();
    if (!state.auth.authenticated) {
      showAuthGate(state.auth.requires_setup);
      return;
    }
  } catch {
    /* let navigate surface any backend error */
  }
  await navigate('dashboard');
}

document.addEventListener('DOMContentLoaded', bootstrap);
