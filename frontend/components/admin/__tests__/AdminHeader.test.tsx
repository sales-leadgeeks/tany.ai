import { act, fireEvent, render, screen } from "@/tests/helpers/render";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { AdminHeader } from "../AdminHeader";

vi.mock("next/navigation", () => ({
  usePathname: () => "/admin",
}));
vi.mock("../LogoutButton", () => ({ LogoutButton: () => <button>Keluar</button> }));
vi.mock("../../ThemeToggle", () => ({ ThemeToggle: () => <button>Tema</button> }));

let mqlListeners: Array<(e: { matches: boolean }) => void> = [];

beforeEach(() => {
  mqlListeners = [];
  window.matchMedia = vi.fn().mockImplementation(() => ({
    matches: false,
    addEventListener: (_: string, cb: (e: { matches: boolean }) => void) => mqlListeners.push(cb),
    removeEventListener: (_: string, cb: (e: { matches: boolean }) => void) => {
      mqlListeners = mqlListeners.filter((l) => l !== cb);
    },
  })) as unknown as typeof window.matchMedia;
});

afterEach(() => {
  document.body.style.overflow = "";
});

function open() {
  render(<AdminHeader email="a@b.c" pages={["dashboard", "services"]} />);
  const trigger = screen.getByRole("button", { name: "Buka navigasi" });
  fireEvent.click(trigger);
  return trigger;
}

describe("AdminHeader mobile drawer", () => {
  it("opens as a modal dialog, focuses close button and locks scroll", () => {
    open();
    const dialog = screen.getByRole("dialog");
    expect(dialog).toHaveAttribute("aria-modal", "true");
    expect(document.body.contains(dialog)).toBe(true);
    expect(screen.getByRole("button", { name: "Tutup navigasi" })).toHaveFocus();
    expect(document.body.style.overflow).toBe("hidden");
  });

  it("closes on Escape, restores focus and scroll", () => {
    const trigger = open();
    fireEvent.keyDown(document, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(trigger).toHaveFocus();
    expect(document.body.style.overflow).toBe("");
  });

  it("closes on backdrop click", () => {
    open();
    const backdrop = document.querySelector<HTMLElement>("div.fixed.inset-0");
    expect(backdrop).not.toBeNull();
    fireEvent.click(backdrop!);
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("closes when the viewport reaches lg", () => {
    open();
    act(() => mqlListeners.forEach((l) => l({ matches: true })));
    expect(screen.queryByRole("dialog")).toBeNull();
    expect(document.body.style.overflow).toBe("");
  });

  it("traps Tab and Shift+Tab inside the panel", () => {
    open();
    const dialog = screen.getByRole("dialog");
    const close = screen.getByRole("button", { name: "Tutup navigasi" });
    const links = screen.getAllByRole("link");
    const last = links[links.length - 1];

    last.focus();
    fireEvent.keyDown(last, { key: "Tab" });
    expect(close).toHaveFocus();

    fireEvent.keyDown(close, { key: "Tab", shiftKey: true });
    expect(last).toHaveFocus();
    expect(dialog.contains(document.activeElement)).toBe(true);
  });
});
