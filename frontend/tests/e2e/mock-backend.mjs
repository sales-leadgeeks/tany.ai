// Mock of the Go API used by the Playwright suite. It mirrors the response
// shapes in docs/openapi.yaml for every route the UI calls, keeps its state in
// memory, and enforces the bearer token on /api/admin so auth regressions fail.
//
// Test-only helpers (never present in the real API):
//   POST /__test__/reset   restore the initial state
//   POST /__test__/state   { chatMode: "ok" | "slow" | "fallback" | "limited" | "error", analyticsEnabled: boolean,
//                          role: "admin" | "tenant_admin" }
//   GET  /__test__/request-ids   the last X-Request-ID per "METHOD /path"
import { createServer } from "node:http";
import { createHash, createHmac, randomUUID } from "node:crypto";

const PORT = Number(process.env.MOCK_API_PORT ?? 4000);
const JWT_SECRET = process.env.JWT_SECRET ?? "test-secret";
const ADMIN_EMAIL = process.env.E2E_ADMIN_EMAIL ?? "admin@example.com";
const ADMIN_PASSWORD = process.env.E2E_ADMIN_PASSWORD ?? "e2e-password-123";
const REFRESH_COOKIE = "__Host-refresh";
const DAY_MS = 24 * 60 * 60 * 1000;

function createState() {
  const sourceId = randomUUID();
  const now = Date.now();
  return {
    chatMode: "ok",
    role: "admin",
    sites: [
      {
        id: "00000000-0000-0000-0000-000000000001",
        name: "Tanya Admin",
        domains: [],
        admins: ["admin@example.com"],
        isDefault: true,
        createdAt: new Date(now - 90 * DAY_MS).toISOString(),
      },
    ],
    requestIds: {},
    analyticsEnabled: true,
    password: ADMIN_PASSWORD,
    sessionVersion: 0,
    refreshTokens: new Set(),
    jobs: new Map(),
    sessions: new Map(),
    messages: new Map(),
    leads: Array.from({ length: 23 }, (_, index) => ({
      id: randomUUID(),
      name: `Calon Klien ${index + 1}`,
      email: `klien${index + 1}@example.com`,
      message: "Halo, saya ingin tahu lebih lanjut tentang layanan chatbot.",
      source: "contact_form",
      createdAt: new Date(now - (index + 1) * DAY_MS).toISOString(),
    })),
    skills: [
      { id: randomUUID(), name: "Next.js", order: 0 },
      { id: randomUUID(), name: "Golang", order: 1 },
    ],
    profile: {
      id: "11111111-1111-1111-1111-111111111111",
      name: "Tanya Admin",
      title: "Lead AI Consultant",
      bio: "Membantu tim membangun knowledge base tany.ai.",
      email: "admin@example.com",
      phone: "+62 812-0000-0000",
      location: "Jakarta, Indonesia",
      avatar_url: "",
      updated_at: new Date(now).toISOString(),
    },
    services: [
      {
        id: randomUUID(),
        name: "AI Discovery Workshop",
        description: "Eksplorasi kebutuhan dan peluang otomasi AI untuk bisnis.",
        price_min: 15000000,
        price_max: 25000000,
        currency: "IDR",
        duration_label: "2 minggu",
        is_active: true,
        order: 0,
      },
      {
        id: randomUUID(),
        name: "Chatbot Optimization",
        description: "Audit dan optimasi alur percakapan untuk peningkatan konversi.",
        price_min: 10000000,
        price_max: 18000000,
        currency: "IDR",
        duration_label: "10 hari",
        is_active: true,
        order: 1,
      },
    ],
    projects: [
      {
        id: randomUUID(),
        title: "Enterprise Knowledge Assistant",
        description: "Implementasi chatbot internal untuk knowledge base perusahaan.",
        tech_stack: ["Next.js", "LangChain", "Postgres"],
        image_url: "",
        project_url: "https://example.com/enterprise-assistant",
        category: "AI Platform",
        duration_label: "10 minggu",
        price_label: "Enterprise retainer",
        budget_label: "IDR 220Jt",
        order: 0,
        is_featured: true,
      },
      {
        id: randomUUID(),
        title: "Sales Enablement Chatbot",
        description: "Automasi Q&A produk untuk tim sales global.",
        tech_stack: ["Next.js", "OpenAI", "Supabase"],
        image_url: "",
        project_url: "https://example.com/sales-bot",
        category: "Sales Enablement",
        duration_label: "6 minggu",
        price_label: "Launch package",
        budget_label: "IDR 120Jt",
        order: 1,
        is_featured: false,
      },
    ],
    externalSources: [
      {
        id: sourceId,
        name: "noahis.me",
        baseUrl: "https://www.noahis.me",
        sourceType: "auto",
        enabled: true,
        lastSyncedAt: new Date(now).toISOString(),
        lastModified: new Date(now).toISOString(),
      },
    ],
    externalItems: [
      {
        id: randomUUID(),
        sourceName: "noahis.me",
        kind: "project",
        title: "Mock External Project",
        summary: "Integrasi proyek dari noahis.me",
        url: "https://www.noahis.me/project/mock/",
        visible: true,
        publishedAt: new Date(now).toISOString(),
        metadata: {},
      },
      {
        id: randomUUID(),
        sourceName: "noahis.me",
        kind: "post",
        title: "Mock External Post",
        summary: "Artikel terbaru dari blog noahis.me",
        url: "https://www.noahis.me/post/mock/",
        visible: true,
        publishedAt: new Date(now).toISOString(),
        metadata: {},
      },
    ],
    personalization: {
      enabled: true,
      provider: "openai",
      model: "text-embedding-3-large",
      dimension: 1536,
      needsReindex: false,
      count: 8,
      weight: 0.65,
      lastReindexedAt: new Date(now - DAY_MS).toISOString(),
    },
    // Null while nothing was saved in the panel.
    aiSettings: null,
    aiUpdatedAt: null,
    events: Array.from({ length: 24 }, (_, index) => ({
      id: randomUUID(),
      timestamp: new Date(now - index * 6 * 60 * 60 * 1000).toISOString(),
      eventType: index % 8 === 7 ? "lead" : "chat",
      source: "web",
      provider: index % 3 === 0 ? "openai" : "gemini",
      durationMs: 900 + index * 35,
      success: index % 9 !== 8,
      userAgent: "Mozilla/5.0 (Playwright)",
      metadata: { chat_id: randomUUID() },
    })),
  };
}

