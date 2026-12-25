import userEvent, { type UserEvent } from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { answer, fireEvent, render, screen, waitFor, within } from "@/tests/helpers/render";
import { Form } from "@/components/ui/Form";
import type { ActionResult } from "@/lib/action-result";
import type { AIOverview, AITestResult, Profile, Site } from "@/lib/types/admin";

import { AISettingsForm } from "../AISettingsForm";
import { ProfileForm } from "../ProfileForm";
import { SettingsSecurity } from "../SettingsSecurity";
import { SitesManager } from "../SitesManager";
import { ToastProvider } from "../ToastProvider";

const button = (name: string | RegExp) => screen.getByRole("button", { name });
/** Clicks a button once it can be clicked. While something is being saved, it cannot. */
async function press(user: UserEvent, name: string | RegExp) {
  await waitFor(() => expect(button(name)).toBeEnabled());
  await user.click(button(name));
}

afterEach(() => {
  vi.unstubAllGlobals();
});

it("a form arranges its fields the way its classes say", () => {
  render(<Form className="space-y-4"><input aria-label="Satu" /></Form>);
  // Margins between children only reach the element right around them.
  expect(screen.getByLabelText("Satu").parentElement).toHaveClass("space-y-4");
});

describe("ProfileForm", () => {
  const profile: Profile = { id: "1", name: "Sari", title: "Desainer", bio: "", email: "sari@example.com", phone: "", location: "Bandung", avatar_url: "" };

  function setup(value: Profile | null = profile) {
    const onSubmit = vi.fn(async (values: object): Promise<ActionResult<Profile>> => ({ success: true, data: { ...profile, ...values } }));
    render(
      <ToastProvider>
        {/* eslint-disable-next-line @next/next/no-html-link-for-pages -- the guard has to work for every kind of link */}
        <a href="/admin/skills">Keahlian</a>
        <a href="https://other.example/">Situs lain</a>
        <ProfileForm profile={value} onSubmit={onSubmit} />
      </ToastProvider>,
    );
    return { onSubmit, user: userEvent.setup() };
  }
  /** Whether the click got through to the page. jsdom cannot navigate. */
  const follow = (name: string) => {
    const link = screen.getByRole("link", { name });
    const reached = vi.fn((event: Event) => event.preventDefault());
    link.addEventListener("click", reached, { once: true });
    fireEvent.click(link);
    link.removeEventListener("click", reached);
    return reached.mock.calls.length > 0;
  };

  it("saves, and knows that nothing is left to save", async () => {
    const { onSubmit, user } = setup();
    expect(screen.getByText("Semua perubahan sudah tersimpan.")).toBeInTheDocument();
    await user.type(screen.getByLabelText("Lokasi"), ", Indonesia");
    expect(screen.getByText("Ada perubahan yang belum disimpan.")).toBeInTheDocument();
    await press(user, "Simpan perubahan");
    expect(await screen.findByText("Profil tersimpan.")).toBeInTheDocument();
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ name: "Sari", location: "Bandung, Indonesia" }));
    expect(await screen.findByText("Semua perubahan sudah tersimpan.")).toBeInTheDocument();
  });

  it("warns before unsaved changes are lost, but only then", async () => {
    const { user } = setup();
    expect(follow("Keahlian")).toBe(true);
    expect(screen.queryByRole("dialog")).toBeNull();

    await user.type(screen.getByLabelText("Lokasi"), "!");
    // The browser asks by itself when the visitor leaves the site.
    expect(follow("Situs lain")).toBe(true);
    expect(screen.queryByRole("dialog")).toBeNull();

    const link = screen.getByRole("link", { name: "Keahlian" });
    const reached = vi.fn((event: Event) => event.preventDefault());
    link.addEventListener("click", reached);
    await user.click(link);
    await answer(user, false);
    expect(reached).not.toHaveBeenCalled();
    await user.click(link);
    await answer(user, true);
    await waitFor(() => expect(reached).toHaveBeenCalledOnce());
    expect(fireEvent(window, new Event("beforeunload", { cancelable: true }))).toBe(false);

    await press(user, "Batalkan perubahan");
    expect(fireEvent(window, new Event("beforeunload", { cancelable: true }))).toBe(true);
  });

  it("starts empty for a new site and shows the errors of the server", async () => {
    const { onSubmit, user } = setup(null);
    await user.type(screen.getByLabelText("Lokasi"), "Solo");
    await press(user, "Simpan perubahan");
    expect(await screen.findAllByRole("alert")).toHaveLength(2);
    expect(screen.getByLabelText(/^Nama/)).toBeInvalid();
    expect(onSubmit).not.toHaveBeenCalled();
    await user.type(screen.getByLabelText(/^Nama/), "Budi");
    await user.type(screen.getByLabelText(/^Jabatan/), "Teknisi");
    onSubmit.mockResolvedValueOnce({ success: false, error: "Gagal.", fieldErrors: { phone: "Nomor tidak valid." } });
    await press(user, "Simpan perubahan");
    expect(await screen.findByText("Nomor tidak valid.")).toBeInTheDocument();
    expect(screen.getByLabelText(/^Nama/)).toHaveValue("Budi");
  });
});

