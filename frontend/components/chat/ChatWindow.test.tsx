import { beforeEach, describe, expect, it, vi } from "vitest";
import { act, render, screen, waitFor, within } from "@/tests/helpers/render";
import userEvent from "@testing-library/user-event";

import { ask as askChat } from "@/lib/ask-event";
import * as chat from "@/lib/chat";
import type { Line } from "@/lib/marks";
import { getVisitorToken } from "@/lib/visitor";

import { ChatWindow } from "./ChatWindow";

vi.mock("@/lib/chat", async (importOriginal) => ({
  ...(await importOriginal<typeof chat>()),
  askAssistantStream: vi.fn(),
  listSessions: vi.fn(),
  getSessionMessages: vi.fn(),
  deleteSession: vi.fn(),
}));

const ask = vi.mocked(chat.askAssistantStream);
const listSessions = vi.mocked(chat.listSessions);
const getSessionMessages = vi.mocked(chat.getSessionMessages);

const intro = { greeting: "Halo! Saya asisten AI Tanya.", promise: "Jawabannya dari data pemilik.", suggestions: [{ topic: "price" as const, question: "Berapa harga layanannya?" }] };

function answerWith(text: string, fallback = false) {
  ask.mockImplementationOnce(async (_request, { onDelta, onComplete }) => {
    onDelta(text);
    onComplete({ chatId: "c1", model: "m", fallback });
  });
}

const conversation = () => within(screen.getByRole("region", { name: "Isi percakapan" }));

