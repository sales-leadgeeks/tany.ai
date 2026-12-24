import { describe, expect, it, vi } from "vitest";
import { act, fireEvent, render, screen, waitFor } from "@/tests/helpers/render";
import userEvent from "@testing-library/user-event";

import { ChatInput } from "./ChatInput";

describe("ChatInput", () => {
  it("memanggil onSend ketika form disubmit", async () => {
    const handleSend = vi.fn();
    const user = userEvent.setup();

    render(<ChatInput onSend={handleSend} />);

    const textarea = screen.getByPlaceholderText(
      /tanyakan layanan, harga/i,
    ) as HTMLTextAreaElement;
    await user.type(textarea, "Apa layanan andalanmu?");

    await user.click(screen.getByRole("button", { name: /kirim/i }));

    expect(handleSend).toHaveBeenCalledWith("Apa layanan andalanmu?");
    expect(textarea.value).toBe("");
  });

  const getTextarea = () =>
    screen.getByPlaceholderText(/tanyakan layanan, harga/i) as HTMLTextAreaElement;

  it("tidak fokus pada render awal", () => {
    render(<ChatInput onSend={vi.fn()} />);
    expect(document.activeElement).not.toBe(getTextarea());
  });

  it("Enter mengirim teks yang di-trim sekali dan mengosongkan input", async () => {
    const handleSend = vi.fn();
    const user = userEvent.setup();
    render(<ChatInput onSend={handleSend} />);
    const textarea = getTextarea();
    await user.type(textarea, "  halo  {Enter}");
    expect(handleSend).toHaveBeenCalledTimes(1);
    expect(handleSend).toHaveBeenCalledWith("halo");
    await waitFor(() => expect(textarea.value).toBe(""));
  });

  it("dua Enter sebelum onSend selesai hanya mengirim sekali", async () => {
    let resolve!: () => void;
    const handleSend = vi.fn(
      () => new Promise<void>((r) => { resolve = r; }),
    );
    render(<ChatInput onSend={handleSend} />);
    const textarea = getTextarea();
    fireEvent.change(textarea, { target: { value: "halo" } });
    fireEvent.keyDown(textarea, { key: "Enter" });
    fireEvent.keyDown(textarea, { key: "Enter" });
    expect(handleSend).toHaveBeenCalledTimes(1);
    await act(async () => {
      resolve();
    });
  });

  it("textarea fokus setelah pengiriman selesai", async () => {
    let resolve!: () => void;
    const handleSend = vi.fn(
      () => new Promise<void>((r) => { resolve = r; }),
    );
    render(<ChatInput onSend={handleSend} />);
    const textarea = getTextarea();
    fireEvent.change(textarea, { target: { value: "halo" } });
    fireEvent.keyDown(textarea, { key: "Enter" });
    await waitFor(() => expect(textarea.disabled).toBe(true));
    await act(async () => {
      resolve();
    });
    await waitFor(() => expect(document.activeElement).toBe(textarea));
  });

  it("Shift+Enter tidak mengirim", () => {
    const handleSend = vi.fn();
    render(<ChatInput onSend={handleSend} />);
    const textarea = getTextarea();
    fireEvent.change(textarea, { target: { value: "halo" } });
    fireEvent.keyDown(textarea, { key: "Enter", shiftKey: true });
    expect(handleSend).not.toHaveBeenCalled();
  });

  it("Enter saat komposisi tidak mengirim", () => {
    const handleSend = vi.fn();
    render(<ChatInput onSend={handleSend} />);
    const textarea = getTextarea();
    fireEvent.change(textarea, { target: { value: "halo" } });
    fireEvent.keyDown(textarea, { key: "Enter", isComposing: true });
    fireEvent.keyDown(textarea, { key: "Enter", keyCode: 229 });
    expect(handleSend).not.toHaveBeenCalled();
  });

  it("Enter pada input kosong tidak mengirim", () => {
    const handleSend = vi.fn();
    render(<ChatInput onSend={handleSend} />);
    const textarea = getTextarea();
    fireEvent.keyDown(textarea, { key: "Enter" });
    fireEvent.change(textarea, { target: { value: "   " } });
    fireEvent.keyDown(textarea, { key: "Enter" });
    expect(handleSend).not.toHaveBeenCalled();
  });

  it("'/' membuka menu perintah dan Escape menutupnya", async () => {
    const user = userEvent.setup();
    render(<ChatInput onSend={vi.fn()} />);
    const textarea = getTextarea();
    await user.click(textarea);
    await user.keyboard("/");
    expect(screen.getByText("Perintah cepat")).toBeTruthy();
    expect(textarea.value).toBe("");
    await user.keyboard("{Escape}");
    expect(screen.queryByText("Perintah cepat")).toBeNull();
    expect(document.activeElement).toBe(textarea);
  });

  it("menu perintah dapat dipakai dengan keyboard", async () => {
    const user = userEvent.setup();
    render(<ChatInput onSend={vi.fn()} />);
    const textarea = getTextarea();
    await user.click(textarea);
    await user.keyboard("/{ArrowDown}{Enter}");
    expect(textarea.value).toMatch(/konsultasi awal/);
    expect(document.activeElement).toBe(textarea);

    await user.clear(textarea);
    await user.keyboard("/b");
    expect(screen.queryByText("Perintah cepat")).toBeNull();
    expect(textarea.value).toBe("b");
  });
});