describe("SettingsSecurity", () => {
  function setup() {
    const changePassword = vi.fn(async (): Promise<ActionResult<null>> => ({ success: true, data: null }));
    const logoutAll = vi.fn(async (): Promise<ActionResult<null>> => ({ success: false, error: "Sesi gagal diakhiri." }));
    render(<SettingsSecurity email="a@example.com" changePassword={changePassword} logoutAll={logoutAll} />);
    const field = (label: string) => screen.getByLabelText(new RegExp(`^${label}`));
    return { changePassword, logoutAll, field, user: userEvent.setup() };
  }

  it("changes the password and empties the fields", async () => {
    const { changePassword, field, user } = setup();
    await user.type(field("Password saat ini"), "lama lama lama");
    await user.type(field("Password baru"), "gunung laut merah 7");
    await user.type(field("Ulangi password baru"), "gunung laut merah 8");
    await press(user, "Ganti password");
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(changePassword).not.toHaveBeenCalled();

    await user.type(field("Ulangi password baru"), "{Backspace}7");
    await press(user, "Ganti password");
    expect(await screen.findByText(/^Password diganti/)).toBeInTheDocument();
    expect(field("Password saat ini")).toHaveValue("");
    expect(field("Password baru")).toHaveValue("");
  });

  it("says which password was wrong", async () => {
    const { changePassword, field, user } = setup();
    changePassword.mockResolvedValueOnce({ success: false, error: "Periksa isian.", fieldErrors: { currentPassword: "Password salah." } });
    await user.type(field("Password saat ini"), "salah salah");
    await user.type(field("Password baru"), "gunung laut merah 7");
    await user.type(field("Ulangi password baru"), "gunung laut merah 7");
    await press(user, "Ganti password");
    expect(await screen.findByText("Password salah.")).toBeInTheDocument();
  });

  it("ends all sessions only after a confirmation", async () => {
    const { logoutAll, user } = setup();
    await press(user, "Keluar dari semua perangkat");
    await answer(user, false);
    expect(logoutAll).not.toHaveBeenCalled();
    await press(user, "Keluar dari semua perangkat");
    await answer(user, true);
    expect(await screen.findByText("Sesi gagal diakhiri.")).toBeInTheDocument();
  });
});

