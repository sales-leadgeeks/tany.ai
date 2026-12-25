import { readFileSync } from "node:fs";
import path from "node:path";

import { beforeEach, describe, expect, it, vi } from "vitest";

import * as api from "./admin-api";
import { adminFetch } from "./admin-client";
import { ApiError } from "./api-client";

vi.mock("./admin-client", () => ({ adminFetch: vi.fn() }));
const request = vi.mocked(adminFetch);

/** "GET /api/admin/skills/{id}" for every operation the API documents. */
function documentedOperations(): Set<string> {
  const operations = new Set<string>();
  let route = "";
  for (const line of readFileSync(path.resolve(__dirname, "../../docs/openapi.yaml"), "utf8").split("\n")) {
    route = /^ {2}(\/\S*):$/.exec(line)?.[1] ?? route;
    const method = /^ {4}(get|post|put|patch|delete):$/.exec(line)?.[1];
    if (method) operations.add(`${method.toUpperCase()} ${route}`);
  }
  return operations;
}

const ID = "an-id";
const CALLS: { [Name in keyof typeof api]: Parameters<(typeof api)[Name]> } = {
  fetchProfile: [],
  updateProfile: [{ name: "A" }],
  fetchSkills: [],
  createSkill: [{ name: "Go" }],
  updateSkill: [ID, { name: "Go" }],
  deleteSkill: [ID],
  reorderSkills: [[{ id: ID, order: 0 }]],
  fetchServices: [],
  createService: [{ name: "A" }],
  updateService: [ID, { name: "A" }],
  deleteService: [ID],
  reorderServices: [[{ id: ID, order: 0 }]],
  toggleService: [ID, false],
  fetchProjects: [],
  createProject: [{ title: "A" }],
  updateProject: [ID, { title: "A" }],
  deleteProject: [ID],
  reorderProjects: [[{ id: ID, order: 0 }]],
  featureProject: [ID, true],
  fetchExternalSources: [],
  syncExternalSource: [ID],
  fetchJob: [ID],
  fetchExternalItems: [{ kind: "post" }],
  setExternalItemVisibility: [ID, true],
  fetchLeads: [{ q: "sari" }],
  deleteLead: [ID],
  fetchConversations: [{ page: 2 }],
  fetchConversation: [ID],
  deleteConversation: [ID],
  fetchPersonalizationSummary: [],
  updatePersonalizationWeight: [0.4],
  reindexPersonalization: [],
  resetPersonalization: [],
  fetchAnalyticsSummary: [{ from: "2026-01-01" }],
  fetchAnalyticsEvents: [{ type: "lead" }],
  fetchAIUsage: [{ provider: "openai" }],
  fetchAIOverview: [],
  updateAISettings: [{} as never],
  resetAISettings: [],
  testAIModel: ["Halo", {} as never],
  fetchSites: [],
  createSite: [{ name: "A", domains: [], adminEmail: "a@example.com", adminPassword: "x" }],
  updateSite: [ID, { name: "A", domains: [] }],
  deleteSite: [ID],
};

beforeEach(() => {
  request.mockReset();
  request.mockResolvedValue({ data: { weight: 0.4 }, items: [], total: 0 });
});

describe("the admin API client", () => {
  const documented = documentedOperations();

  it("knows the documented operations", () => {
    expect(documented.size).toBeGreaterThan(50);
    expect(Object.keys(CALLS).toSorted()).toEqual(Object.keys(api).toSorted());
  });

  it.each(Object.keys(CALLS) as (keyof typeof api)[])("%s calls an operation that exists", async (name) => {
    await (api[name] as (...args: unknown[]) => Promise<unknown>)(...CALLS[name]);
    const [url, init] = request.mock.calls[0];
    const operation = `${init?.method ?? "GET"} ${url.split("?")[0].replace(ID, "{id}")}`;
    expect(documented).toContain(operation);
  });

  it("loads every page of a list, because the panel sorts all of it", async () => {
    const page = (first: number, count: number) => ({ items: Array.from({ length: count }, (_, i) => ({ id: String(first + i) })), total: 120 });
    request.mockResolvedValueOnce(page(0, 100)).mockResolvedValueOnce(page(100, 20));
    expect(await api.fetchSkills()).toHaveLength(120);
    expect(request.mock.calls.map(([url]) => url)).toEqual([
      "/api/admin/skills?sort=order&dir=asc&limit=100&page=1",
      "/api/admin/skills?sort=order&dir=asc&limit=100&page=2",
    ]);
  });

  it("stops when a list shrinks while it loads", async () => {
    request.mockResolvedValueOnce({ items: [{ id: "1" }], total: 2 }).mockResolvedValueOnce({ items: [], total: 2 });
    expect(await api.fetchServices()).toHaveLength(1);
  });

  it("treats a missing profile as a new site, and other failures as failures", async () => {
    request.mockRejectedValueOnce(new ApiError("not found", 404));
    expect(await api.fetchProfile()).toBeNull();
    request.mockRejectedValueOnce(new ApiError("broken", 500));
    await expect(api.fetchProfile()).rejects.toThrow("broken");
  });

  it("escapes what a visitor or an address can choose", async () => {
    await api.fetchLeads({ q: "a&limit=1000#x", page: undefined });
    await api.deleteLead("../skills/1");
    expect(request.mock.calls.map(([url]) => url)).toEqual([
      "/api/admin/leads?limit=20&q=a%26limit%3D1000%23x",
      "/api/admin/leads/..%2Fskills%2F1",
    ]);
  });
});
