import { PUBLIC_API_URL } from "./env";
import type { Locale } from "./i18n/config";
import { visitorHeaders } from "./visitor";

export type ChatSession = {
  id: string;
  title: string;
  createdAt: string;
  updatedAt: string;
};

export type ChatSessionMessage = {
  id: string;
  chatId: string;
  userInput: string;
  responseText: string;
  model: string;
  createdAt: string;
};

export type ChatMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  createdAt: Date;
  /** The answer is still arriving. */
  streaming?: boolean;
  /** The answer ended before it was complete. */
  stopped?: boolean;
};

export type StreamResult = {
  chatId: string;
  model: string;
  /** The AI provider failed; the answer came from the knowledge base alone. */
  fallback: boolean;
};

export type StreamCallbacks = {
  onDelta: (text: string) => void;
  onComplete: (result: StreamResult) => void;
  onError: (error: Error) => void;
};

export class ChatError extends Error {
  constructor(readonly status: number) {
    super(`chat request failed: ${status}`);
    this.name = "ChatError";
  }
}

export function createMessage(role: ChatMessage["role"], content: string, streaming = false): ChatMessage {
  return { id: `${role}-${crypto.getRandomValues(new Uint32Array(2)).join("")}`, role, content, createdAt: new Date(), streaming };
}

/** Turns stored exchanges into the messages the chat window shows. */
export function toChatMessages(history: ChatSessionMessage[]): ChatMessage[] {
  return history.flatMap((entry) => {
    const createdAt = new Date(entry.createdAt);
    return [
      { id: `${entry.id}-q`, role: "user" as const, content: entry.userInput, createdAt },
      { id: `${entry.id}-a`, role: "assistant" as const, content: entry.responseText, createdAt },
    ];
  });
}

async function chatFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const response = await fetch(`${PUBLIC_API_URL}${path}`, {
    ...init,
    headers: { ...(init.body ? { "Content-Type": "application/json" } : {}), ...visitorHeaders() },
    cache: "no-store",
  });
  if (!response.ok) {
    throw new ChatError(response.status);
  }
  return response;
}

/** Sends a question and reports the answer as it streams in (Server-Sent Events). */
export async function askAssistantStream(
  request: { question: string; chatId: string | null; locale: Locale },
  callbacks: StreamCallbacks,
  signal?: AbortSignal,
): Promise<void> {
  let result: StreamResult | null = null;
  try {
    const response = await chatFetch("/api/v1/chat/stream", {
      method: "POST",
      body: JSON.stringify({ ...request, chatId: request.chatId ?? undefined }),
      signal,
    });
    if (!response.body) {
      throw new Error("this browser cannot read streamed responses");
    }

    const processLine = (line: string) => {
      if (!line.startsWith("data:")) return;
      let chunk: { text?: string; done?: boolean; chatId?: string; model?: string; fallback?: boolean };
      try {
        chunk = JSON.parse(line.slice(5));
      } catch {
        return; // a malformed event must not lose the rest of the answer
      }
      if (chunk.done) {
        result = { chatId: chunk.chatId ?? "", model: chunk.model ?? "", fallback: chunk.fallback === true };
      } else if (chunk.text) {
        callbacks.onDelta(chunk.text);
      }
    };

    const reader = response.body.getReader();
    const decoder = new TextDecoder();
    let buffer = "";
    for (;;) {
      const { done, value } = await reader.read();
      buffer += done ? decoder.decode() : decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = done ? "" : (lines.pop() ?? "");
      lines.forEach(processLine);
      if (done) break;
    }
    if (!result) {
      throw new Error("the answer ended early");
    }
  } catch (error) {
    if (signal?.aborted) return;
    callbacks.onError(error instanceof Error ? error : new Error(String(error)));
    return;
  }
  callbacks.onComplete(result);
}

export async function listSessions(): Promise<ChatSession[]> {
  const response = await chatFetch("/api/v1/chats");
  return ((await response.json()) as { data: ChatSession[] }).data;
}

export async function getSessionMessages(sessionId: string): Promise<ChatSessionMessage[]> {
  const response = await chatFetch(`/api/v1/chats/${encodeURIComponent(sessionId)}/messages`);
  return ((await response.json()) as { data: ChatSessionMessage[] }).data;
}

export async function deleteSession(sessionId: string): Promise<void> {
  await chatFetch(`/api/v1/chats/${encodeURIComponent(sessionId)}`, { method: "DELETE" });
}
