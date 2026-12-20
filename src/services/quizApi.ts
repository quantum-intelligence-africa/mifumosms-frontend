// Typed client for the SENDA Knowledge Challenge admin API (senda_voice backend, mounted at /api/quiz/).
// Thin wrapper over the shared `voiceApi` (same base URL, auth and refresh handling) — see services/voiceApi.ts.
import { voiceApi } from '@/services/voiceApi';
import type { ApiResponse } from '@/lib/api';

export type Lang = 'sw' | 'en';
export type Difficulty = 'medium' | 'hard' | 'advanced';
export type QuestionStatus = 'draft' | 'pending_review' | 'approved' | 'disabled' | 'rejected';
export type ConfigStatus = 'draft' | 'published' | 'paused' | 'archived';
export type RewardStatus = 'pending' | 'approved' | 'rejected' | 'paid' | 'failed';

export interface Paginated<T> {
  count: number;
  next: string | null;
  previous: string | null;
  results: T[];
}

export interface QuizConfig {
  id: string;
  name: string;
  status: ConfigStatus;
  voice_account: string | null;
  languages: string[];
  default_language: Lang;
  greeting_sw: string;
  greeting_en: string;
  rules_intro_sw: string;
  rules_intro_en: string;
  personality: string;
  tts_model: string;
  tts_voice_sw: string;
  tts_voice_en: string;
  stt_model: string;
  llm_model: string;
  grading_model: string;
  speaking_speed: number;
  questions_per_session: number;
  min_call_seconds: number;
  max_call_seconds: number;
  pct_medium: number;
  pct_hard: number;
  pct_advanced: number;
  adaptive_difficulty: boolean;
  marks_per_question: number;
  partial_credit: boolean;
  passing_score: number;
  max_attempts_per_participant_per_day: number;
  max_participants_per_day: number;
  repeat_question_cooldown_days: number;
  max_concurrent_calls: number;
  operating_hours: Record<string, unknown>;
  closed_message_sw: string;
  closed_message_en: string;
  record_calls: boolean;
  require_consent: boolean;
  recording_notice_sw: string;
  recording_notice_en: string;
  retention_days: number;
  rewards_enabled: boolean;
  require_reward_approval: boolean;
  version: number;
  published_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface QuizCategory {
  id: string;
  key: string;
  name: string;
  name_sw: string;
  description: string;
  enabled: boolean;
  question_count: number | null;
}

export interface QuizQuestion {
  id: string;
  category: string;
  category_key: string;
  difficulty: Difficulty;
  text_sw: string;
  text_en: string;
  correct_answer_sw: string;
  correct_answer_en: string;
  acceptable_answers: Array<{ lang?: string; text: string }>;
  key_points: string[];
  explanation_sw: string;
  explanation_en: string;
  source: 'manual' | 'ai_generated';
  status: QuestionStatus;
  grounding: Record<string, unknown>;
  generated_by_model: string;
  reviewed_at: string | null;
  disabled_reason: string;
  times_asked: number;
  times_correct: number;
  accuracy: number | null;
  created_at: string;
  updated_at: string;
}

export type GenerationStatus = 'queued' | 'running' | 'done' | 'failed';

export interface QuizGenerationJob {
  job: string;
  status: GenerationStatus;
  created: number;
  skipped: number;
  used_web: boolean;
  target: number;
  auto_approve: boolean;
  error: string;
  detail?: string;
  category_name?: string;
  created_at?: string;
}

export interface QuizGenerationProvider {
  id: string;
  name: string;
  provider_type: 'openai' | 'huggingface' | 'anthropic';
  model: string;
}

export interface QuizParticipant {
  id: string;
  phone_number: string;
  name: string;
  preferred_language: string;
  total_calls: number;
  total_questions: number;
  total_correct: number;
  best_score_pct: number;
  accuracy: number | null;
  last_played_at: string | null;
  blocked: boolean;
  blocked_reason: string;
}

export interface QuizResponse {
  id: string;
  order: number;
  language: string;
  difficulty: string;
  question_text: string;
  correct_answer: string;
  spoken_answer: string;
  evaluation: string;
  marks_awarded: number;
  marks_possible: number;
  evaluation_explanation: string;
  grader_model: string;
  asked_at: string | null;
  answered_at: string | null;
}

export interface QuizSession {
  id: string;
  participant_phone: string;
  language: string;
  status: string;
  questions_asked: number;
  correct_count: number;
  score_pct: number;
  performance_level: string;
  passed: boolean;
  reward_tier_key: string;
  reward_status: string;
  duration_seconds: number;
  created_at: string;
  ended_at: string | null;
}

export interface QuizSessionDetail extends QuizSession {
  call_id: string;
  total_marks: number;
  max_marks: number;
  partial_count: number;
  consent_status: string;
  disconnect_reason: string;
  started_at: string | null;
  config_snapshot: Record<string, unknown>;
  has_recording: boolean;
  responses: QuizResponse[];
}

export interface RewardTier {
  id: string;
  config: string | null;
  key: string;
  name: string;
  min_score_pct: number;
  max_score_pct: number;
  reward_type: string;
  value_amount: string | null;
  currency: string;
  description: string;
  daily_limit: number;
  monthly_limit: number;
  total_limit: number;
  enabled: boolean;
}

export interface RewardClaim {
  id: string;
  reference: string;
  session: string | null;
  participant: string | null;
  participant_phone: string;
  tier: string | null;
  tier_name: string;
  score_pct: number;
  reward_type: string;
  value_amount: string | null;
  currency: string;
  status: RewardStatus;
  approved_at: string | null;
  paid_at: string | null;
  payment_method: string;
  payment_ref: string;
  notes: string;
  notified_at: string | null;
  fraud_flags: string[];
  created_at: string;
  updated_at: string;
}

export interface QuizDashboard {
  sessions_total: number;
  sessions_today: number;
  completed_total: number;
  participants_total: number;
  participants_blocked: number;
  avg_score_pct: number;
  questions_by_status: Record<string, number>;
  questions_approved: number;
  questions_pending: number;
  rewards_pending: number;
  rewards_approved: number;
  rewards_paid: number;
  recent_sessions: QuizSession[];
}

const B = '/quiz';
const qs = (params: Record<string, string | undefined>) => {
  const p = Object.entries(params).filter(([, v]) => v !== undefined && v !== '') as [string, string][];
  return p.length ? `?${new URLSearchParams(p).toString()}` : '';
};

export const quizApi = {
  dashboard: () => voiceApi.get<QuizDashboard>(`${B}/dashboard/`),

  // configs
  listConfigs: () => voiceApi.get<Paginated<QuizConfig>>(`${B}/configs/`),
  getConfig: (id: string) => voiceApi.get<QuizConfig>(`${B}/configs/${id}/`),
  createConfig: (body: Partial<QuizConfig>) => voiceApi.post<QuizConfig>(`${B}/configs/`, body),
  updateConfig: (id: string, body: Partial<QuizConfig>) => voiceApi.patch<QuizConfig>(`${B}/configs/${id}/`, body),
  configAction: (id: string, action: 'publish' | 'pause' | 'archive') =>
    voiceApi.post<QuizConfig>(`${B}/configs/${id}/${action}/`, {}),
  setNumber: (id: string, enabled: boolean) =>
    voiceApi.post<{ enabled: boolean; number: string; warning?: string }>(`${B}/configs/${id}/number/`, { enabled }),

  // categories
  listCategories: () => voiceApi.get<Paginated<QuizCategory>>(`${B}/categories/`),
  createCategory: (body: Partial<QuizCategory>) => voiceApi.post<QuizCategory>(`${B}/categories/`, body),
  updateCategory: (id: string, body: Partial<QuizCategory>) => voiceApi.patch<QuizCategory>(`${B}/categories/${id}/`, body),
  deleteCategory: (id: string) => voiceApi.delete(`${B}/categories/${id}/`),

  // questions
  listQuestions: (filters: { status?: string; difficulty?: string; category?: string; source?: string; q?: string; page?: number; page_size?: number } = {}) => {
    const { page, page_size, ...rest } = filters;
    return voiceApi.get<Paginated<QuizQuestion>>(`${B}/questions/${qs({
      ...rest, page: page ? String(page) : undefined, page_size: page_size ? String(page_size) : undefined })}`);
  },
  createQuestion: (body: Partial<QuizQuestion>) => voiceApi.post<QuizQuestion>(`${B}/questions/`, body),
  updateQuestion: (id: string, body: Partial<QuizQuestion>) => voiceApi.patch<QuizQuestion>(`${B}/questions/${id}/`, body),
  deleteQuestion: (id: string) => voiceApi.delete(`${B}/questions/${id}/`),
  // Delete many at once: either the selected rows ({ ids }) or every question matching the current filters ({ all: true, ...filters }).
  bulkDeleteQuestions: (body: { ids?: string[]; all?: boolean; status?: string; difficulty?: string; category?: string; source?: string; q?: string }) =>
    voiceApi.post<{ deleted: number }>(`${B}/questions/bulk-delete/`, body),
  reviewQuestion: (id: string, action: 'approve' | 'reject' | 'disable' | 'pending', reason?: string) =>
    voiceApi.post<QuizQuestion>(`${B}/questions/${id}/review/`, { action, reason }),
  generateQuestions: (body: { category?: string; difficulty?: string; count?: number; target?: number; auto_approve?: boolean; topic?: string; use_web?: boolean; language?: string; provider_id?: string }) =>
    voiceApi.post<QuizGenerationJob>(`${B}/questions/generate/`, body),
  listGenerationProviders: () => voiceApi.get<QuizGenerationProvider[]>(`${B}/questions/generation-providers/`),
  generationStatus: (jobId: string) =>
    voiceApi.get<QuizGenerationJob>(`${B}/questions/generate/${jobId}/`),
  // Recent generation jobs (newest first) — lets the UI resume showing an in-flight background run after a reload.
  listGenerationJobs: () => voiceApi.get<QuizGenerationJob[]>(`${B}/questions/generate/`),

  // participants
  listParticipants: (filters: { blocked?: string; q?: string } = {}) =>
    voiceApi.get<Paginated<QuizParticipant>>(`${B}/participants/${qs(filters)}`),
  updateParticipant: (id: string, body: Partial<QuizParticipant>) =>
    voiceApi.patch<QuizParticipant>(`${B}/participants/${id}/`, body),

  // sessions
  listSessions: (filters: { status?: string; reward_status?: string; participant?: string; from?: string; to?: string } = {}) =>
    voiceApi.get<Paginated<QuizSession>>(`${B}/sessions/${qs(filters)}`),
  getSession: (id: string) => voiceApi.get<QuizSessionDetail>(`${B}/sessions/${id}/`),
  recordingAccess: (id: string, action: 'listen' | 'download' | 'transcript') =>
    voiceApi.post<{ recording_id: string; recording_url: string; transcript: QuizResponse[] }>(
      `${B}/sessions/${id}/recording-access/`, { action }),

  // reward tiers
  listRewardTiers: (configId?: string) => voiceApi.get<Paginated<RewardTier>>(`${B}/reward-tiers/${qs({ config: configId })}`),
  createRewardTier: (body: Partial<RewardTier>) => voiceApi.post<RewardTier>(`${B}/reward-tiers/`, body),
  updateRewardTier: (id: string, body: Partial<RewardTier>) => voiceApi.patch<RewardTier>(`${B}/reward-tiers/${id}/`, body),
  deleteRewardTier: (id: string) => voiceApi.delete(`${B}/reward-tiers/${id}/`),

  // reward claims
  listRewards: (status?: string) => voiceApi.get<Paginated<RewardClaim>>(`${B}/rewards/${qs({ status })}`),
  rewardAction: (id: string, action: 'approve' | 'reject' | 'pay' | 'notify', body: Record<string, unknown> = {}) =>
    voiceApi.post<RewardClaim & { notified?: boolean; notify_reason?: string }>(`${B}/rewards/${id}/${action}/`, body),
};

/** Unwrap a paginated list response into just the rows (empty on failure). */
export function rows<T>(res: ApiResponse<Paginated<T>>): T[] {
  return res.success && res.data ? res.data.results : [];
}
