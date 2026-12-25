import { screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";

import * as api from "@/lib/admin-api";
import { ApiError } from "@/lib/api-client";
import { fetchKnowledgeBase, type KnowledgeBase } from "@/lib/knowledge";
import { renderPage } from "@/tests/helpers/page";

import AdminDashboardPage from "./admin/page";
import HomePage, { generateMetadata } from "./page";
import robots from "./robots";
import sitemap from "./sitemap";

vi.mock("@/lib/knowledge", () => ({ fetchKnowledgeBase: vi.fn() }));
vi.mock("@/lib/admin-api");
vi.mock("next/navigation", async (original) => ({
  ...(await original<typeof import("next/navigation")>()),
  useRouter: () => ({ refresh: vi.fn() }),
  usePathname: () => "/",
  notFound: () => {
    throw new Error("not found");
  },
}));

const knowledge: KnowledgeBase = {
  profile: { name: "Sari", title: "Desainer", bio: "Merancang situs.", email: "sari@example.com", phone: "", location: "Bandung", avatarUrl: "", updatedAt: "2026-12-01T00:00:00Z" },
  skills: [],
  services: [],
  projects: [],
};
const project = (id: string, isFeatured = false) => ({
  id, title: `Proyek ${id}`, description: "", techStack: [], imageUrl: "", projectUrl: "", category: "", durationLabel: "", priceLabel: "", budgetLabel: "", isFeatured, order: 0,
});

beforeEach(() => {
  vi.mocked(fetchKnowledgeBase).mockResolvedValue(knowledge);
});

describe("the public page", () => {
  it("shows no section and no link for what a new site does not have yet", async () => {
    await renderPage(HomePage());
    expect(screen.getByRole("heading", { level: 1, name: "Sari" })).toBeInTheDocument();
    expect(document.querySelector("#services, #portfolio")).toBeNull();
    const links = within(screen.getByRole("navigation", { name: "Navigasi utama" })).getAllByRole("link");
    expect(links.map((link) => link.textContent)).toEqual(["Chat", "Kontak"]);
  });

  it("puts featured projects first and stops at five", async () => {
    vi.mocked(fetchKnowledgeBase).mockResolvedValue({ ...knowledge, projects: [..."abcdef"].map((id) => project(id, id === "f")) });
    await renderPage(HomePage());
    expect(within(document.querySelector<HTMLElement>("#portfolio")!).getAllByRole("heading", { level: 3 }).map((title) => title.textContent)).toEqual(
      ["f", "a", "b", "c", "d"].map((id) => `Proyek ${id}`),
    );
  });

  it("cannot be broken out of by text in the profile", async () => {
    const attack = "</script><script>alert(1)</script>";
    vi.mocked(fetchKnowledgeBase).mockResolvedValue({ ...knowledge, profile: { ...knowledge.profile, bio: attack } });
    const html = await renderPage(HomePage());
    expect(html).not.toContain("<script>alert(1)");
    expect(screen.getByText(attack)).toBeInTheDocument();
  });

  it("does not exist for a domain without a site, and does not hide other failures", async () => {
    vi.mocked(fetchKnowledgeBase).mockRejectedValue(new ApiError("unknown site", 404));
    await expect(HomePage()).rejects.toThrow("not found");
    vi.mocked(fetchKnowledgeBase).mockRejectedValue(new ApiError("broken", 500));
    await expect(HomePage()).rejects.toThrow("broken");
  });

  it("describes itself to search engines and link previews", async () => {
    const metadata = await generateMetadata();
    expect(metadata).toMatchObject({ title: "Sari – Desainer", description: "Merancang situs.", alternates: { canonical: "/" } });
    expect(Object.keys(metadata.alternates?.languages ?? {}).toSorted()).toEqual(["en", "id", "x-default"]);
    vi.mocked(fetchKnowledgeBase).mockRejectedValue(new Error("offline"));
    expect(await generateMetadata()).toEqual({});
  });
});

describe("search engines", () => {
  it("find both languages and stay out of the panel", async () => {
    const pages = await sitemap();
    expect(pages.map(({ url }) => new URL(url).pathname)).toEqual(["/", "/en"]);
    expect(await robots()).toMatchObject({ rules: { disallow: expect.arrayContaining(["/admin", "/api/"]) }, sitemap: expect.stringMatching(/\/sitemap\.xml$/) });
  });
});

describe("the dashboard", () => {
  it("counts what exists and tells a new owner what to do", async () => {
    vi.mocked(api.fetchProfile).mockResolvedValue(null);
    vi.mocked(api.fetchSkills).mockResolvedValue([{ id: "1", name: "Go", order: 0 }]);
    vi.mocked(api.fetchServices).mockResolvedValue(
      [true, false].map((is_active, order) => ({ id: String(order), name: `Layanan ${order}`, description: "", price_min: null, price_max: null, currency: "IDR", duration_label: "", is_active, order })),
    );
    vi.mocked(api.fetchProjects).mockResolvedValue([]);
    vi.mocked(api.fetchLeads).mockResolvedValue({ items: [{ id: "1", name: "", email: "budi@example.com", message: "", source: "", createdAt: "2026-12-01T00:00:00Z" }], page: 1, limit: 3, total: 41 });
    vi.mocked(api.fetchConversations).mockResolvedValue({
      items: [{ id: "c1", title: "Berapa harganya?", createdAt: "2026-12-01T00:00:00Z", updatedAt: "2026-12-01T00:00:00Z", messageCount: 2 }],
      page: 1,
      limit: 6,
      total: 7,
    });
    await renderPage(AdminDashboardPage());
    expect(screen.getByRole("link", { name: /Lead\s*41/ })).toHaveAttribute("href", "/admin/leads");
    expect(screen.getByRole("link", { name: /1 dari 2/ })).toHaveAttribute("href", "/admin/services");
    expect(screen.getByText("budi@example.com")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Percakapan\s*7/ })).toHaveAttribute("href", "/admin/chats");
    expect(screen.getByRole("link", { name: /Berapa harganya/ })).toHaveAttribute("href", "/admin/chats/c1");
    expect(screen.getByText("Layanan 0")).toBeInTheDocument();
    expect(screen.queryByText("Layanan 1")).not.toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Isi profil|Lengkapi profil/ })).toHaveAttribute("href", "/admin/profile");
  });
});