describe("AISettingsForm", () => {
  const provider = (name: string, configured = true) => ({
    name, configured, setting: `${name.toUpperCase()}_API_KEY`, chatModel: `${name}-chat`, embeddingModel: name === "anthropic" ? "" : `${name}-embed`,
  });
  const overview: AIOverview = {
    settings: {
      chat: { provider: "gemini", model: "gemini-chat", fallbacks: ["openai"], temperature: null, maxTokens: 1024, effort: "" },
      embeddings: { provider: "gemini", model: "gemini-embed" },
    },
    providers: [provider("gemini"), provider("openai"), provider("anthropic"), provider("ollama", false)],
    updatedAt: "2026-12-01T10:00:00Z",
    personalization: true,
  } as AIOverview;
  const reply: AITestResult = {
    provider: "openai", model: "openai-chat", answer: "Halo, saya asisten.", finishReason: "stop",
    latencyMs: 900, promptTokens: 100, completionTokens: 20, thoughtTokens: 0, costUsd: null,
  };

  function setup() {
    const save = vi.fn(async (): Promise<ActionResult<AIOverview>> => ({ success: true, data: overview }));
    const resetToDefaults = vi.fn(async (): Promise<ActionResult<AIOverview>> => ({ success: true, data: { ...overview, updatedAt: null }, message: "Dikembalikan." }));
    const test = vi.fn(async (): Promise<ActionResult<AITestResult>> => ({ success: true, data: reply }));
    render(<AISettingsForm overview={overview} save={save} resetToDefaults={resetToDefaults} test={test} />);
    return { save, resetToDefaults, test, user: userEvent.setup() };
  }
  const chatProvider = () => screen.getByRole("combobox", { name: /^Penyedia(?! embedding)/ });

  it("a new provider brings its model and stops being its own backup", async () => {
    const { save, user } = setup();
    expect(screen.getByRole("switch", { name: /openai-chat/ })).toBeChecked();
    await user.selectOptions(chatProvider(), "openai");
    expect(screen.getByLabelText(/^Model/, { selector: "input[name='chat.model']" })).toHaveValue("openai-chat");
    expect(screen.queryByRole("switch", { name: /openai-chat/ })).not.toBeInTheDocument();
    // Backups are asked in the order of the server, whatever order they are switched on in.
    await user.click(screen.getByRole("switch", { name: /anthropic-chat/ }));
    await user.click(screen.getByRole("switch", { name: /gemini-chat/ }));
    await press(user, "Simpan perubahan");
    await waitFor(() => expect(save).toHaveBeenCalled());
    expect(save).toHaveBeenCalledWith(expect.objectContaining({ chat: expect.objectContaining({ provider: "openai", model: "openai-chat", fallbacks: ["gemini", "anthropic"] }) }));
  });

  it("offers no provider without a key", () => {
    setup();
    expect(screen.getAllByRole("option", { name: /belum dikonfigurasi/ })[0]).toBeDisabled();
    expect(screen.queryByRole("switch", { name: /ollama/i })).not.toBeInTheDocument();
  });

  it("tests what is on the page, saved or not", async () => {
    const { test, save, user } = setup();
    await user.selectOptions(chatProvider(), "openai");
    await press(user, "Kirim uji coba");
    expect(await screen.findByText("Halo, saya asisten.")).toBeInTheDocument();
    expect(screen.getByText(/120 token, biaya tidak diketahui/)).toBeInTheDocument();
    expect(test).toHaveBeenCalledWith(expect.objectContaining({ chat: expect.objectContaining({ provider: "openai" }) }));
    expect(save).not.toHaveBeenCalled();
  });

  it.each([
    ["the provider fails", async () => ({ success: false as const, error: "Kuota habis." }), "Kuota habis."],
    ["the connection breaks", async () => { throw new Error("offline"); }, "Penyedia tidak bisa dihubungi. Periksa alamat dan koneksi server."],
  ])("says so when %s", async (_name, outcome, message) => {
    const { test, user } = setup();
    test.mockImplementationOnce(outcome);
    await press(user, "Kirim uji coba");
    expect(await screen.findByText(message)).toBeInTheDocument();
  });

  it("reminds of the re-index when the embedding model changes", async () => {
    const { user } = setup();
    expect(screen.queryByRole("note")).not.toBeInTheDocument();
    await user.selectOptions(screen.getByLabelText(/^Penyedia embedding/), "openai");
    expect(screen.getByLabelText(/^Model embedding/)).toHaveValue("openai-embed");
    expect(screen.getByRole("link", { name: "Personalisasi" })).toHaveAttribute("href", "/admin/personalization");
  });

  it("returns to the settings of the server", async () => {
    const { resetToDefaults, user } = setup();
    await press(user, "Kembalikan ke bawaan");
    await answer(user, false);
    expect(resetToDefaults).not.toHaveBeenCalled();
    await press(user, "Kembalikan ke bawaan");
    await answer(user, true);
    expect(await screen.findByText("Dikembalikan.")).toBeInTheDocument();
    expect(screen.getByText("Saat ini memakai pengaturan dari server.")).toBeInTheDocument();
  });
});

