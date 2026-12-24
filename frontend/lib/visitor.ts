const STORAGE_KEY = "tany_visitor_token";
const VISITOR_HEADER = "X-Visitor-Token";
const TOKEN_PATTERN = /^[A-Za-z0-9_-]{32,128}$/;

// Used when storage is blocked: conversations then last as long as the page.
let memoryToken: string | null = null;

function generateToken(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(32));
  return btoa(String.fromCharCode(...bytes)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

/**
 * Random secret that proves which conversations belong to this browser. It is
 * created on the first chat request and says nothing about the visitor.
 */
export function getVisitorToken(): string {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored && TOKEN_PATTERN.test(stored)) return stored;
    const token = memoryToken ?? generateToken();
    localStorage.setItem(STORAGE_KEY, token);
    return token;
  } catch {
    memoryToken ??= generateToken();
    return memoryToken;
  }
}

/** True once this browser has had a reason to create a token. */
export function hasVisitorToken(): boolean {
  try {
    return localStorage.getItem(STORAGE_KEY) !== null;
  } catch {
    return memoryToken !== null;
  }
}

export function visitorHeaders(): Record<string, string> {
  return { [VISITOR_HEADER]: getVisitorToken() };
}
