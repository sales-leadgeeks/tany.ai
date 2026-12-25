import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { answer, renderWithToasts as render, screen, waitFor } from "@/tests/helpers/render";
import type { ActionResult } from "@/lib/action-result";
import type { Lead } from "@/lib/types/admin";

import { ConversationsList } from "../ConversationsList";
import { DeleteConversationButton } from "../DeleteConversationButton";
import { LeadsList } from "../LeadsList";

let search = "";
const replace = vi.fn();
vi.mock("next/navigation", () => ({
  useRouter: () => ({ replace }),
  usePathname: () => "/admin/leads",
  useSearchParams: () => new URLSearchParams(search),
}));

afterEach(() => {
  vi.unstubAllGlobals();
  replace.mockReset();
  search = "";
});

const lead = (id: string, changes: Partial<Lead> = {}): Lead => ({
  id, name: `Klien ${id}`, email: `${id}@example.com`, message: "Halo", source: "web", createdAt: "2026-12-01T10:00:00Z", ...changes,
});

describe("LeadsList", () => {
  function setup(items: Lead[], total = items.length) {
    const deleteLead = vi.fn(async (): Promise<ActionResult<null>> => ({ success: true, data: null }));
    render(<LeadsList leads={{ items, page: 2, limit: 20, total }} deleteLead={deleteLead} />);
    return { deleteLead, user: userEvent.setup() };
  }

  it("shows a message as text, and leads without a name or address too", () => {
    setup([lead("a", { message: "<b>tebal</b>\nbaris dua" }), lead("b", { name: "", email: "" })]);
    expect(screen.getByText(/<b>tebal<\/b>/)).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "a@example.com" })).toHaveAttribute("href", "mailto:a@example.com");
    expect(screen.getByText("Tanpa nama")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Hapus lead dari pengirim ini" })).toBeInTheDocument();
  });

  it("deletes after a confirmation and reports the result", async () => {
    const { deleteLead, user } = setup([lead("a")]);
    const remove = screen.getByRole("button", { name: "Hapus lead dari Klien a" });
    await user.click(remove);
    await answer(user, false);
    expect(deleteLead).not.toHaveBeenCalled();
    deleteLead.mockResolvedValueOnce({ success: false, error: "Lead gagal dihapus." });
    await user.click(remove);
    await answer(user, true);
    expect(await screen.findByText("Lead gagal dihapus.")).toBeInTheDocument();
    await waitFor(() => expect(remove).not.toHaveAttribute("aria-disabled"));
    await user.click(remove);
    await answer(user, true);
    expect(await screen.findByText(/lead dihapus/)).toBeInTheDocument();
  });

  it("keeps the search in the address and starts it at the first page", async () => {
    search = "q=lama&page=2";
    const { user } = setup([lead("a")], 60);
    const field = screen.getByRole("searchbox", { name: "Cari lead" });
    expect(field).toHaveValue("lama");
    await user.clear(field);
    await user.type(field, "budi & sari{Enter}");
    await waitFor(() => expect(replace).toHaveBeenLastCalledWith("/admin/leads?q=budi+%26+sari", { scroll: false }));
  });

  it("changes the page without losing the search", async () => {
    search = "q=budi&page=2";
    const { user } = setup([lead("a")], 60);
    await user.click(screen.getByRole("button", { name: /berikut/i }));
    expect(replace).toHaveBeenLastCalledWith("/admin/leads?q=budi&page=3", { scroll: false });
    await user.click(screen.getByRole("button", { name: /sebelum/i }));
    expect(replace).toHaveBeenLastCalledWith("/admin/leads?q=budi", { scroll: false });
  });

  it("tells an empty inbox from a search without results", () => {
    const { unmount } = render(<LeadsList leads={{ items: [], page: 1, limit: 20, total: 0 }} deleteLead={vi.fn()} />);
    expect(screen.getByText("Belum ada lead")).toBeInTheDocument();
    unmount();
    search = "q=zzz";
    setup([]);
    expect(screen.getByText("Tidak ada lead yang cocok")).toBeInTheDocument();
  });
});

describe("conversations", () => {
  it("link to their messages", () => {
    render(
      <ConversationsList
        deleteConversation={vi.fn()}
        conversations={{ items: [{ id: "c1", title: "", messageCount: 3, createdAt: "2026-12-01T10:00:00Z", updatedAt: "2026-12-01T10:00:00Z" }], page: 1, limit: 20, total: 1 }}
      />,
    );
    expect(screen.getByRole("link", { name: /Tanpa judul.*3 pertanyaan/ })).toHaveAttribute("href", "/admin/chats/c1");
  });

  it("are deleted after a confirmation, and stay when that fails", async () => {
    const remove = vi.fn(async (): Promise<ActionResult<null>> => ({ success: false, error: "Percakapan gagal dihapus." }));
    render(<DeleteConversationButton id="c1" deleteConversation={remove} />);
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Hapus percakapan" }));
    await answer(user, false);
    expect(remove).not.toHaveBeenCalled();
    await user.click(screen.getByRole("button", { name: "Hapus percakapan" }));
    await answer(user, true);
    expect(await screen.findByText("Percakapan gagal dihapus.")).toBeInTheDocument();
    expect(remove).toHaveBeenCalledWith("c1");
  });
});
