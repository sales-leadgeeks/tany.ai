import { beforeEach, describe, expect, it, vi } from "vitest";
import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";

import * as chat from "@/lib/chat";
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

const intro = { greeting: "Halo! Saya asisten AI Tanya.", suggestions: ["Berapa harga layanannya?"] };

function answerWith(text: string, fallback = false) {
  ask.mockImplementationOnce(async (_question, _chatId, { onDelta, onComplete }) => {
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

    await user.click(screen.getByRole("button", { name: intro.suggestions[0] }));

    expect(ask).toHaveBeenCalledWith(intro.suggestions[0], null, expect.anything(), expect.any(AbortSignal));
    expect((await conversation().findByText("IDR 5.000.000")).tagName).toBe("STRONG");
    expect(screen.getByRole("status").textContent).toContain("Mulai");
    expect(localStorage.getItem("tany_last_session")).toBe("c1");
    expect(listSessions).toHaveBeenCalledOnce();
  });

  it("shows a typing indicator until the first words arrive", async () => {
    let callbacks!: chat.StreamCallbacks;
    let finish!: () => void;
    ask.mockImplementationOnce((_question, _chatId, given) => {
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
    ask.mockImplementationOnce(async (_question, _chatId, { onError }) => onError(new chat.ChatError(500)));
    const user = userEvent.setup();
    render(<ChatWindow intro={intro} />);
    await user.type(screen.getByRole("textbox"), "Halo{Enter}");
    expect((await screen.findByRole("alert")).textContent).toContain("terjadi kendala");

    answerWith("Hai juga");
    await user.click(screen.getByRole("button", { name: "Coba lagi" }));
    expect(await conversation().findByText("Hai juga")).toBeTruthy();
    expect(conversation().getAllByText("Halo")).toHaveLength(1);
    expect(screen.getByRole("alert").textContent).toBe("");
  });

  it("explains a rate limit", async () => {
    ask.mockImplementationOnce(async (_question, _chatId, { onError }) => onError(new chat.ChatError(429)));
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
    vi.spyOn(window, "confirm").mockReturnValueOnce(false).mockReturnValueOnce(true);
    const user = userEvent.setup();
    render(<ChatWindow intro={intro} />);

    const history = within(await screen.findByRole("complementary", { name: "Riwayat percakapan" }));
    const button = await history.findByRole("button", { name: "Hapus percakapan Harga" });
    await user.click(button);
    expect(chat.deleteSession).not.toHaveBeenCalled();
    await user.click(button);
    expect(chat.deleteSession).toHaveBeenCalledWith("c1");
    await waitFor(() => expect(history.queryByText("Harga")).toBeNull());
  });
});