describe("SitesManager", () => {
  const site = (id: string, changes: Partial<Site> = {}): Site => ({
    id, name: `Situs ${id}`, domains: [`${id}.example`], admins: [`admin@${id}.example`], isDefault: false, createdAt: "2026-12-01T10:00:00Z", ...changes,
  });
  function setup() {
    const actions = {
      createSite: vi.fn(async (): Promise<ActionResult<Site>> => ({ success: true, data: site("c"), message: "Situs dibuat." })),
      updateSite: vi.fn(async (): Promise<ActionResult<Site>> => ({ success: true, data: site("b"), message: "Situs diperbarui." })),
      deleteSite: vi.fn(async (): Promise<ActionResult<null>> => ({ success: true, data: null, message: "Situs dihapus." })),
    };
    render(<SitesManager sites={[site("a", { isDefault: true, domains: [] }), site("b")]} {...actions} />);
    return { ...actions, user: userEvent.setup() };
  }

  it("creates a site with its first admin", async () => {
    const { createSite, user } = setup();
    await press(user, "Tambah situs");
    await user.type(screen.getByLabelText(/^Nama pemilik/), "Citra");
    await user.type(screen.getByPlaceholderText("example.com"), "citra.example");
    await user.type(screen.getByLabelText(/^Email admin/), "citra@example.com");
    await user.type(screen.getByLabelText(/^Password sementara/), "pendek");
    await press(user, "Buat situs");
    expect(await screen.findByRole("alert")).toBeInTheDocument();
    expect(createSite).not.toHaveBeenCalled();

    await user.type(screen.getByLabelText(/^Password sementara/), " tetapi cukup panjang");
    createSite.mockResolvedValueOnce({ success: false, error: "Periksa isian.", fieldErrors: { adminEmail: "Sudah dipakai." } });
    await press(user, "Buat situs");
    expect(await screen.findByText("Sudah dipakai.")).toBeInTheDocument();
    await press(user, "Buat situs");
    expect(await screen.findByText("Situs dibuat.")).toBeInTheDocument();
    expect(createSite).toHaveBeenLastCalledWith({ name: "Citra", domains: ["citra.example"], adminEmail: "citra@example.com", adminPassword: "pendek tetapi cukup panjang" });
    expect(screen.queryByLabelText(/^Email admin/)).not.toBeInTheDocument();
  });

  it("changes the name and domains, never the account", async () => {
    const { updateSite, user } = setup();
    await press(user, "Ubah: Situs b");
    expect(screen.queryByLabelText(/^Email admin/)).not.toBeInTheDocument();
    await user.type(screen.getByLabelText(/^Nama pemilik/), " baru");
    await press(user, "Simpan");
    expect(await screen.findByText("Situs diperbarui.")).toBeInTheDocument();
    expect(updateSite).toHaveBeenCalledWith({ id: "b", values: { name: "Situs b baru", domains: ["b.example"] } });
  });

  it("deletes a site only when its name is typed, and never the first one", async () => {
    const { deleteSite, user } = setup();
    expect(screen.queryByRole("button", { name: "Hapus: Situs a" })).not.toBeInTheDocument();
    await press(user, "Hapus: Situs b");
    const dialog = within(screen.getByRole("dialog", { name: 'Hapus situs "Situs b"?' }));
    const name = dialog.getByLabelText("Nama situs");
    expect(dialog.getByRole("button", { name: "Hapus" })).toBeDisabled();
    await user.type(name, "situs b{Enter}");
    expect(dialog.getByRole("button", { name: "Hapus" })).toBeDisabled();
    expect(deleteSite).not.toHaveBeenCalled();
    await user.clear(name);
    await user.type(name, "Situs b ");
    await user.click(dialog.getByRole("button", { name: "Hapus" }));
    expect(await screen.findByText("Situs dihapus.")).toBeInTheDocument();
    expect(deleteSite).toHaveBeenCalledWith({ id: "b" });
  });
});
