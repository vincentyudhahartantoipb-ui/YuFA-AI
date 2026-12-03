export type PlanType = 'Basic' | 'Max' | 'Ultra';
export type AiMode = 'earth' | 'galaxy';
export type AiLevelId = 1 | 2 | 3 | 4 | 5;
export type ThemePreference = 'system' | 'light' | 'dark';
export type AppLanguage = 'id' | 'en' | 'zh';
export type FeedbackState = 'none' | 'like' | 'dislike';
export type DeletionRequestStatus = 'pending' | 'approved' | 'rejected';

export interface DeletionRequestRecord {
  uid: string;
  email: string;
  nickname: string;
  status: DeletionRequestStatus;
  requestedAt: string;
  reviewedAt: string | null;
  reviewedBy: string | null;
}

export interface SourceLink {
  title: string;
  url: string;
}

export interface UserProfile {
  uid: string;
  email: string;
  photoURL: string;
  nickname: string;
  birthDate: string;
  gender: 'Laki-laki' | 'Perempuan' | 'Lainnya' | 'Memilih tidak menyebutkan';
  personality: string;
  themePreference: ThemePreference;
  plan: PlanType;
  planExpiresAt: string | null;
}

export type UsageCounts = Record<'1' | '2' | '3' | '4' | '5', number>;

export interface ServerAccountStatus {
  uid: string;
  email: string;
  isAdmin: boolean;
  plan: PlanType;
  planExpiresAt: string | null;
  usageToday: UsageCounts;
  limits: Record<AiLevelId, number | null>;
  resetAtIso: string;
  timezone: string;
  storageMode?: 'firestore' | 'local-fallback';
  firestoreProjectId?: string;
  firestoreDatabaseId?: string;
  deletionRequest?: DeletionRequestRecord | null;
}

export interface ChatThread {
  id: string;
  userId: string;
  title: string;
  lastMode: AiMode;
  lastLevel: AiLevelId;
  createdAtMs: number;
  updatedAtMs: number;
}

export interface ChatMessage {
  id: string;
  chatId: string;
  userId: string;
  role: 'user' | 'assistant';
  content: string;
  mode: AiMode;
  level: AiLevelId;
  feedback: FeedbackState;
  sources: SourceLink[];
  createdAtMs: number;
  updatedAtMs: number;
}

export interface AdminCodeRecord {
  code: string;
  plan: 'Max' | 'Ultra';
  durationDays: number;
  status: 'available' | 'used' | 'revoked';
  note: string;
  redeemDeadline: string | null;
  createdBy: string;
  createdAt: string;
  usedByUid: string | null;
  usedByEmail: string | null;
  usedAt: string | null;
}

export interface AdminUserSummary {
  uid: string;
  email: string;
  nickname: string;
  plan: PlanType;
  planExpiresAt: string | null;
  updatedAt?: string;
}
