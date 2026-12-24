import "@testing-library/jest-dom/vitest";

import { vi } from "vitest";

// Server code asks for the language of the request. Outside a request there is
// none, so tests get the default language unless they replace this mock.
vi.mock("next/headers", () => ({
  headers: async () => new Headers(),
  cookies: async () => ({ get: () => undefined }),
}));
