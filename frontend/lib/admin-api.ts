import { adminFetch } from "./admin-client";
import { isApiError } from "./api-client";
import type {
  AIChatSettings,
  AIOverview,
  AISettings,
  AITestResult,
  AIUsageSummary,
  AnalyticsEvent,
  AnalyticsSummary,
  Conversation,
  ConversationMessage,
  ExternalItem,
  ExternalSource,
  Lead,
  PaginatedResponse,
  PersonalizationSummary,
  Profile,
  Project,
  Service,
  Site,
  Skill,
} from "./types/admin";

export type AnalyticsFilter = {
  from?: string;
  to?: string;
  source?: string;
  provider?: string;
  page?: number;
  limit?: number;
  type?: string;
};

export type BackgroundJob = {
  jobId: string;
  type: string;
  status: "running";
};

export type SyncOutcome = {
  message: string;
  itemsUpserted: number;
};

// Subset of backend jobs.Job (backend/internal/jobs/manager.go).
export type Job = {
  id: string;
  type: string;
  status: "running" | "succeeded" | "failed";
  result?: { message?: string; itemsUpserted?: number };
  error?: string;
};

const MAX_PAGE_SIZE = 100;

/** Loads a complete list. Reordering needs every record, not one page. */
async function fetchAllPages<T>(path: string): Promise<T[]> {
  const items: T[] = [];
  for (let page = 1; ; page += 1) {
    const response = await adminFetch<PaginatedResponse<T>>(`${path}&limit=${MAX_PAGE_SIZE}&page=${page}`);
    items.push(...response.items);
    if (response.items.length === 0 || items.length >= response.total) return items;
  }
}

/** Null until the profile has been saved for the first time. */
export async function fetchProfile(): Promise<Profile | null> {
  try {
    const response = await adminFetch<{ data: Profile }>("/api/admin/profile");
    return response.data;
  } catch (error) {
    if (isApiError(error) && error.status === 404) return null;
    throw error;
  }
}

export async function updateProfile(payload: Partial<Profile>): Promise<Profile> {
  const response = await adminFetch<{ data: Profile }>("/api/admin/profile", {
    method: "PUT",
    body: payload,
  });
  return response.data;
}

export async function fetchSkills(): Promise<Skill[]> {
  return fetchAllPages<Skill>("/api/admin/skills?sort=order&dir=asc");
}

export async function createSkill(payload: { name: string; order?: number | null }): Promise<Skill> {
  const response = await adminFetch<{ data: Skill }>("/api/admin/skills", {
    method: "POST",
    body: payload,
  });
  return response.data;
}

export async function updateSkill(id: string, payload: { name: string; order?: number | null }): Promise<Skill> {
  const response = await adminFetch<{ data: Skill }>(`/api/admin/skills/${id}`, {
    method: "PUT",
    body: payload,
  });
  return response.data;
}

export async function deleteSkill(id: string): Promise<void> {
  await adminFetch(`/api/admin/skills/${id}`, { method: "DELETE" });
}

export async function reorderSkills(items: { id: string; order: number }[]): Promise<void> {
  await adminFetch("/api/admin/skills/reorder", {
    method: "PATCH",
    body: items,
  });
}

export async function fetchServices(): Promise<Service[]> {
  return fetchAllPages<Service>("/api/admin/services?sort=order&dir=asc");
}

export async function createService(payload: Partial<Service>): Promise<Service> {
  const response = await adminFetch<{ data: Service }>("/api/admin/services", {
    method: "POST",
    body: payload,
  });
  return response.data;
}

export async function updateService(id: string, payload: Partial<Service>): Promise<Service> {
  const response = await adminFetch<{ data: Service }>(`/api/admin/services/${id}`, {
    method: "PUT",
    body: payload,
  });
  return response.data;
}

export async function deleteService(id: string): Promise<void> {
  await adminFetch(`/api/admin/services/${id}`, { method: "DELETE" });
}

