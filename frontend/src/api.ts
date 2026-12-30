import type {
  AISettings,
  Achievement,
  AuthStatus,
  ChatMessage,
  DailyCheckup,
  DashboardData,
  FinanceData,
  Flashcard,
  NoteItem,
  PlayerProfile,
  QuestItem,
  RewardEvent,
  SavingGoal,
  StatKey,
  StudyData,
  StudySession,
  TodoItem,
  TransactionItem,
  XPLog,
} from './types.js';

let onUnauthorizedHandler: ((requiresSetup: boolean) => void) | null = null;

export function setUnauthorizedHandler(fn: (requiresSetup: boolean) => void): void {
  onUnauthorizedHandler = fn;
}

async function request<T>(url: string, options?: RequestInit): Promise<T> {
  const res = await fetch(url, {
    credentials: 'same-origin',
    headers: { 'Content-Type': 'application/json', ...(options?.headers || {}) },
    ...options,
  });
  if (!res.ok) {
    let msg = `HTTP ${res.status}`;
    let requiresSetup = false;
    try {
      const err = await res.json();
      msg = err.detail || err.error || err.message || msg;
      requiresSetup = Boolean(err.requires_setup);
    } catch {
      /* ignore */
    }
    if (res.status === 401 && !url.startsWith('/api/auth/') && onUnauthorizedHandler) {
      onUnauthorizedHandler(requiresSetup);
    }
    throw new Error(msg);
  }
  return (await res.json()) as T;
}

