// Structured logs of the web server: one JSON object per line, like the API.
// Error messages can quote what someone typed, so personal data is masked.
const PATTERNS: [RegExp, string][] = [
  [/:\/\/[^/\s:@]*:[^/\s@]+@/g, "://[credentials]@"],
  [/\bbearer\s+[\w.~+/=-]+/gi, "Bearer [token]"],
  [/\beyJ[\w-]+\.[\w-]+\.[\w-]*/g, "[token]"],
  [/[\w.%+-]+@[\w-]+(?:\.[\w-]+)+/g, "[email]"],
  [/\+\d{1,3}[\s.-]?\d(?:[\s.-]?\d){6,12}\b|\b08\d{2}(?:[\s.-]?\d){6,9}\b/g, "[phone]"],
];

export function redact(text: string): string {
  return PATTERNS.reduce((result, [pattern, replacement]) => result.replace(pattern, replacement), text);
}

type Details = Record<string, string | number | boolean | undefined>;

/** Logs a failure with the request it belongs to. */
export function logError(event: string, error: unknown, details: Details = {}): void {
  const { message, stack, digest, cause } = describe(error);
  const line = { time: new Date().toISOString(), level: "ERROR", msg: event, ...details, error: message, cause, digest, stack };
  console.error(JSON.stringify(line, (_key, value: unknown) => (typeof value === "string" ? redact(value) : value)));
}

function describe(error: unknown): { message: string; stack?: string; digest?: string; cause?: string } {
  if (!(error instanceof Error)) return { message: String(error) };
  const { digest } = error as { digest?: unknown };
  return {
    message: error.message,
    stack: error.stack,
    digest: typeof digest === "string" ? digest : undefined,
    // fetch reports "fetch failed" and hides the reason here.
    cause: error.cause instanceof Error ? error.cause.message : undefined,
  };
}
