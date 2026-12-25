import { beforeEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "@/lib/api-client";
import { clearAccessTokenCookie, setAccessTokenCookie } from "@/lib/auth";
import { changePasswordRequest, logoutAllRequest } from "@/lib/auth-api";
import { applySetCookieHeaders } from "@/lib/auth-cookies";

import { changePasswordAction, logoutAllAction } from "./actions";

vi.mock("@/lib/auth", () => ({ getAccessToken: async () => "token", setAccessTokenCookie: vi.fn(), clearAccessTokenCookie: vi.fn() }));
vi.mock("@/lib/auth-api", () => ({ changePasswordRequest: vi.fn(), logoutAllRequest: vi.fn() }));
vi.mock("@/lib/auth-cookies", () => ({ applySetCookieHeaders: vi.fn() }));
vi.mock("next/navigation", async (original) => ({
  ...(await original<typeof import("next/navigation")>()),
  redirect: (url: string) => {
    throw new Error(`redirect ${url}`);
  },
}));

const VALUES = { currentPassword: "lama lama lama", newPassword: "gunung laut merah 7", confirmPassword: "gunung laut merah 7" };

beforeEach(() => void vi.clearAllMocks());

describe("changePasswordAction", () => {
  it("keeps this browser signed in with the new session", async () => {
    vi.mocked(changePasswordRequest).mockResolvedValue({ data: { accessToken: "new", user: { id: "1", email: "a@example.com", roles: [] } }, setCookies: ["r=1"] });
    expect(await changePasswordAction(VALUES)).toMatchObject({ success: true, message: expect.stringContaining("Password diganti") });
    expect(changePasswordRequest).toHaveBeenCalledWith("token", VALUES.currentPassword, VALUES.newPassword);
    expect(applySetCookieHeaders).toHaveBeenCalledWith(["r=1"]);
    expect(setAccessTokenCookie).toHaveBeenCalledWith("new");
  });

  it("checks the input on the server too", async () => {
    expect(await changePasswordAction({ ...VALUES, confirmPassword: "beda" })).toMatchObject({ success: false, fieldErrors: { confirmPassword: expect.any(String) } });
    expect(changePasswordRequest).not.toHaveBeenCalled();
  });

  it("keeps the old session when the API refuses", async () => {
    vi.mocked(changePasswordRequest).mockRejectedValue(new ApiError("wrong password", 422, { message: "", code: "VALIDATION_ERROR" }));
    expect(await changePasswordAction(VALUES)).toMatchObject({ success: false });
    expect(setAccessTokenCookie).not.toHaveBeenCalled();
  });
});

describe("logoutAllAction", () => {
  it("ends this session too", async () => {
    vi.mocked(logoutAllRequest).mockResolvedValue({ data: null, setCookies: ["r=; Max-Age=0"] });
    await expect(logoutAllAction()).rejects.toThrow("redirect /login");
    expect(clearAccessTokenCookie).toHaveBeenCalled();
  });

  it("does not pretend when the API cannot be reached", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    vi.mocked(logoutAllRequest).mockRejectedValue(new TypeError("fetch failed"));
    expect(await logoutAllAction()).toMatchObject({ success: false, error: expect.stringContaining("Sesi gagal diakhiri") });
    expect(clearAccessTokenCookie).not.toHaveBeenCalled();
  });
});
