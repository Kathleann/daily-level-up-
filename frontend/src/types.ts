export type StatKey = 'STR' | 'INT' | 'DIS' | 'FIN' | 'VIT' | 'WIS';

export type ViewName =
  | 'dashboard'
  | 'quests'
  | 'todos'
  | 'finance'
  | 'study'
  | 'notes'
  | 'level'
  | 'chatbot'
  | 'settings';

export interface PlayerProfile {
  id: number;
  hunter_name: string;
  title: string;
  level: number;
  current_xp: number;
  total_xp: number;
  stat_points: number;
  stat_str: number;
  stat_int: number;
  stat_dis: number;
  stat_fin: number;
  stat_vit: number;
  stat_wis: number;
  streak_days: number;
  best_streak: number;
  last_active_date: string | null;
  monthly_budget: number;
  daily_study_target_min: number;
  sound_enabled: number;
  xp_to_next: number;
  xp_percent: number;
  rank: string;
  rank_name: string;
  rank_color: string;
  stats: Record<StatKey, number>;
  power_score: number;
}

export interface RewardEvent {
  xp_delta: number;
  level_up: boolean;
  old_level: number;
  new_level: number;
  rank?: { rank: string; rank_name: string; rank_color: string };
  stat_type?: string | null;
  stat_bonus?: number;
  unlocked_achievements?: Achievement[];
  profile?: PlayerProfile | null;
}

export interface DailyCheckup {
  id?: number;
  checkup_date: string;
  mood: number;
  energy: number;
  sleep_hours: number;
  water_glasses: number;
  focus_score: number;
  gratitude: string;
  reflection: string;
  xp_awarded?: number;
}

export interface QuestItem {
  id: number;
  title: string;
  description: string;
  category: string;
  stat_type: StatKey;
  target_value: number;
  unit: string;
  xp_reward: number;
  rank_label: 'E' | 'D' | 'C' | 'B' | 'A' | 'S';
  is_active: number;
  progress: number;
  completed: number;
  completed_at: string | null;
  quest_date?: string;
}

export interface TodoItem {
  id: number;
  title: string;
  description: string;
  priority: 'low' | 'medium' | 'high' | 'critical';
  category: string;
  due_date: string | null;
  completed: number;
  xp_reward: number;
  completed_at: string | null;
}

export interface TransactionItem {
  id: number;
  tx_type: 'income' | 'expense';
  amount: number;
  category: string;
  payment_method: string;
  note: string;
  tx_date: string;
}

export interface SavingGoal {
  id: number;
  name: string;
  target_amount: number;
  current_amount: number;
  deadline: string | null;
  note: string;
}

export interface FinanceData {
  month: string;
  summary: {
    balance: number;
    month_income: number;
    month_expense: number;
    month_net: number;
    monthly_budget: number;
    budget_pct: number;
    savings_rate: number;
  };
  by_category: Array<{ category: string; total: number }>;
  trend: Array<{ date: string; income: number; expense: number }>;
  transactions: TransactionItem[];
  saving_goals: SavingGoal[];
}

export interface NoteItem {
  id: number;
  title: string;
  content: string;
  category: string;
  tags: string;
  color_accent: 'cyan' | 'violet' | 'blue' | 'emerald' | 'amber' | 'rose';
  is_pinned: number;
  created_at: string;
  updated_at: string;
}

export interface StudySession {
  id: number;
  subject: string;
  mode: 'focus' | 'break' | 'review';
  duration_min: number;
  completed: number;
  note: string;
  session_date: string;
  xp_awarded: number;
}

export interface Flashcard {
  id: number;
  deck: string;
  question: string;
  answer: string;
  ease: number;
  interval_days: number;
  reviews_count: number;
  next_review_date: string;
}

export interface StudyData {
  today_min: number;
  total_min: number;
  target_min: number;
  by_subject: Array<{ subject: string; minutes: number }>;
  sessions: StudySession[];
  flashcards: Flashcard[];
  due_cards_count: number;
  decks: string[];
}

export interface Achievement {
  code: string;
  name: string;
  description: string;
  rank_tier: string;
  xp_bonus: number;
  unlocked: number;
  unlocked_at: string | null;
}

export interface XPLog {
  id: number;
  source_type: string;
  amount: number;
  stat_type: string | null;
  reason: string;
  created_at: string;
}

export interface HeatmapCell {
  date: string;
  score: number;
  level: number;
  quests_done: number;
  study_min: number;
  checkup: boolean;
}

export interface DBStatus {
  engine?: string;
  status?: string;
  database?: string;
  warning?: string;
}

export interface DashboardData {
  today: string;
  db: DBStatus;
  profile: PlayerProfile;
  checkup_today: DailyCheckup | null;
  checkup_history: DailyCheckup[];
  quests: QuestItem[];
  quests_done: number;
  quests_total: number;
  quest_bonus_claimed: boolean;
  todos: { total: number; done: number; urgent: TodoItem[] };
  finance: {
    balance: number;
    month_income: number;
    month_expense: number;
    today_expense: number;
    monthly_budget: number;
  };
  study: { today_min: number; target_min: number; due_cards: number };
  notes_count: number;
  weekly_xp: Array<{ date: string; xp: number }>;
  recent_xp_logs: XPLog[];
  heatmap: HeatmapCell[];
  ai_provider: string;
}

export interface ChatMessage {
  id: number;
  role: 'user' | 'assistant' | 'system';
  content: string;
  provider: string;
  created_at: string;
}

export interface AISettings {
  chat_provider: string;
  chat_api_base: string;
  chat_api_key?: string;
  has_api_key?: boolean;
  chat_model: string;
  chat_persona: 'system' | 'mentor' | 'casual';
  chat_include_context: string | boolean;
}

export interface AuthStatus {
  enabled: boolean;
  env_managed: boolean;
  authenticated: boolean;
  requires_setup: boolean;
  is_vercel: boolean;
}

declare global {
  interface Window {
    DailyLevelFX?: {
      setSoundEnabled(enabled: boolean): void;
      isSoundEnabled(): boolean;
      playClick(): void;
      playComplete(): void;
      playLevelUp(): void;
      playTimerDone(): void;
      playAlert(): void;
    };
  }
}