describe("ChatWindow", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    localStorage.clear();
    listSessions.mockResolvedValue([]);
  });

  it("answers a suggested question and renders its Markdown", async () => {
    answerWith("Mulai **IDR 5.000.000**");
    const user = userEvent.setup();
    render(<ChatWindow intro={intro} />);
    // A visitor who never chatted has nothing to load, and gets no token yet.
    expect(listSessions).not.toHaveBeenCalled();
    expect(localStorage.length).toBe(0);

    await user.click(screen.getByRole("button", { name: intro.suggestions[0].question }));

    expect(ask).toHaveBeenCalledWith({ question: intro.suggestions[0].question, chatId: null, locale: "id" }, expect.anything(), expect.any(AbortSignal));
    expect((await conversation().findByText("IDR 5.000.000")).tagName).toBe("STRONG");
    expect(screen.getByRole("status").textContent).toContain("Mulai");
    expect(localStorage.getItem("tany_last_session")).toBe("c1");
    expect(listSessions).toHaveBeenCalledOnce();
  });

  it("shows a typing indicator until the first words arrive", async () => {
    let callbacks!: chat.StreamCallbacks;
    let finish!: () => void;
    ask.mockImplementationOnce((_request, given) => {
      callbacks = given;
      return new Promise((resolve) => (finish = resolve));
    });
    const user = userEvent.setup();
    render(<ChatWindow intro={intro} />);
    await user.type(screen.getByRole("textbox"), "Halo{Enter}");

    expect(conversation().getByText("Asisten sedang mengetik…")).toBeTruthy();
    expect(screen.queryByRole("button", { name: /salin/i })).toBeNull();
    callbacks.onDelta("Hai");
    expect(await conversation().findByText("Hai")).toBeTruthy();
    expect(conversation().queryByText("Asisten sedang mengetik…")).toBeNull();
    callbacks.onComplete({ chatId: "c1", model: "m", fallback: false });
    finish();
    expect(await screen.findByRole("button", { name: /salin/i })).toBeTruthy();
  });

  it("retries a failed question without repeating it", async () => {
    ask.mockImplementationOnce(async (_request, { onError }) => onError(new chat.ChatError(500)));
    const user = userEvent.setup();
    render(<ChatWindow intro={intro} />);
    await user.type(screen.getByRole("textbox"), "Halo{Enter}");
    expect((await screen.findByRole("alert")).textContent).toContain("Jawaban gagal dibuat");

    answerWith("Hai juga");
    await user.click(screen.getByRole("button", { name: "Coba lagi" }));
    expect(await conversation().findByText("Hai juga")).toBeTruthy();
    expect(conversation().getAllByText("Halo")).toHaveLength(1);
    expect(screen.getByRole("alert").textContent).toBe("");
  });

  it("explains a rate limit", async () => {
    ask.mockImplementationOnce(async (_request, { onError }) => onError(new chat.ChatError(429)));
    const user = userEvent.setup();
    render(<ChatWindow intro={intro} />);
    await user.type(screen.getByRole("textbox"), "Halo{Enter}");
    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("Terlalu banyak pertanyaan"));
  });

  it("says when the answer came without the AI provider", async () => {
    answerWith("Ringkasan", true);
    const user = userEvent.setup();
    render(<ChatWindow intro={intro} />);
    await user.type(screen.getByRole("textbox"), "Halo{Enter}");
    await waitFor(() => expect(screen.getByRole("alert").textContent).toContain("Layanan AI sedang terganggu"));
    expect(screen.getByRole("button", { name: "Coba lagi" })).toBeTruthy();
  });

  it("restores the last conversation, including the answers", async () => {
    getVisitorToken();
    localStorage.setItem("tany_last_session", "c9");
    getSessionMessages.mockResolvedValue([
      { id: "1", chatId: "c9", userInput: "Tanya", responseText: "Jawab", model: "m", createdAt: "2026-12-24T08:00:00Z" },
    ]);
    render(<ChatWindow intro={intro} />);
    expect(await conversation().findByText("Tanya")).toBeTruthy();
    expect(conversation().getByText("Jawab")).toBeTruthy();
  });

  it("forgets a conversation that no longer exists", async () => {
    getVisitorToken();
    localStorage.setItem("tany_last_session", "gone");
    getSessionMessages.mockRejectedValue(new chat.ChatError(404));
    render(<ChatWindow intro={intro} />);
    await waitFor(() => expect(localStorage.getItem("tany_last_session")).toBeNull());
  });

  it("deletes a conversation after confirmation", async () => {
    getVisitorToken();
    const now = new Date().toISOString();
    listSessions.mockResolvedValue([{ id: "c1", title: "Harga", createdAt: now, updatedAt: now }]);
    vi.mocked(chat.deleteSession).mockResolvedValue();
    const user = userEvent.setup();
    render(<ChatWindow intro={intro} />);

    await user.click(screen.getByRole("button", { name: "Riwayat" }));
    const history = within(screen.getByRole("dialog", { name: "Riwayat percakapan" }));
    const button = await history.findByRole("button", { name: "Hapus percakapan Harga" });
    const question = { name: 'Hapus percakapan "Harga" beserta semua pesannya?' };
    await user.click(button);
    await user.click(within(screen.getByRole("dialog", question)).getByRole("button", { name: "Batal" }));
    expect(chat.deleteSession).not.toHaveBeenCalled();
    await user.click(button);
    await user.click(within(screen.getByRole("dialog", question)).getByRole("button", { name: "Hapus" }));
    expect(chat.deleteSession).toHaveBeenCalledWith("c1");
    await waitFor(() => expect(history.queryByText("Harga")).toBeNull());
  });

  it("marks the lines of the page that an answer names, until the next question", async () => {
    const lines: Line[] = [
      { kind: "service", id: "s1", name: "Landing Page" },
      { kind: "project", id: "p1", name: "Toko Batik" },
    ];
    const user = userEvent.setup();
    render(
      <>
        <ChatWindow intro={intro} lines={lines} />
        <ul>
          <li id="service-s1">Landing Page</li>
          <li id="project-p1">Toko Batik</li>
        </ul>
      </>,
    );
    const line = (id: string) => document.getElementById(id)!;

    answerWith("Coba **landing page**, mulai IDR 2.500.000.");
    await user.type(screen.getByRole("textbox"), "Harga?{Enter}");
    expect(await conversation().findByRole("link", { name: "landing page" })).toHaveAttribute("href", "#service-s1");
    expect(line("service-s1")).toHaveAttribute("data-marked");
    expect(line("project-p1")).not.toHaveAttribute("data-marked");
    expect(conversation().getByRole("link", { name: "Lihat 1 baris yang ditandai" })).toHaveAttribute("href", "#service-s1");

    answerWith("Contohnya Toko Batik.");
    await user.type(screen.getByRole("textbox"), "Contoh?{Enter}");
    await waitFor(() => expect(line("project-p1")).toHaveAttribute("data-marked"));
    expect(line("service-s1")).not.toHaveAttribute("data-marked");
  });

  it("answers a question that a line of the page asks", async () => {
    answerWith("Sekitar 2 minggu.");
    // jsdom does not scroll.
    window.scrollBy = vi.fn();
    render(<ChatWindow intro={intro} />);
    act(() => askChat({ question: "Berapa lama Landing Page?" }));
    expect(await conversation().findByText("Berapa lama Landing Page?")).toBeTruthy();
    expect(await conversation().findByText("Sekitar 2 minggu.")).toBeTruthy();
  });

  it("ends an answer that a new question interrupts", async () => {
    ask.mockImplementationOnce(() => new Promise(() => {}));
    render(<ChatWindow intro={intro} />);
    await userEvent.setup().click(screen.getByRole("button", { name: intro.suggestions[0].question }));
    expect(conversation().getByText("Asisten sedang mengetik…")).toBeTruthy();

    answerWith("Sekitar 2 minggu.");
    act(() => askChat({ question: "Berapa lama?" }));
    expect(await conversation().findByText("Sekitar 2 minggu.")).toBeTruthy();
    expect(conversation().queryByText("Asisten sedang mengetik…")).toBeNull();
    expect(conversation().getByText(/terhenti/)).toBeTruthy();
  });

  it("does not present half an answer as a whole one", async () => {
    ask.mockImplementationOnce((_request, { onDelta }) => {
      onDelta("Website mulai IDR");
      return new Promise(() => {});
    });
    const user = userEvent.setup();
    render(<ChatWindow intro={intro} />);
    await user.type(screen.getByRole("textbox"), "Harga?{Enter}");
    expect(await conversation().findByText("Website mulai IDR")).toBeTruthy();

    answerWith("Sekitar 2 minggu.");
    act(() => askChat({ question: "Berapa lama?" }));
    expect(await conversation().findByText("Sekitar 2 minggu.")).toBeTruthy();
    expect(conversation().getByText(/terhenti/)).toBeTruthy();
    expect(conversation().getAllByRole("button", { name: /salin/i })).toHaveLength(1);
  });

  it("marks the lines of an older answer when one of its names is followed", async () => {
    const user = userEvent.setup();
    const lines: Line[] = [
      { kind: "service", id: "s1", name: "Landing Page" },
      { kind: "project", id: "p1", name: "Toko Batik" },
    ];
    render(<><ChatWindow intro={intro} lines={lines} /><p id="service-s1" /><p id="project-p1" /></>);
    for (const [question, answer] of [["Harga?", "Landing Page mulai 2 juta."], ["Contoh?", "Toko Batik."]]) {
      answerWith(answer);
      await user.type(screen.getByRole("textbox"), `${question}{Enter}`);
      await conversation().findByText(question);
    }
    expect(document.getElementById("service-s1")).not.toHaveAttribute("data-marked");
    await user.click(conversation().getByRole("link", { name: "Landing Page" }));
    expect(document.getElementById("service-s1")).toHaveAttribute("data-marked");
    expect(document.getElementById("project-p1")).not.toHaveAttribute("data-marked");
  });
});
