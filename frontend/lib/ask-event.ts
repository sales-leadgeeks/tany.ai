import type { Origin } from "./motion";

/** Lets a line of the page ask its own question in the chat. */
const ASK = "tany:ask";

type Ask = { question: string; origin?: Origin };

export function ask(detail: Ask): void {
  window.dispatchEvent(new CustomEvent<Ask>(ASK, { detail }));
}

export function onAsk(listener: (detail: Ask) => void): () => void {
  const handle = (event: Event) => listener((event as CustomEvent<Ask>).detail);
  window.addEventListener(ASK, handle);
  return () => window.removeEventListener(ASK, handle);
}
