import { beforeEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "@/lib/api-client";
import { clearAccessTokenCookie, setAccessTokenCookie } from "@/lib/auth";
import { loginRequest } from "@/lib/auth-api";

import { loginAction } from "./actions";

vi.mock("server-only", () => ({}));
vi.mock("@/lib/auth", () => ({ setAccessTokenCookie: vi.fn(), clearAccessTokenCookie: vi.fn() }));
vi.mock("@/lib/auth-api", () => ({ loginRequest: vi.fn() }));
vi.mock("@/lib/auth-cookies", () => ({ applySetCookieHeaders: vi.fn() }));

const login = vi.mocked(loginRequest);

function form(values: Record<string, string>) {
  const data = new FormData();
  Object.entries(values).forEach(([name, value]) => data.set(name, value));
  return data;
}

describe("loginAction", () => {
  beforeEach(() => vi.clearAllMocks());

  it("checks the input before asking the API", async () => {
    await expect(loginAction(null, form({ email: "wrong", password: "" }))).resolves.toEqual({
      error: "Periksa kembali data yang diisi.",
      fieldErrors: { email: "Format email tidak valid", password: "Password wajib diisi" },
      email: "wrong",
    });
    expect(login).not.toHaveBeenCalled();
  });

  it("reports a refusal without repeating the password", async () => {
    login.mockRejectedValue(new ApiError("invalid credentials", 401));
    const state = await loginAction(null, form({ email: "admin@example.com", password: "wrong-password" }));
    expect(state).toEqual({ error: "Email atau password salah.", email: "admin@example.com" });
    expect(clearAccessTokenCookie).toHaveBeenCalled();
  });

  it.each([
    ["/admin/leads?page=2", "/admin/leads?page=2"],
    ["https://evil.example/admin", "/admin"],
    ["", "/admin"],
  ])("goes from next=%s to %s", async (next, target) => {
    login.mockResolvedValue({ data: { accessToken: "token", user: { id: "1", email: "", roles: [] } }, setCookies: [] });
    const attempt = loginAction(null, form({ email: "admin@example.com", password: "right", next }));
    await expect(attempt).rejects.toMatchObject({ digest: expect.stringContaining(`;${target};`) });
    expect(setAccessTokenCookie).toHaveBeenCalledWith("token");
  });
});
