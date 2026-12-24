import { revalidatePath, updateTag } from "next/cache";
import { redirect } from "next/navigation";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

import { ApiError } from "./api-client";
import type { Translate } from "./i18n/translator";
import { runAction, runValidatedAction } from "./server-action";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), updateTag: vi.fn() }));
vi.mock("next/headers", () => ({ headers: async () => new Headers(locale ? { "x-locale": locale } : {}), cookies: async () => ({ get: () => undefined }) }));

let locale = "";

const options = {
  fallback: "errors.unreachable",
  revalidate: ["/admin"],
  changesKnowledge: true,
  message: "content.skills.created",
} satisfies Parameters<typeof runAction>[1];

describe("runAction", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    locale = "";
  });

  it("refreshes the admin page and the public knowledge base after a change", async () => {
    await expect(runAction(async () => 1, options)).resolves.toEqual({ success: true, data: 1, message: "Keahlian ditambahkan." });
    expect(updateTag).toHaveBeenCalledWith("knowledge-base");
    expect(revalidatePath).toHaveBeenCalledWith("/admin");
  });

  it("leaves the public cache alone when nothing public changed", async () => {
    await runAction(async () => 1, { fallback: options.fallback });
    expect(updateTag).not.toHaveBeenCalled();
  });

  it("translates field errors and refreshes nothing on failure", async () => {
    const failure = new ApiError("invalid request payload", 400, { details: { name: "is required" } });
    await expect(runAction(() => Promise.reject(failure), options)).resolves.toEqual({
      success: false,
      error: "Periksa kembali data yang diisi.",
      fieldErrors: { name: "Wajib diisi" },
    });
    expect(updateTag).not.toHaveBeenCalled();
    expect(revalidatePath).not.toHaveBeenCalled();
  });

  it("hides the details of an unexpected failure", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const result = await runAction(() => Promise.reject(new TypeError("fetch failed")), options);
    expect(result).toMatchObject({ success: false, error: "Server tidak dapat dijangkau. Coba lagi sebentar lagi." });
    expect(log).toHaveBeenCalled();
    log.mockRestore();
  });
});

describe("in English", () => {
  it("answers in the language of the page", async () => {
    locale = "en";
    const failure = new ApiError("invalid credentials", 401);
    await expect(runAction(() => Promise.reject(failure), options)).resolves.toMatchObject({ error: "Wrong email or password." });
    await expect(runAction(async () => 1, options)).resolves.toMatchObject({ message: "Skill added." });
    locale = "";
  });
});

describe("Next.js control flow", () => {
  it("passes a redirect on instead of reporting a failure", async () => {
    await expect(runAction(async () => redirect("/login"), options)).rejects.toThrow("NEXT_REDIRECT");
  });
});

describe("runValidatedAction", () => {
  it("does not run the task with invalid input", async () => {
    const task = vi.fn();
    const schema = (t: Translate) => z.object({ name: z.string().min(2, t("errors.field.minCharacters", { n: 2 })) });
    await expect(runValidatedAction(schema, { name: "a" }, task, options)).resolves.toEqual({
      success: false,
      error: "Periksa kembali data yang diisi.",
      fieldErrors: { name: "Minimal 2 karakter" },
    });
    expect(task).not.toHaveBeenCalled();
  });
});