let state = createState();

// --- HTTP helpers ------------------------------------------------------------

class HttpError extends Error {
  constructor(status, code, message, details) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
  }
}

const notFound = (message = "resource not found") => new HttpError(404, "NOT_FOUND", message);

function json(status, body, headers = {}) {
  return { status, body, headers };
}

const data = (body, status = 200) => json(status, { data: body });
const noContent = () => json(204, undefined);

function readBody(req) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    req.on("data", (chunk) => chunks.push(chunk));
    req.on("end", () => resolve(Buffer.concat(chunks)));
    req.on("error", reject);
  });
}

function signToken(payload) {
  const encode = (value) => Buffer.from(JSON.stringify(value)).toString("base64url");
  const unsigned = `${encode({ alg: "HS256", typ: "JWT" })}.${encode(payload)}`;
  return `${unsigned}.${createHmac("sha256", JWT_SECRET).update(unsigned).digest("base64url")}`;
}

function verifyToken(token) {
  const [header, body, signature] = token.split(".");
  if (!signature) return false;
  const expected = createHmac("sha256", JWT_SECRET).update(`${header}.${body}`).digest("base64url");
  if (expected !== signature) return false;
  const payload = JSON.parse(Buffer.from(body, "base64url").toString("utf8"));
  return payload.exp > Date.now() / 1000 && payload.ver === state.sessionVersion && payload.roles?.some((role) => role.endsWith("admin"));
}

function issueSession() {
  const seconds = Math.floor(Date.now() / 1000);
  const accessToken = signToken({
    sub: "66666666-1111-1111-1111-111111111111",
    email: ADMIN_EMAIL,
    roles: [state.role],
    ver: state.sessionVersion,
    iat: seconds,
    exp: seconds + 3600,
  });
  const refresh = randomUUID();
  state.refreshTokens.add(refresh);
  return json(
    200,
    {
      accessToken,
      user: {
        id: "66666666-1111-1111-1111-111111111111",
        email: ADMIN_EMAIL,
        name: "Admin",
        roles: [state.role],
      },
    },
    {
      "Set-Cookie": `${REFRESH_COOKIE}=${refresh}; Path=/; Max-Age=604800; HttpOnly; Secure; SameSite=Lax`,
    },
  );
}

function endSessions() {
  state.sessionVersion += 1;
  state.refreshTokens.clear();
}

function refreshCookie(req) {
  const match = (req.headers.cookie ?? "").match(new RegExp(`(?:^|;\\s*)${REFRESH_COOKIE}=([^;]+)`));
  return match?.[1] ?? null;
}

function toNumberOrNull(value) {
  if (value === null || value === undefined || value === "") return null;
  const parsed = Number(value);
  return Number.isNaN(parsed) ? null : parsed;
}

const byOrder = (a, b) => a.order - b.order;

function paginate(items, query) {
  const limit = Math.min(Math.max(Number(query.get("limit")) || 20, 1), 100);
  const page = Math.max(Number(query.get("page")) || 1, 1);
  return json(200, {
    items: items.slice((page - 1) * limit, page * limit),
    page,
    limit,
    total: items.length,
  });
}

function find(list, id) {
  const item = list.find((entry) => entry.id === id);
  if (!item) throw notFound();
  return item;
}

function remove(list, id) {
  list.splice(list.indexOf(find(list, id)), 1);
  return noContent();
}

function reorder(list, updates) {
  for (const update of updates) {
    find(list, update.id).order = update.order;
  }
  return noContent();
}

// --- Knowledge base and chat ---------------------------------------------------

