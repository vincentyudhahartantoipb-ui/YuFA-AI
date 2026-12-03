export type PlanType = 'Basic' | 'Max' | 'Ultra';
export type AiMode = 'earth' | 'galaxy';
export type AiLevelId = 1 | 2 | 3 | 4 | 5;
export type ThemePreference = 'system' | 'light' | 'dark';
export type AppLanguage = 'id' | 'en' | 'zh';
export type FeedbackState = 'none' | 'like' | 'dislike';
export type DeletionRequestStatus = 'pending' | 'approved' | 'rejected';
export type BanSource = 'system' | 'admin';

export interface BanInfo {
  bannedUntil: string;
  banReason: string;
  banSource: BanSource;
  warningCount?: number;
}
export type AdaptationLevel = 'light' | 'medium' | 'deep';
export type AdaptationStyle =
  | 'balanced'
  | 'empathetic'
  | 'concise'
  | 'analytical'
  | 'creative';

export interface ChatAdaptationSettings {
  enabled: boolean;
  level: AdaptationLevel;
  style: AdaptationStyle;
  focus: string;
  learnFromChat: boolean;
}

export interface MemoryItem {
  id: string;
  text: string;
  sensitive: boolean;
  updatedAt: string;
}

export interface ReflectionSummary {
  summary: string;
  topTopics: string[];
  updatedAt: string | null;
  windowDays: number;
}

export interface RestReminderSettings {
  enabled: boolean;
  intervalMinutes: number;
  dailyTime: string;
  note: string;
}

export interface ChatProject {
  id: string;
  name: string;
  createdAt: string;
  updatedAt: string;
}

export interface PlanPriceEntry {
  plan: 'Max' | 'Ultra';
  label: string;
  durationDays: number;
  basePriceIdr: number;
  discountPercent: number;
  visible: boolean;
  note: string;
}

export interface PlanPricingConfig {
  comingSoon: boolean;
  plans: Record<'Max' | 'Ultra', PlanPriceEntry>;
  updatedAt: string;
}

export interface VoucherCodeRecord {
  code: string;
  discountPercent: number;
  applicablePlan: 'all' | 'Max' | 'Ultra';
  active: boolean;
  note: string;
  createdAt: string;
}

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
  fullName?: string;
  birthDate: string;
  gender: 'Laki-laki' | 'Perempuan' | 'Lainnya' | 'Memilih tidak menyebutkan';
  personality: string;
  themePreference: ThemePreference;
  adaptationEnabled?: boolean;
  adaptationLevel?: AdaptationLevel;
  adaptationStyle?: AdaptationStyle;
  adaptationFocus?: string;
  learnFromChat?: boolean;
  memoryEnabled?: boolean;
  sensitiveMemoryEnabled?: boolean;
  hapticEnabled?: boolean;
  reminders?: RestReminderSettings;
  policyAcceptedAt?: string | null;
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
  planCancelledPendingExpiry?: boolean;
  planCancelledAt?: string | null;
  fullName?: string;
  photoURL?: string;
  themePreference?: ThemePreference;
  adaptationEnabled?: boolean;
  adaptationLevel?: AdaptationLevel;
  adaptationStyle?: AdaptationStyle;
  adaptationFocus?: string;
  learnFromChat?: boolean;
  memoryEnabled?: boolean;
  sensitiveMemoryEnabled?: boolean;
  hapticEnabled?: boolean;
  memories?: MemoryItem[];
  reflection30d?: ReflectionSummary;
  reminders?: RestReminderSettings;
  chatLockEnabled?: boolean;
  policyAcceptedAt?: string | null;
  projects?: ChatProject[];
  chatProjectMap?: Record<string, string>;
  warningCount?: number;
  bannedUntil?: string | null;
  banReason?: string | null;
  banSource?: BanSource | null;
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
  isAdmin?: boolean;
  nickname: string;
  fullName?: string;
  plan: PlanType;
  planExpiresAt: string | null;
  planCancelledPendingExpiry?: boolean;
  warningCount?: number;
  bannedUntil?: string | null;
  banReason?: string | null;
  banSource?: BanSource | null;
  updatedAt?: string;
}
