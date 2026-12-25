import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { fireEvent, render, screen } from "@/tests/helpers/render";

import { ToastProvider, useToast } from "../ToastProvider";

let pathname = "/admin/leads";
vi.mock("next/navigation", () => ({ usePathname: () => pathname }));

function Page({ toast }: { toast: Parameters<ReturnType<typeof useToast>>[0] }) {
  const push = useToast();
  return <button onClick={() => push(toast)}>Go</button>;
}

async function show(toast: Parameters<ReturnType<typeof useToast>>[0]) {
  const user = userEvent.setup();
  render(
    <ToastProvider>
      <Page toast={toast} />
    </ToastProvider>,
  );
  await user.click(screen.getByRole("button", { name: "Go" }));
  const clock = document.querySelector(".toast-clock");
  return { user, clock };
}

describe("a toast", () => {
  beforeEach(() => {
    pathname = "/admin/leads";
  });

  it("goes when its time line has run out", async () => {
    const { clock } = await show({ type: "success", message: "Tersimpan." });
    expect(screen.getByRole("status")).toHaveTextContent("Tersimpan.");
    // React listens to the prefixed name when the browser does not know the plain one.
    for (const name of ["animationend", "webkitAnimationEnd"]) fireEvent(clock!, new Event(name, { bubbles: true }));
    expect(screen.queryByText("Tersimpan.")).toBeNull();
  });

  it("stays after a click, shows its details, and can be closed", async () => {
    const { user } = await show({ type: "success", message: "2 lead dihapus.", details: ["Budi", "Sari"] });
    const toast = screen.getByRole("button", { name: /2 lead dihapus/ });
    expect(toast).toHaveAttribute("aria-expanded", "false");
    await user.click(toast);
    expect(toast).toHaveAttribute("aria-expanded", "true");
    expect(screen.getByText("Sari")).toBeInTheDocument();
    expect(document.querySelector(".toast-clock")).toBeNull();
    await user.click(screen.getByRole("button", { name: "Tutup pesan" }));
    expect(screen.queryByText("2 lead dihapus.")).toBeNull();
  });

  it("does not time out when it reports an error", async () => {
    const { clock } = await show({ type: "error", message: "Gagal." });
    expect(clock).toBeNull();
    expect(screen.getByText("Gagal.")).toBeInTheDocument();
  });

  it("does not follow to another page when it was kept open", async () => {
    const app = () => (
      <ToastProvider>
        <Page toast={{ type: "error", message: "Gagal." }} />
      </ToastProvider>
    );
    const { rerender } = render(app());
    await userEvent.click(screen.getByRole("button", { name: "Go" }));
    rerender(app());
    expect(screen.getByText("Gagal.")).toBeInTheDocument();
    pathname = "/admin/services";
    rerender(app());
    expect(screen.queryByText("Gagal.")).toBeNull();
  });

  it("makes room for newer ones", async () => {
    const { user } = await show({ type: "success", message: "Lagi." });
    for (let i = 0; i < 4; i += 1) await user.click(screen.getByRole("button", { name: "Go" }));
    expect(screen.getAllByText("Lagi.")).toHaveLength(3);
  });
});