function knowledgeBase() {
  const { profile, skills, services, projects } = state;
  return {
    profile: {
      name: profile.name,
      title: profile.title,
      bio: profile.bio,
      email: profile.email,
      phone: profile.phone,
      location: profile.location,
      avatarUrl: profile.avatar_url,
      updatedAt: profile.updated_at,
    },
    skills: [...skills].sort(byOrder).map(({ name }) => ({ name })),
    services: services
      .filter((service) => service.is_active)
      .sort(byOrder)
      .map((service) => ({
        id: service.id,
        name: service.name,
        description: service.description,
        currency: service.currency,
        durationLabel: service.duration_label,
        priceRange: [...new Set([service.price_min, service.price_max])]
          .filter((price) => price !== null && price !== undefined)
          .map((price) => `${service.currency} ${price}`.trim()),
        order: service.order,
      })),
    projects: [...projects]
      .sort((a, b) => Number(b.is_featured) - Number(a.is_featured) || a.order - b.order)
      .map((project) => ({
        id: project.id,
        title: project.title,
        description: project.description,
        techStack: project.tech_stack,
        projectUrl: project.project_url,
        category: project.category,
        durationLabel: project.duration_label,
        priceLabel: project.price_label,
        budgetLabel: project.budget_label,
        isFeatured: project.is_featured,
        order: project.order,
      })),
    posts: [],
  };
}

function chatAnswer(question) {
  const services = knowledgeBase().services;
  return [
    `Pertanyaan diterima: ${question}`,
    "",
    "**Layanan aktif** kami:",
    "",
    ...services.map((service) => `- ${service.name}`),
  ].join("\n");
}

const visitorOf = (req) => req.headers["x-visitor-token"] ?? "";

/** The visitor's own conversation, like the real API: anyone else's does not exist. */
function ownSession(req, id) {
  const session = state.sessions.get(id);
  if (!session || !visitorOf(req) || session.owner !== visitorOf(req)) throw notFound("session not found");
  return session;
}

const publicSession = ({ id, title, createdAt, updatedAt }) => ({ id, title, createdAt, updatedAt });

/** Resumes the requested conversation, or starts a new one when it is not the caller's. */
function chatIdFor(req, body) {
  const session = body.chatId ? state.sessions.get(body.chatId) : undefined;
  return session && session.owner === visitorOf(req) ? session.id : randomUUID();
}

function saveMessage(chatId, question, answer, owner) {
  const now = new Date().toISOString();
  const session = state.sessions.get(chatId) ?? {
    id: chatId,
    title: question.slice(0, 60),
    createdAt: now,
    updatedAt: now,
    owner,
  };
  session.updatedAt = now;
  state.sessions.set(chatId, session);
  const messages = state.messages.get(chatId) ?? [];
  messages.push({
    id: randomUUID(),
    chatId,
    userInput: question,
    responseText: answer,
    model: "mock-model",
    createdAt: now,
  });
  state.messages.set(chatId, messages);
}

function parseQuestion(body) {
  const question = typeof body?.question === "string" ? body.question.trim() : "";
  if (!question) throw new HttpError(400, "VALIDATION_ERROR", "question field is required");
  return question;
}

async function streamChat(req, res, body, cors) {
  const question = parseQuestion(body);
  if (state.chatMode === "error") {
    throw new HttpError(500, "INTERNAL", "failed to load knowledge base");
  }
  if (state.chatMode === "limited") {
    throw new HttpError(429, "RATE_LIMITED", "too many requests");
  }
  const chatId = chatIdFor(req, body);
  const fallback = state.chatMode === "fallback";
  const answer = fallback ? "Ringkasan dari knowledge base." : chatAnswer(question);
  const delay = state.chatMode === "slow" ? 400 : 5;
  res.writeHead(200, { ...cors, "Content-Type": "text/event-stream", "Cache-Control": "no-cache" });
  for (const part of answer.match(/[\s\S]{1,24}/g) ?? []) {
    res.write(`data: ${JSON.stringify({ text: part, done: false })}\n\n`);
    await new Promise((resolve) => setTimeout(resolve, delay));
  }
  saveMessage(chatId, question, answer, visitorOf(req));
  res.end(`data: ${JSON.stringify({ text: "", done: true, chatId, model: "mock-model", fallback })}\n\n`);
}

// --- Analytics -------------------------------------------------------------------

function filterEvents(query) {
  const from = query.get("from") ? Date.parse(query.get("from")) : -Infinity;
  const rawTo = query.get("to");
  const to = rawTo ? Date.parse(rawTo) + (rawTo.length === 10 ? DAY_MS : 0) : Infinity;
  return state.events.filter((event) => {
    const time = Date.parse(event.timestamp);
    return (
      time >= from &&
      time < to &&
      (!query.get("source") || event.source === query.get("source")) &&
      (!query.get("provider") || event.provider === query.get("provider")) &&
      (!query.get("type") || event.eventType === query.get("type"))
    );
  });
}

function aggregate(events) {
  const chats = events.filter((event) => event.eventType === "chat");
  const total = chats.length;
  return {
    totalChats: total,
    avgResponseTime: total ? chats.reduce((sum, event) => sum + event.durationMs, 0) / total : 0,
    successRate: total ? chats.filter((event) => event.success).length / total : 0,
    conversions: events.length - total,
  };
}