export async function reorderServices(items: { id: string; order: number }[]): Promise<void> {
  await adminFetch("/api/admin/services/reorder", {
    method: "PATCH",
    body: items,
  });
}

export async function toggleService(id: string, isActive?: boolean): Promise<Service> {
  const body = typeof isActive === "boolean" ? { is_active: isActive } : undefined;
  const response = await adminFetch<{ data: Service }>(`/api/admin/services/${id}/toggle`, {
    method: "PATCH",
    body,
  });
  return response.data;
}

export async function fetchProjects(): Promise<Project[]> {
  return fetchAllPages<Project>("/api/admin/projects?sort=order&dir=asc");
}

export async function createProject(payload: Partial<Project>): Promise<Project> {
  const response = await adminFetch<{ data: Project }>("/api/admin/projects", {
    method: "POST",
    body: payload,
  });
  return response.data;
}

export async function updateProject(id: string, payload: Partial<Project>): Promise<Project> {
  const response = await adminFetch<{ data: Project }>(`/api/admin/projects/${id}`, {
    method: "PUT",
    body: payload,
  });
  return response.data;
}

export async function deleteProject(id: string): Promise<void> {
  await adminFetch(`/api/admin/projects/${id}`, { method: "DELETE" });
}

export async function reorderProjects(items: { id: string; order: number }[]): Promise<void> {
  await adminFetch("/api/admin/projects/reorder", {
    method: "PATCH",
    body: items,
  });
}

export async function featureProject(id: string, isFeatured: boolean): Promise<Project> {
  const response = await adminFetch<{ data: Project }>(`/api/admin/projects/${id}/feature`, {
    method: "PATCH",
    body: { is_featured: isFeatured },
  });
  return response.data;
}

export async function fetchExternalSources(): Promise<PaginatedResponse<ExternalSource>> {
  return adminFetch<PaginatedResponse<ExternalSource>>(
    "/api/admin/external/sources?limit=50&sort=name&dir=asc",
  );
}

export async function syncExternalSource(
  id: string,
): Promise<BackgroundJob | SyncOutcome> {
  const response = await adminFetch<{ data: BackgroundJob | SyncOutcome }>(
    `/api/admin/external/sources/${id}/sync`,
    { method: "POST" },
  );
  return response.data;
}

export async function fetchJob(id: string): Promise<Job> {
  const response = await adminFetch<{ data: Job }>(`/api/admin/jobs/${encodeURIComponent(id)}`);
  return response.data;
}

export type ListQuery = { q?: string; page?: number; limit?: number };

function buildQuery(params: Record<string, string | number | boolean | undefined>): string {
  const search = new URLSearchParams();
  for (const [key, value] of Object.entries(params)) {
    if (value !== undefined && value !== "") search.set(key, String(value));
  }
  const query = search.toString();
  return query ? `?${query}` : "";
}

export async function fetchExternalItems(
  params: ListQuery & { kind?: string; visible?: string } = {},
): Promise<PaginatedResponse<ExternalItem>> {
  return adminFetch(`/api/admin/external/items${buildQuery({ limit: 20, ...params })}`);
}

export async function fetchLeads(params: ListQuery = {}): Promise<PaginatedResponse<Lead>> {
  return adminFetch(`/api/admin/leads${buildQuery({ limit: 20, ...params })}`);
}

export async function deleteLead(id: string): Promise<void> {
  await adminFetch(`/api/admin/leads/${encodeURIComponent(id)}`, { method: "DELETE" });
}

export async function fetchConversations(params: ListQuery = {}): Promise<PaginatedResponse<Conversation>> {
  return adminFetch(`/api/admin/chats${buildQuery({ limit: 20, ...params })}`);
}

export async function fetchConversation(id: string): Promise<ConversationMessage[]> {
  const response = await adminFetch<{ data: ConversationMessage[] }>(`/api/admin/chats/${encodeURIComponent(id)}`);
  return response.data;
}

