// @vitest-environment node
import { SignJWT } from "jose";
import { beforeEach, describe, expect, it, vi } from "vitest";

import { resetJwtSecretCacheForTests, verifyAccessToken } from "./jwt-verify";

const SECRET = "a".repeat(32);

function sign(secret: string, expiresIn: string, claims: Record<string, unknown> = {}) {
  return new SignJWT({ email: "admin@example.com", roles: ["admin"], ...claims })
    .setProtectedHeader({ alg: "HS256" })
    .setSubject("user-1")
    .setExpirationTime(expiresIn)
    .sign(new TextEncoder().encode(secret));
}

describe("verifyAccessToken", () => {
  beforeEach(() => {
    vi.stubEnv("JWT_SECRET", SECRET);
    resetJwtSecretCacheForTests();
  });

  it("returns the claims of a valid token", async () => {
    const payload = await verifyAccessToken(await sign(SECRET, "5m"));
    expect(payload).toMatchObject({ sub: "user-1", email: "admin@example.com", roles: ["admin"] });
    expect(payload?.exp).toBeGreaterThan(Date.now() / 1000);
  });

  it("rejects a token signed with another secret", async () => {
    expect(await verifyAccessToken(await sign("b".repeat(32), "5m"))).toBeNull();
  });

  it("rejects an expired token", async () => {
    expect(await verifyAccessToken(await sign(SECRET, "-1m"))).toBeNull();
  });

  it("rejects a tampered payload and an unsigned token", async () => {
    const token = await sign(SECRET, "5m", { roles: ["viewer"] });
    const [header, , signature] = token.split(".");
    const forged = Buffer.from(JSON.stringify({ roles: ["admin"], exp: 9999999999 })).toString("base64url");
    expect(await verifyAccessToken(`${header}.${forged}.${signature}`)).toBeNull();

    const none = Buffer.from(JSON.stringify({ alg: "none" })).toString("base64url");
    expect(await verifyAccessToken(`${none}.${forged}.`)).toBeNull();
  });

  it("rejects malformed input", async () => {
    expect(await verifyAccessToken("")).toBeNull();
    expect(await verifyAccessToken("invalid")).toBeNull();
  });

  it("fails closed when JWT_SECRET is missing", async () => {
    const token = await sign(SECRET, "5m");
    vi.stubEnv("JWT_SECRET", "");
    resetJwtSecretCacheForTests();
    expect(await verifyAccessToken(token)).toBeNull();
  });
});