function groupBy(events, key) {
  const groups = new Map();
  for (const event of events) {
    groups.set(key(event), [...(groups.get(key(event)) ?? []), event]);
  }
  return groups;
}

function analyticsSummary(query) {
  const events = filterEvents(query);
  const totals = aggregate(events);
  return {
    enabled: state.analyticsEnabled,
    rangeStart: query.get("from") ?? new Date(Date.now() - 7 * DAY_MS).toISOString(),
    rangeEnd: query.get("to") ?? new Date().toISOString(),
    ...totals,
    uniqueUsers: 0,
    uniqueSessions: totals.totalChats,
    providerBreakdown: Object.fromEntries(
      [...groupBy(events.filter((event) => event.eventType === "chat"), (event) => event.provider)].map(
        ([provider, group]) => [provider, aggregate(group)],
      ),
    ),
    daily: [...groupBy(events, (event) => event.timestamp.slice(0, 10))]
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([day, group]) => ({ date: `${day}T00:00:00Z`, ...aggregate(group) })),
  };
}

// --- AI settings and usage ----------------------------------------------------------

const AI_PROVIDERS = [
  { name: "gemini", configured: true, setting: "GOOGLE_GENAI_API_KEY", chatModel: "gemini-3.8-flash", embeddingModel: "gemini-embedding-2" },
  { name: "openai", configured: true, setting: "OPENAI_API_KEY", chatModel: "gpt-6-luna", embeddingModel: "text-embedding-3-large" },
  { name: "anthropic", configured: true, setting: "ANTHROPIC_API_KEY", chatModel: "claude-opus-5-6", embeddingModel: "" },
  { name: "ollama", configured: false, setting: "OLLAMA_BASE_URL", chatModel: "gemma4", embeddingModel: "embeddinggemma" },
  { name: "leapcell", configured: false, setting: "LEAPCELL_API_KEY", chatModel: "leapcell", embeddingModel: "" },
  { name: "mock", configured: true, setting: "", chatModel: "mock", embeddingModel: "" },
];

const DEFAULT_AI_SETTINGS = {
  chat: { provider: "gemini", model: "gemini-3.8-flash", fallbacks: ["openai", "anthropic"], temperature: null, maxTokens: 8192, effort: "" },
  embeddings: { provider: "openai", model: "text-embedding-3-large" },
};

function aiOverview() {
  return {
    settings: state.aiSettings ?? DEFAULT_AI_SETTINGS,
    providers: AI_PROVIDERS,
    updatedAt: state.aiUpdatedAt,
    personalization: state.personalization.enabled,
  };
}

function testModel({ prompt, chat }) {
  if (chat.model.includes("salah")) {
    throw new HttpError(502, "EXTERNAL_ERROR", "the AI provider did not answer", {
      reason: `${chat.provider}: ${chat.provider} request failed: status=404`,
      status: 404,
      message: `model ${chat.model} not found`,
    });
  }
  return data({
    provider: chat.provider,
    model: chat.model,
    answer: `Halo! Jawaban contoh untuk: ${prompt}`,
    finishReason: "stop",
    latencyMs: 1234,
    promptTokens: 21,
    completionTokens: 14,
    thoughtTokens: 40,
    costUsd: 0.00042,
  });
}

const AI_USAGE = [
  { provider: "gemini", model: "gemini-3.8-flash", task: "chat", price: 0.006 },
  { provider: "openai", model: "gpt-6-luna", task: "chat", price: 0.0004 },
  { provider: "openai", model: "text-embedding-3-large", task: "embedding", price: 0.00001 },
  { provider: "ollama", model: "gemma4", task: "test", price: null },
];

function usageRow(calls, price) {
  return {
    calls,
    failed: Math.floor(calls / 8),
    promptTokens: calls * 1800,
    cachedTokens: calls * 600,
    completionTokens: calls * 180,
    thoughtTokens: calls * 90,
    costUsd: price === null ? 0 : calls * price,
    unpriced: price === null ? calls : 0,
  };
}

function sumUsage(rows) {
  const total = usageRow(0, 0);
  for (const row of rows) for (const key of Object.keys(total)) total[key] += row[key];
  return total;
}

function aiUsage(query) {
  const sources = AI_USAGE.filter((item) => !query.get("provider") || item.provider === query.get("provider"));
  const end = Date.parse(query.get("to") ?? new Date().toISOString().slice(0, 10));
  const start = Date.parse(query.get("from") ?? new Date(end - 6 * DAY_MS).toISOString());
  const rows = [];
  for (let time = start, day = 0; time <= end && day < 366; time += DAY_MS, day++) {
    for (const [index, item] of sources.entries()) {
      rows.push({ ...item, date: `${new Date(time).toISOString().slice(0, 10)}T00:00:00Z`, ...usageRow(3 + ((day * 5 + index * 3) % 11), item.price) });
    }
  }
  const pick = (row, keys) => Object.fromEntries(keys.map((key) => [key, row[key]]));
  return {
    rangeStart: new Date(start).toISOString(),
    rangeEnd: new Date(end).toISOString(),
    totals: sumUsage(rows),
    models: [...groupBy(rows, (row) => `${row.model} ${row.task}`).values()]
      .map((group) => ({ ...pick(group[0], ["provider", "model", "task"]), ...sumUsage(group) }))
      .sort((a, b) => b.costUsd - a.costUsd),
    daily: [...groupBy(rows, (row) => `${row.date} ${row.provider}`).values()].map((group) => ({
      ...pick(group[0], ["date", "provider"]),
      ...sumUsage(group),
    })),
  };
}