export const api = {
  authStatus: () => request<AuthStatus>('/api/auth/status'),
  authSetup: (password: string) =>
    request<{ ok: boolean; status: AuthStatus }>('/api/auth/setup', {
      method: 'POST',
      body: JSON.stringify({ password }),
    }),
  authLogin: (password: string) =>
    request<{ ok: boolean; status: AuthStatus }>('/api/auth/login', {
      method: 'POST',
      body: JSON.stringify({ password }),
    }),
  authLogout: () => request<{ ok: boolean }>('/api/auth/logout', { method: 'POST' }),
  authChangePassword: (new_password: string, current_password?: string) =>
    request<{ ok: boolean; status: AuthStatus }>('/api/auth/change-password', {
      method: 'POST',
      body: JSON.stringify({ current_password, new_password }),
    }),
  authDisable: (current_password: string) =>
    request<{ ok: boolean; status: AuthStatus }>('/api/auth/disable', {
      method: 'POST',
      body: JSON.stringify({ current_password }),
    }),

  dashboard: () => request<DashboardData>('/api/dashboard'),

  updateProfile: (body: Partial<Pick<PlayerProfile, 'hunter_name' | 'title' | 'monthly_budget' | 'daily_study_target_min' | 'sound_enabled'>>) =>
    request<PlayerProfile>('/api/profile', { method: 'PUT', body: JSON.stringify(body) }),

  allocateStat: (stat: StatKey, points = 1) =>
    request<PlayerProfile>('/api/profile/allocate-stat', {
      method: 'POST',
      body: JSON.stringify({ stat, points }),
    }),

  progression: () =>
    request<{ profile: PlayerProfile; achievements: Achievement[]; xp_logs: XPLog[] }>('/api/progression'),

  saveCheckup: (body: Omit<DailyCheckup, 'id' | 'xp_awarded'>) =>
    request<{ checkup: DailyCheckup; reward: RewardEvent | null }>('/api/checkup', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  quests: () =>
    request<{ quest_date: string; quests: QuestItem[]; done: number; total: number; bonus_claimed: boolean }>(
      '/api/quests'
    ),

  createQuestTemplate: (body: Record<string, unknown>) =>
    request<QuestItem>('/api/quests/templates', { method: 'POST', body: JSON.stringify(body) }),

  updateQuestTemplate: (id: number, body: Record<string, unknown>) =>
    request<QuestItem>(`/api/quests/templates/${id}`, { method: 'PUT', body: JSON.stringify(body) }),

  deleteQuestTemplate: (id: number) =>
    request<{ deleted: boolean }>(`/api/quests/templates/${id}`, { method: 'DELETE' }),

  questProgress: (id: number, body: { delta?: number; progress?: number; completed?: boolean }) =>
    request<{ quest: QuestItem; reward: RewardEvent | null; bonus_reward: RewardEvent | null }>(
      `/api/quests/${id}/progress`,
      { method: 'POST', body: JSON.stringify(body) }
    ),

  todos: (params: { status?: string; priority?: string; category?: string; q?: string } = {}) => {
    const qs = new URLSearchParams();
    if (params.status) qs.set('status', params.status);
    if (params.priority) qs.set('priority', params.priority);
    if (params.category) qs.set('category', params.category);
    if (params.q) qs.set('q', params.q);
    return request<{ items: TodoItem[] }>(`/api/todos?${qs.toString()}`);
  },

  createTodo: (body: Record<string, unknown>) =>
    request<TodoItem>('/api/todos', { method: 'POST', body: JSON.stringify(body) }),

  updateTodo: (id: number, body: Record<string, unknown>) =>
    request<{ todo: TodoItem; reward: RewardEvent | null; bonus_reward: RewardEvent | null }>(
      `/api/todos/${id}`,
      { method: 'PUT', body: JSON.stringify(body) }
    ),

  deleteTodo: (id: number) =>
    request<{ deleted: boolean }>(`/api/todos/${id}`, { method: 'DELETE' }),

  finance: (params: { month?: string; tx_type?: string; q?: string } = {}) => {
    const qs = new URLSearchParams();
    if (params.month) qs.set('month', params.month);
    if (params.tx_type) qs.set('tx_type', params.tx_type);
    if (params.q) qs.set('q', params.q);
    return request<FinanceData>(`/api/finance?${qs.toString()}`);
  },

  createTransaction: (body: Record<string, unknown>) =>
    request<{ transaction: TransactionItem; reward: RewardEvent | null; bonus_reward: RewardEvent | null }>(
      '/api/finance/transactions',
      { method: 'POST', body: JSON.stringify(body) }
    ),

  deleteTransaction: (id: number) =>
    request<{ deleted: boolean }>(`/api/finance/transactions/${id}`, { method: 'DELETE' }),

  createGoal: (body: Record<string, unknown>) =>
    request<SavingGoal>('/api/finance/goals', { method: 'POST', body: JSON.stringify(body) }),

  depositGoal: (id: number, amount: number) =>
    request<{ goal: SavingGoal; reward: RewardEvent | null }>(`/api/finance/goals/${id}/deposit`, {
      method: 'POST',
      body: JSON.stringify({ amount }),
    }),

  deleteGoal: (id: number) =>
    request<{ deleted: boolean }>(`/api/finance/goals/${id}`, { method: 'DELETE' }),

  notes: (params: { category?: string; q?: string } = {}) => {
    const qs = new URLSearchParams();
    if (params.category) qs.set('category', params.category);
    if (params.q) qs.set('q', params.q);
    return request<{ items: NoteItem[] }>(`/api/notes?${qs.toString()}`);
  },

  createNote: (body: Record<string, unknown>) =>
    request<{ note: NoteItem; reward: RewardEvent | null; bonus_reward: RewardEvent | null }>('/api/notes', {
      method: 'POST',
      body: JSON.stringify(body),
    }),

  updateNote: (id: number, body: Record<string, unknown>) =>
    request<NoteItem>(`/api/notes/${id}`, { method: 'PUT', body: JSON.stringify(body) }),

  deleteNote: (id: number) =>
    request<{ deleted: boolean }>(`/api/notes/${id}`, { method: 'DELETE' }),

  study: () => request<StudyData>('/api/study'),

  logStudySession: (body: Record<string, unknown>) =>
    request<{ session: StudySession; reward: RewardEvent | null; bonus_reward: RewardEvent | null }>(
      '/api/study/sessions',
      { method: 'POST', body: JSON.stringify(body) }
    ),

  deleteStudySession: (id: number) =>
    request<{ deleted: boolean }>(`/api/study/sessions/${id}`, { method: 'DELETE' }),

  createFlashcard: (body: { deck: string; question: string; answer: string }) =>
    request<Flashcard>('/api/study/flashcards', { method: 'POST', body: JSON.stringify(body) }),

  reviewFlashcard: (id: number, rating: 'again' | 'good' | 'easy') =>
    request<{ card: Flashcard; reward: RewardEvent | null }>(`/api/study/flashcards/${id}/review`, {
      method: 'POST',
      body: JSON.stringify({ rating }),
    }),

  deleteFlashcard: (id: number) =>
    request<{ deleted: boolean }>(`/api/study/flashcards/${id}`, { method: 'DELETE' }),

  chatHistory: () =>
    request<{ messages: ChatMessage[]; settings: AISettings }>('/api/chat/history'),

  chatSend: (message: string) =>
    request<{ user_message: ChatMessage; assistant_message: ChatMessage; meta: Record<string, unknown> }>(
      '/api/chat/send',
      { method: 'POST', body: JSON.stringify({ message }) }
    ),

  chatClear: () =>
    request<{ cleared: boolean }>('/api/chat/clear', { method: 'DELETE' }),

  saveAISettings: (body: AISettings) =>
    request<AISettings>('/api/chat/settings', { method: 'PUT', body: JSON.stringify(body) }),

  testAIConnection: () =>
    request<{ ok: boolean; provider?: string; message?: string; error?: string }>('/api/chat/test', {
      method: 'POST',
    }),

  search: (q: string) =>
    request<{
      todos: Array<{ id: number; title: string; priority: string; completed: number }>;
      notes: Array<{ id: number; title: string; category: string }>;
      quests: Array<{ id: number; title: string; stat_type: string; xp_reward: number }>;
      flashcards: Array<{ id: number; deck: string; question: string }>;
    }>(`/api/search?q=${encodeURIComponent(q)}`),
};
