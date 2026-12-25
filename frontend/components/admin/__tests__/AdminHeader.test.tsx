import { act, fireEvent, render, screen, within } from "@/tests/helpers/render";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { AdminHeader } from "../AdminHeader";

vi.mock("next/navigation", () => ({
  usePathname: () => "/admin/services",
}));
vi.mock("../LogoutButton", () => ({ LogoutButton: () => <button>Keluar</button> }));
vi.mock("../../ThemeToggle", () => ({ ThemeToggle: () => <button>Tema</button> }));

let onWidthChange: Array<(event: { matches: boolean }) => void> = [];

beforeEach(() => {
  onWidthChange = [];
  window.matchMedia = vi.fn().mockImplementation(() => ({
    matches: false,
    addEventListener: (_: string, listener: (event: { matches: boolean }) => void) => onWidthChange.push(listener),
    removeEventListener: () => {},
  })) as unknown as typeof window.matchMedia;
});

function open() {
  render(<AdminHeader email="a@b.c" pages={["dashboard", "services", "leads"]} />);
  fireEvent.click(screen.getByRole("button", { name: "Buka navigasi" }));
  return screen.getByRole("dialog", { name: "Navigasi admin" });
}

// The browser itself keeps the focus inside a modal dialog and gives it back. That is
// tested in tests/e2e/keyboard.spec.ts.
describe("AdminHeader menu on a phone", () => {
  it("lists the pages of the account and shows where the reader is", () => {
    const menu = within(open());
    expect(menu.getAllByRole("link").map((link) => link.textContent)).toEqual(["Dasbor", "Lead", "Layanan", "Lihat situs publik"]);
    expect(menu.getByRole("link", { name: "Layanan" })).toHaveAttribute("aria-current", "page");
    expect(menu.getByRole("list", { name: "Dari pengunjung" })).toContainElement(menu.getByRole("link", { name: "Lead" }));
  });

  it("closes with its button, on the backdrop and after a choice", () => {
    const dialog = open();
    const reopen = () => fireEvent.click(screen.getByRole("button", { name: "Buka navigasi", hidden: true }));
    fireEvent.click(within(dialog).getByRole("button", { name: "Tutup navigasi" }));
    expect(screen.queryByRole("dialog")).toBeNull();

    reopen();
    fireEvent.click(within(dialog).getByText("tany.ai"));
    expect(screen.getByRole("dialog")).toBe(dialog);
    fireEvent.click(dialog);
    expect(screen.queryByRole("dialog")).toBeNull();

    reopen();
    fireEvent.click(within(dialog).getByRole("link", { name: "Lead" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("closes when the menu beside the page appears", () => {
    open();
    act(() => onWidthChange.forEach((listener) => listener({ matches: true })));
    expect(screen.queryByRole("dialog")).toBeNull();
  });
});