// --- Leads and conversations -------------------------------------------------------

function searchLeads(query) {
  const search = (query.get("q") ?? "").toLowerCase();
  return state.leads.filter((lead) => `${lead.name} ${lead.email} ${lead.message}`.toLowerCase().includes(search));
}

function searchConversations(query) {
  const search = (query.get("q") ?? "").toLowerCase();
  return [...state.sessions.values()]
    .map((session) => ({ ...publicSession(session), messageCount: state.messages.get(session.id)?.length ?? 0 }))
    .filter((session) => session.messageCount > 0 && session.title.toLowerCase().includes(search))
    .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}

function csv(name, header, rows) {
  const cell = (value) => `"${String(value).replaceAll('"', '""')}"`;
  return {
    status: 200,
    text: `\uFEFF${[header, ...rows].map((row) => row.map(cell).join(",")).join("\r\n")}\r\n`,
    headers: { "Content-Type": "text/csv; charset=utf-8", "Content-Disposition": `attachment; filename="${name}.csv"` },
  };
}

// --- Jobs ------------------------------------------------------------------------

function submitJob(type, result) {
  const id = randomUUID();
  const createdAt = new Date().toISOString();
  // Running on submit, finished on the first poll: enough to exercise polling.
  state.jobs.set(id, { id, type, status: "succeeded", createdAt, finishedAt: createdAt, result });
  return json(202, { data: { jobId: id, type, status: "running" } });
}

// --- Routes ------------------------------------------------------------------------
// [method, pattern, handler]. `:name` segments are exposed as params.

