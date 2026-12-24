export type Profile = {
  id: string;
  name: string;
  title: string;
  bio: string;
  email: string;
  phone: string;
  location: string;
  avatar_url: string;
  updated_at?: string;
};

export type Skill = {
  id: string;
  name: string;
  order: number;
};

/** An owner with their own domain in this installation. */
export type Site = {
  id: string;
  name: string;
  domains: string[];
  /** Email addresses of the accounts that manage it. */
  admins: string[];
  isDefault: boolean;
  createdAt: string;
};

export type Service = {
  id: string;
  name: string;
  description: string;
  price_min: number | null;
  price_max: number | null;
  currency: string;
  duration_label: string;
  is_active: boolean;
  order: number;
};

export type Project = {
  id: string;
  title: string;
  description: string;
  tech_stack: string[];
  image_url: string;
  project_url: string;
  category: string;
  duration_label: string;
  price_label: string;
  budget_label: string;
  order: number;
  is_featured: boolean;
};

export type ExternalSource = {
  id: string;
  name: string;
  baseUrl: string;
  sourceType: string;
  enabled: boolean;
  lastSyncedAt?: string;
  lastModified?: string;
};

export type ExternalItem = {
  id: string;
  sourceName: string;
  kind: string;
  title: string;
  summary?: string;
  url: string;
  visible: boolean;
  publishedAt?: string;
  metadata: Record<string, unknown>;
};

export type PaginatedResponse<T> = {
  items: T[];
  page: number;
  limit: number;
  total: number;
};

export type Lead = {
  id: string;
  name: string;
  email: string;
  message: string;
  source: string;
  createdAt: string;
};

export type Conversation = {
  id: string;
  title: string;
  messageCount: number;
  createdAt: string;
  updatedAt: string;
};

export type ConversationMessage = {
  id: string;
  chatId: string;
  userInput: string;
  responseText: string;
  model: string;
  createdAt: string;
};

export type AnalyticsProviderSnapshot = {
  totalChats: number;
  avgResponseTime: number;
  successRate: number;
};

export type AnalyticsDailyPoint = {
  date: string;
  totalChats: number;
  avgResponseTime: number;
  successRate: number;
  conversions: number;
};

export type AnalyticsSummary = {
  /** False when the API is not recording events. */
  enabled: boolean;
  rangeStart: string;
  rangeEnd: string;
  totalChats: number;
  avgResponseTime: number;
  successRate: number;
  uniqueUsers: number;
  uniqueSessions?: number;
  conversions: number;
  providerBreakdown: Record<string, AnalyticsProviderSnapshot>;
  daily: AnalyticsDailyPoint[];
};

export type AnalyticsEvent = {
  id: string;
  timestamp: string;
  eventType: string;
  source: string;
  provider: string;
  durationMs: number;
  success: boolean;
  userAgent?: string;
  metadata: Record<string, unknown>;
};

export type AIEffort = "" | "none" | "low" | "medium" | "high";

export type AIChatSettings = {
  provider: string;
  model: string;
  /** Asked in this order when the provider above fails. */
  fallbacks: string[];
  /** Null for the model's own default. */
  temperature: number | null;
  maxTokens: number;
  effort: AIEffort;
};

export type AISettings = {
  chat: AIChatSettings;
  embeddings: { provider: string; model: string };
};

export type AIProviderInfo = {
  name: string;
  configured: boolean;
  /** Environment variable that makes the provider available. */
  setting: string;
  /** Default models; empty for what the provider cannot do. */
  chatModel: string;
  embeddingModel: string;
};

export type AIOverview = {
  settings: AISettings;
  providers: AIProviderInfo[];
  /** Null while the environment variables apply. */
  updatedAt: string | null;
  /** Whether embeddings are used at all. */
  personalization: boolean;
};

export type AITestResult = {
  provider: string;
  model: string;
  answer: string;
  finishReason: string;
  latencyMs: number;
  promptTokens: number;
  completionTokens: number;
  thoughtTokens: number;
  /** Null when the price of the model is unknown. */
  costUsd: number | null;
};

export type AIUsageTotals = {
  calls: number;
  failed: number;
  promptTokens: number;
  cachedTokens: number;
  completionTokens: number;
  thoughtTokens: number;
  costUsd: number;
  /** Calls whose price is unknown; costUsd leaves them out. */
  unpriced: number;
};

export type AIUsageSummary = {
  rangeStart: string;
  rangeEnd: string;
  totals: AIUsageTotals;
  models: (AIUsageTotals & { provider: string; model: string; task: "chat" | "embedding" | "test" })[];
  daily: (AIUsageTotals & { date: string; provider: string })[];
};

export type PersonalizationSummary = {
  enabled: boolean;
  provider: string;
  model: string;
  dimension: number;
  /** The selected model has not processed the knowledge base yet. */
  needsReindex: boolean;
  count: number;
  weight: number;
  lastReindexedAt?: string;
  lastResetAt?: string;
};
