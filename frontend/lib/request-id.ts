export const REQUEST_ID_HEADER = "x-request-id";

// The same rule as in the API, which replaces anything else.
const PATTERN = /^[A-Za-z0-9._-]{1,128}$/;

/** The ID that connects the log lines of one request, here and in the API. */
export function requestIdOf(headers: Pick<Headers, "get">): string {
  const given = headers.get(REQUEST_ID_HEADER) ?? "";
  return PATTERN.test(given) ? given : crypto.randomUUID();
}