const routes = [
  ["POST", "/__test__/reset", () => ((state = createState()), noContent())],
  ["POST", "/__test__/state", ({ body }) => (Object.assign(state, body), noContent())],

  ["GET", "/__test__/request-ids", () => json(200, state.requestIds)],

  ["GET", "/healthz", () => json(200, { status: "ok", database: { status: "ok" } })],

  [
    "POST",
    "/api/auth/login",
    ({ body }) => {
      if (body.email !== ADMIN_EMAIL || body.password !== state.password) {
        throw new HttpError(401, "UNAUTHORIZED", "invalid credentials");
      }
      return issueSession();
    },
  ],
  [
    "POST",
    "/api/auth/refresh",
    ({ req }) => {
      const token = refreshCookie(req);
      if (!token || !state.refreshTokens.delete(token)) {
        throw new HttpError(401, "UNAUTHORIZED", "invalid refresh token");
      }
      return issueSession();
    },
  ],
  [
    "POST",
    "/api/auth/logout",
    ({ req }) => {
      state.refreshTokens.delete(refreshCookie(req));
      return json(204, undefined, {
        "Set-Cookie": `${REFRESH_COOKIE}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax`,
      });
    },
  ],

  [
    "POST",
    "/api/auth/logout-all",
    () => {
      endSessions();
      return json(204, undefined, {
        "Set-Cookie": `${REFRESH_COOKIE}=; Path=/; Max-Age=0; HttpOnly; Secure; SameSite=Lax`,
      });
    },
  ],
  [
    "POST",
    "/api/auth/password",
    ({ body }) => {
      if (body.currentPassword !== state.password) {
        throw new HttpError(400, "VALIDATION_ERROR", "invalid request payload", { currentPassword: "is incorrect" });
      }
      if (body.newPassword.includes("password")) {
        throw new HttpError(400, "VALIDATION_ERROR", "invalid request payload", { newPassword: "is too easy to guess" });
      }
      state.password = body.newPassword;
      endSessions();
      return issueSession();
    },
  ],

  [
    "GET",
    "/api/v1/knowledge-base",
    ({ req }) => {
      const host = req.headers.origin ? new URL(req.headers.origin).host : "";
      const site = state.sites.find((candidate) => candidate.domains.includes(host));
      // Like the API: only the configured address belongs to the first site.
      if (!site && host && !host.startsWith("localhost:")) throw notFound("unknown site");
      // A new site has nothing but the name of its owner.
      const body = site ? { profile: { name: site.name }, skills: [], services: [], projects: [], posts: [] } : knowledgeBase();
      const etag = `W/"${createHash("sha256").update(JSON.stringify(body)).digest("hex")}"`;
      const headers = { ETag: etag, "Cache-Control": "public, max-age=60" };
      return req.headers["if-none-match"] === etag ? json(304, undefined, headers) : json(200, body, headers);
    },
  ],
  [
    "POST",
    "/api/v1/chat",
    ({ req, body }) => {
      const question = parseQuestion(body);
      const chatId = chatIdFor(req, body);
      const answer = chatAnswer(question);
      saveMessage(chatId, question, answer, visitorOf(req));
      return json(200, { chatId, answer, model: "mock-model", fallback: false });
    },
  ],
  ["POST", "/api/v1/chat/stream", ({ req, res, body, cors }) => streamChat(req, res, body, cors)],
  [
    "POST",
    "/api/v1/chats",
    ({ req, body }) => {
      if (!visitorOf(req)) throw new HttpError(400, "VALIDATION_ERROR", "a valid X-Visitor-Token header is required");
      const now = new Date().toISOString();
      const session = { id: randomUUID(), title: body.title ?? "", createdAt: now, updatedAt: now, owner: visitorOf(req) };
      state.sessions.set(session.id, session);
      return data(publicSession(session), 201);
    },
  ],
  [
    "GET",
    "/api/v1/chats",
    ({ req }) =>
      data(
        [...state.sessions.values()]
          .filter((session) => visitorOf(req) && session.owner === visitorOf(req))
          .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt))
          .map(publicSession),
      ),
  ],
  ["GET", "/api/v1/chats/:id/messages", ({ req, params }) => data(state.messages.get(ownSession(req, params.id).id) ?? [])],
  [
    "PATCH",
    "/api/v1/chats/:id",
    ({ req, params, body }) => {
      const session = ownSession(req, params.id);
      session.title = body.title;
      return data(publicSession(session));
    },
  ],
  [
    "DELETE",
    "/api/v1/chats/:id",
    ({ req, params }) => {
      state.sessions.delete(ownSession(req, params.id).id);
      state.messages.delete(params.id);
      return data({ message: "Session deleted" });
    },
  ],
  [
    "POST",
    "/api/v1/leads",
    ({ body }) => {
      if (body.website) return data({ status: "received" }, 201);
      if (!body.name || !body.email || !body.message) throw new HttpError(400, "VALIDATION_ERROR", "invalid lead");
      state.leads.unshift({
        id: randomUUID(),
        name: body.name,
        email: body.email,
        message: body.message,
        source: "contact_form",
        createdAt: new Date().toISOString(),
      });
      return data({ status: "received" }, 201);
    },
  ],

  ["GET", "/api/admin/leads", ({ query }) => paginate(searchLeads(query), query)],
  [
    "GET",
    "/api/admin/leads/export",
    ({ query }) => csv("leads", ["created_at", "name", "email", "message", "source"], searchLeads(query).map((lead) => [lead.createdAt, lead.name, lead.email, lead.message, lead.source])),
  ],
  ["DELETE", "/api/admin/leads/:id", ({ params }) => remove(state.leads, params.id)],

  ["GET", "/api/admin/chats", ({ query }) => paginate(searchConversations(query), query)],
  [
    "GET",
    "/api/admin/chats/export",
    ({ query }) =>
      csv(
        "chats",
        ["created_at", "chat_id", "question", "answer", "model"],
        searchConversations(query).flatMap(({ id }) =>
          state.messages.get(id).map((message) => [message.createdAt, id, message.userInput, message.responseText, message.model]),
        ),
      ),
  ],
  [
    "GET",
    "/api/admin/chats/:id",
    ({ params }) => {
      const messages = state.messages.get(params.id);
      if (!messages) throw notFound("session not found");
      return data(messages);
    },
  ],
  [
    "DELETE",
    "/api/admin/chats/:id",
    ({ params }) => {
      if (!state.messages.delete(params.id)) throw notFound("session not found");
      state.sessions.delete(params.id);
      return noContent();
    },
  ],

  ["GET", "/api/admin/profile", () => data(state.profile)],
  [
    "PUT",
    "/api/admin/profile",
    ({ body }) => data(Object.assign(state.profile, body, { updated_at: new Date().toISOString() })),
  ],

  ["GET", "/api/admin/skills", ({ query }) => paginate([...state.skills].sort(byOrder), query)],
  [
    "POST",
    "/api/admin/skills",
    ({ body }) => {
      const skill = { id: randomUUID(), name: body.name ?? "", order: state.skills.length };
      state.skills.push(skill);
      return data(skill, 201);
    },
  ],
  ["PATCH", "/api/admin/skills/reorder", ({ body }) => reorder(state.skills, body)],
  ["PUT", "/api/admin/skills/:id", ({ params, body }) => data(Object.assign(find(state.skills, params.id), { name: body.name }))],
  ["DELETE", "/api/admin/skills/:id", ({ params }) => remove(state.skills, params.id)],

  ["GET", "/api/admin/services", ({ query }) => paginate([...state.services].sort(byOrder), query)],
  [
    "POST",
    "/api/admin/services",
    ({ body }) => {
      const service = {
        id: randomUUID(),
        name: body.name ?? "",
        description: body.description ?? "",
        price_min: toNumberOrNull(body.price_min),
        price_max: toNumberOrNull(body.price_max),
        currency: body.currency ?? "",
        duration_label: body.duration_label ?? "",
        is_active: body.is_active ?? true,
        order: state.services.length,
      };
      state.services.push(service);
      return data(service, 201);
    },
  ],
  ["PATCH", "/api/admin/services/reorder", ({ body }) => reorder(state.services, body)],
  [
    "PUT",
    "/api/admin/services/:id",
    ({ params, body }) => {
      const service = find(state.services, params.id);
      Object.assign(service, body, {
        price_min: toNumberOrNull(body.price_min),
        price_max: toNumberOrNull(body.price_max),
      });
      return data(service);
    },
  ],
  [
    "PATCH",
    "/api/admin/services/:id/toggle",
    ({ params, body }) => {
      const service = find(state.services, params.id);
      service.is_active = body.is_active ?? !service.is_active;
      return data(service);
    },
  ],
  ["DELETE", "/api/admin/services/:id", ({ params }) => remove(state.services, params.id)],

  ["GET", "/api/admin/projects", ({ query }) => paginate([...state.projects].sort(byOrder), query)],
  [
    "POST",
    "/api/admin/projects",
    ({ body }) => {
      const project = {
        id: randomUUID(),
        title: body.title ?? "",
        description: body.description ?? "",
        tech_stack: body.tech_stack ?? [],
        image_url: body.image_url ?? "",
        project_url: body.project_url ?? "",
        category: body.category ?? "",
        duration_label: body.duration_label ?? "",
        price_label: body.price_label ?? "",
        budget_label: body.budget_label ?? "",
        order: state.projects.length,
        is_featured: body.is_featured ?? false,
      };
      state.projects.push(project);
      return data(project, 201);
    },
  ],
  ["PATCH", "/api/admin/projects/reorder", ({ body }) => reorder(state.projects, body)],
  ["PUT", "/api/admin/projects/:id", ({ params, body }) => data(Object.assign(find(state.projects, params.id), body))],
  [
    "PATCH",
    "/api/admin/projects/:id/feature",
    ({ params, body }) => data(Object.assign(find(state.projects, params.id), { is_featured: body.is_featured })),
  ],
  ["DELETE", "/api/admin/projects/:id", ({ params }) => remove(state.projects, params.id)],

  ["GET", "/api/admin/external/sources", ({ query }) => paginate(state.externalSources, query)],
  [
    "POST",
    "/api/admin/external/sources/:id/sync",
    ({ params }) => {
      const source = find(state.externalSources, params.id);
      const now = new Date().toISOString();
      state.externalItems.unshift({
        id: randomUUID(),
        sourceName: source.name,
        kind: "project",
        title: `Synced Item ${now}`,
        summary: "Konten baru dari sinkronisasi.",
        url: `https://www.noahis.me/project/${Date.now()}/`,
        visible: true,
        publishedAt: now,
        metadata: {},
      });
      source.lastSyncedAt = now;
      return submitJob("external_sync", { message: "sync completed", itemsUpserted: 1 });
    },
  ],
  [
    "GET",
    "/api/admin/external/items",
    ({ query }) => {
      const search = (query.get("q") ?? "").toLowerCase();
      return paginate(
        state.externalItems.filter(
          (item) =>
            (!query.get("kind") || item.kind === query.get("kind")) &&
            (!query.get("visible") || String(item.visible) === query.get("visible")) &&
            (!search || `${item.title} ${item.summary}`.toLowerCase().includes(search)),
        ),
        query,
      );
    },
  ],
  [
    "PATCH",
    "/api/admin/external/items/:id/visibility",
    ({ params, body }) => data(Object.assign(find(state.externalItems, params.id), { visible: body.visible })),
  ],

  ["GET", "/api/admin/personalization", () => data(state.personalization)],
  [
    "POST",
    "/api/admin/personalization/reindex",
    () => {
      Object.assign(state.personalization, { count: 8, needsReindex: false, lastReindexedAt: new Date().toISOString() });
      return submitJob("reindex", { indexed: state.personalization.count });
    },
  ],
  [
    "POST",
    "/api/admin/personalization/reset",
    () => {
      Object.assign(state.personalization, { count: 0, lastResetAt: new Date().toISOString() });
      return data({ status: "reset" }, 202);
    },
  ],
  [
    "PATCH",
    "/api/admin/personalization/weight",
    ({ body }) => {
      state.personalization.weight = Math.min(Math.max(Number(body.weight), 0), 1);
      return data({ weight: state.personalization.weight });
    },
  ],

  [
    "GET",
    "/api/admin/jobs/:id",
    ({ params }) => {
      const job = state.jobs.get(params.id);
      if (!job) throw notFound("job not found");
      return data(job);
    },
  ],

  ["GET", "/api/admin/tenants", () => data(state.sites)],
  [
    "POST",
    "/api/admin/tenants",
    ({ body }) => {
      if (state.sites.some((site) => site.domains.some((domain) => body.domains.includes(domain)))) {
        throw new HttpError(409, "CONFLICT", "domain already in use", { domains: "is already in use" });
      }
      if (body.adminPassword.includes("password")) {
        throw new HttpError(400, "VALIDATION_ERROR", "invalid request payload", { adminPassword: "is too easy to guess" });
      }
      const site = { id: randomUUID(), name: body.name, domains: body.domains, admins: [body.adminEmail], isDefault: false, createdAt: new Date().toISOString() };
      state.sites.push(site);
      return data(site, 201);
    },
  ],
  [
    "PUT",
    "/api/admin/tenants/:id",
    ({ params, body }) => {
      const site = state.sites.find(({ id }) => id === params.id);
      if (!site) throw notFound("resource not found");
      return data(Object.assign(site, { name: body.name, domains: body.domains }));
    },
  ],
  ["DELETE", "/api/admin/tenants/:id", ({ params }) => ((state.sites = state.sites.filter(({ id }) => id !== params.id)), noContent())],
  ["GET", "/api/admin/ai/settings", () => data(aiOverview())],
  [
    "PUT",
    "/api/admin/ai/settings",
    ({ body }) => {
      if (!AI_PROVIDERS.find((provider) => provider.name === body.chat.provider)?.configured) {
        throw new HttpError(400, "VALIDATION_ERROR", "invalid request payload", { "chat.provider": "is not configured" });
      }
      const previous = aiOverview().settings.embeddings;
      if (previous.provider !== body.embeddings.provider || previous.model !== body.embeddings.model) {
        Object.assign(state.personalization, { ...body.embeddings, count: 0, needsReindex: true });
      }
      Object.assign(state, { aiSettings: body, aiUpdatedAt: new Date().toISOString() });
      return data(aiOverview());
    },
  ],
  [
    "DELETE",
    "/api/admin/ai/settings",
    () => {
      Object.assign(state, { aiSettings: null, aiUpdatedAt: null });
      return data(aiOverview());
    },
  ],
  ["POST", "/api/admin/ai/test", ({ body }) => testModel(body)],

  ["GET", "/api/admin/analytics/ai-usage", ({ query }) => data(aiUsage(query))],
  ["GET", "/api/admin/analytics/summary", ({ query }) => data(analyticsSummary(query))],
  ["GET", "/api/admin/analytics/events", ({ query }) => paginate(filterEvents(query), query)],

  [
    "POST",
    "/api/admin/uploads",
    () => {
      const key = `uploads/${randomUUID()}.png`;
      return data({ url: `https://mock-storage.example.com/${key}`, key, contentType: "image/png", size: 2048 }, 201);
    },
  ],
];