export async function deleteConversation(id: string): Promise<void> {
  await adminFetch(`/api/admin/chats/${encodeURIComponent(id)}`, { method: "DELETE" });
}

export async function setExternalItemVisibility(id: string, visible: boolean): Promise<ExternalItem> {
  const response = await adminFetch<{ data: ExternalItem }>(
    `/api/admin/external/items/${id}/visibility`,
    {
      method: "PATCH",
      body: { visible },
    },
  );
  return response.data;
}

export async function fetchPersonalizationSummary(): Promise<PersonalizationSummary> {
  const response = await adminFetch<{ data: PersonalizationSummary }>("/api/admin/personalization");
  return response.data;
}

export async function updatePersonalizationWeight(weight: number): Promise<number> {
  const response = await adminFetch<{ data: { weight: number } }>("/api/admin/personalization/weight", {
    method: "PATCH",
    body: { weight },
  });
  return response.data.weight;
}

export async function reindexPersonalization(): Promise<BackgroundJob> {
  const response = await adminFetch<{ data: BackgroundJob }>("/api/admin/personalization/reindex", {
    method: "POST",
  });
  return response.data;
}

export async function resetPersonalization(): Promise<void> {
  await adminFetch("/api/admin/personalization/reset", { method: "POST" });
}

export async function fetchAnalyticsSummary(params: AnalyticsFilter = {}): Promise<AnalyticsSummary> {
  const { from, to, source, provider } = params;
  const query = buildQuery({ from, to, source, provider });
  const response = await adminFetch<{ data: AnalyticsSummary }>(`/api/admin/analytics/summary${query}`);
  return response.data;
}

export async function fetchAnalyticsEvents(params: AnalyticsFilter = {}): Promise<PaginatedResponse<AnalyticsEvent>> {
  const query = buildQuery(params);
  return adminFetch<PaginatedResponse<AnalyticsEvent>>(`/api/admin/analytics/events${query}`);
}

export async function fetchAIUsage(params: AnalyticsFilter = {}): Promise<AIUsageSummary> {
  const { from, to, provider } = params;
  const response = await adminFetch<{ data: AIUsageSummary }>(`/api/admin/analytics/ai-usage${buildQuery({ from, to, provider })}`);
  return response.data;
}

export async function fetchAIOverview(): Promise<AIOverview> {
  const response = await adminFetch<{ data: AIOverview }>("/api/admin/ai/settings");
  return response.data;
}

export async function updateAISettings(settings: AISettings): Promise<AIOverview> {
  const response = await adminFetch<{ data: AIOverview }>("/api/admin/ai/settings", { method: "PUT", body: settings });
  return response.data;
}

export async function resetAISettings(): Promise<AIOverview> {
  const response = await adminFetch<{ data: AIOverview }>("/api/admin/ai/settings", { method: "DELETE" });
  return response.data;
}

export async function testAIModel(prompt: string, chat: AIChatSettings): Promise<AITestResult> {
  const response = await adminFetch<{ data: AITestResult }>("/api/admin/ai/test", { method: "POST", body: { prompt, chat } });
  return response.data;
}

export async function fetchSites(): Promise<Site[]> {
  return (await adminFetch<{ data: Site[] }>("/api/admin/tenants")).data;
}

export async function createSite(body: { name: string; domains: string[]; adminEmail: string; adminPassword: string }): Promise<Site> {
  return (await adminFetch<{ data: Site }>("/api/admin/tenants", { method: "POST", body })).data;
}

export async function updateSite(id: string, body: { name: string; domains: string[] }): Promise<Site> {
  return (await adminFetch<{ data: Site }>(`/api/admin/tenants/${id}`, { method: "PUT", body })).data;
}

export async function deleteSite(id: string): Promise<void> {
  await adminFetch(`/api/admin/tenants/${id}`, { method: "DELETE" });
}
