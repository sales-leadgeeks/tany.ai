import { afterEach, describe, expect, it, vi } from "vitest";

import { askAssistantStream, ChatError, createMessage, listSessions, toChatMessages } from "./chat";
import { PUBLIC_API_URL } from "./env";
import { getVisitorToken } from "./visitor";

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("chat messages", () => {
  it("get a unique ID", () => {
    const first = createMessage("user", "Halo");
    const second = createMessage("user", "Halo");
    expect(first).toMatchObject({ role: "user", content: "Halo", streaming: false });
    expect(first.id).not.toBe(second.id);
  });

  it("include the question and the answer of every stored exchange", () => {
    const createdAt = "2026-12-24T08:00:00Z";
    const messages = toChatMessages([
      { id: "1", chatId: "c", userInput: "Apa?", responseText: "Ini.", model: "m", createdAt },
      { id: "2", chatId: "c", userInput: "Lalu?", responseText: "Itu.", model: "m", createdAt },
    ]);
    expect(messages.map(({ role, content }) => [role, content])).toEqual([
      ["user", "Apa?"],
      ["assistant", "Ini."],
      ["user", "Lalu?"],
      ["assistant", "Itu."],
    ]);
    expect(new Set(messages.map((message) => message.id)).size).toBe(4);
  });
});

describe("listSessions", () => {
  it("identifies the visitor and unwraps the data", async () => {
    const fetchMock = vi.fn().mockResolvedValue(Response.json({ data: [{ id: "s1" }] }));
    vi.stubGlobal("fetch", fetchMock);
    await expect(listSessions()).resolves.toEqual([{ id: "s1" }]);
    expect(fetchMock).toHaveBeenCalledWith(
      `${PUBLIC_API_URL}/api/v1/chats`,
      expect.objectContaining({ headers: { "X-Visitor-Token": getVisitorToken() } }),
    );
  });

  it("reports the status of a failure", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("busy", { status: 429 })));
    await expect(listSessions()).rejects.toMatchObject({ name: "ChatError", status: 429 });
  });
});

describe("askAssistantStream", () => {
  function streamOf(reads: (string | Uint8Array)[]): Response {
    const encoder = new TextEncoder();
    const body = new ReadableStream<Uint8Array>({
      start(controller) {
        for (const read of reads) controller.enqueue(typeof read === "string" ? encoder.encode(read) : read);
        controller.close();
      },
    });
    return new Response(body, { status: 200 });
  }

  async function run(response: Response | Error, chatId: string | null = null, signal?: AbortSignal) {
    const fetchMock = vi.fn(async () => {
      if (response instanceof Error) throw response;
      return response;
    });
    vi.stubGlobal("fetch", fetchMock);
    const deltas: string[] = [];
    const onComplete = vi.fn();
    const onError = vi.fn();
    await askAssistantStream({ question: "Halo", chatId, locale: "en" }, { onDelta: (text) => deltas.push(text), onComplete, onError }, signal);
    return { deltas, onComplete, onError, fetchMock };
  }

  const done = { done: true, chatId: "c1", model: "m1" };
  const result = { chatId: "c1", model: "m1", fallback: false };
  const ev = (event: object) => `data: ${JSON.stringify(event)}`;

  it("sends the question with the conversation and the visitor token", async () => {
    const { fetchMock } = await run(streamOf([ev(done)]), "c1");
    expect(fetchMock).toHaveBeenCalledWith(
      `${PUBLIC_API_URL}/api/v1/chat/stream`,
      expect.objectContaining({
        method: "POST",
        body: JSON.stringify({ question: "Halo", chatId: "c1", locale: "en" }),
        headers: { "Content-Type": "application/json", "X-Visitor-Token": getVisitorToken() },
      }),
    );
  });

  it("handles multiple events in one read", async () => {
    const { deltas, onComplete, onError } = await run(
      streamOf([`${ev({ text: "a" })}\n\n${ev({ text: "b" })}\n\n${ev(done)}\n\n`]),
    );
    expect(deltas).toEqual(["a", "b"]);
    expect(onComplete).toHaveBeenCalledExactlyOnceWith(result);
    expect(onError).not.toHaveBeenCalled();
  });

  it("handles an event split across two reads", async () => {
    const full = ev({ text: "halo dunia" });
    const { deltas, onComplete } = await run(
      streamOf([`${ev({ text: "x" })}\n\n${full.slice(0, 12)}`, `${full.slice(12)}\n\n${ev(done)}\n\n`]),
    );
    expect(deltas).toEqual(["x", "halo dunia"]);
    expect(onComplete).toHaveBeenCalledExactlyOnceWith(result);
  });

  it("handles a character split across two reads", async () => {
    const bytes = new TextEncoder().encode(`${ev({ text: "é" })}\n\n${ev(done)}\n\n`);
    const middle = bytes.indexOf(0xc3) + 1;
    const { deltas } = await run(streamOf([bytes.slice(0, middle), bytes.slice(middle)]));
    expect(deltas).toEqual(["é"]);
  });

  it("flushes a final event without a trailing newline", async () => {
    const { deltas, onComplete } = await run(
      streamOf([`${ev({ text: "a" })}\n\n${ev({ text: "b" })}\n\n`, ev({ ...done, fallback: true })]),
    );
    expect(deltas).toEqual(["a", "b"]);
    expect(onComplete).toHaveBeenCalledExactlyOnceWith({ ...result, fallback: true });
  });

  it("skips a malformed event", async () => {
    const { deltas, onComplete } = await run(streamOf([`data: {oops\n\n${ev({ text: "a" })}\n\n${ev(done)}\n\n`]));
    expect(deltas).toEqual(["a"]);
    expect(onComplete).toHaveBeenCalledOnce();
  });

  it("reports a stream that ends without its final event", async () => {
    const { deltas, onComplete, onError } = await run(streamOf([`${ev({ text: "a" })}\n\n`]));
    expect(deltas).toEqual(["a"]);
    expect(onComplete).not.toHaveBeenCalled();
    expect(onError).toHaveBeenCalledOnce();
  });

  it("reports the status of a rejected request", async () => {
    const { onError } = await run(new Response("{}", { status: 429 }));
    expect(onError).toHaveBeenCalledExactlyOnceWith(expect.any(ChatError));
    expect(onError.mock.calls[0][0].status).toBe(429);
  });

  it("stays silent after an abort", async () => {
    const { onComplete, onError } = await run(new DOMException("aborted", "AbortError"), null, AbortSignal.abort());
    expect(onComplete).not.toHaveBeenCalled();
    expect(onError).not.toHaveBeenCalled();
  });
});