// More static segments first, so /skills/reorder wins over /skills/:id.
const compiledRoutes = routes
  .map(([method, pattern, handler]) => ({ method, segments: pattern.split("/").filter(Boolean), handler }))
  .sort((a, b) => a.segments.filter((s) => s[0] === ":").length - b.segments.filter((s) => s[0] === ":").length);

function matchRoute(method, pathname) {
  const parts = pathname.split("/").filter(Boolean);
  for (const route of compiledRoutes) {
    if (route.method !== method || route.segments.length !== parts.length) continue;
    const params = {};
    const matches = route.segments.every((segment, index) => {
      if (segment.startsWith(":")) {
        params[segment.slice(1)] = decodeURIComponent(parts[index]);
        return true;
      }
      return segment === parts[index];
    });
    if (matches) return { handler: route.handler, params };
  }
  return null;
}

const server = createServer(async (req, res) => {
  const url = new URL(req.url ?? "/", "http://mock");
  const cors = {
    "Access-Control-Allow-Origin": req.headers.origin ?? "*",
    "Access-Control-Allow-Methods": "GET,POST,PATCH,PUT,DELETE,OPTIONS",
    "Access-Control-Allow-Headers": req.headers["access-control-request-headers"] ?? "Content-Type,Authorization",
    "Access-Control-Allow-Credentials": "true",
  };
  if (req.method === "OPTIONS") {
    res.writeHead(204, cors).end();
    return;
  }

  try {
    const match = matchRoute(req.method, url.pathname);
    if (!match) throw notFound("route not found");
    if (url.pathname.startsWith("/api/admin/") || ["/api/auth/logout-all", "/api/auth/password"].includes(url.pathname)) {
      const token = (req.headers.authorization ?? "").replace(/^Bearer\s+/i, "");
      if (!token || !verifyToken(token)) {
        throw new HttpError(401, "UNAUTHORIZED", "authentication required");
      }
    }

    state.requestIds[`${req.method} ${url.pathname}`] = req.headers["x-request-id"];
    const raw = await readBody(req);
    const isJson = (req.headers["content-type"] ?? "").includes("application/json");
    const body = isJson && raw.length > 0 ? JSON.parse(raw.toString("utf8")) : {};
    const result = await match.handler({ req, res, body, cors, params: match.params, query: url.searchParams });
    if (res.headersSent) return; // streamed

    const payload = result.text ?? (result.body === undefined ? undefined : JSON.stringify(result.body));
    res.writeHead(result.status, {
      ...cors,
      ...(payload ? { "Content-Type": "application/json" } : {}),
      ...result.headers,
    });
    res.end(payload);
  } catch (error) {
    if (res.headersSent) {
      res.end();
      return;
    }
    const status = error instanceof HttpError ? error.status : 500;
    const code = error instanceof HttpError ? error.code : "INTERNAL";
    if (status === 500) console.error("[mock-backend]", req.method, url.pathname, error);
    res.writeHead(status, { ...cors, "Content-Type": "application/json" });
    res.end(JSON.stringify({ error: { code, message: error.message, details: error.details } }));
  }
});

server.listen(PORT, () => {
  console.log(`[mock-backend] listening on http://localhost:${PORT}`);
});
