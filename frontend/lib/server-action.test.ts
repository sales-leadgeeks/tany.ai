import { revalidatePath, updateTag } from "next/cache";
import { redirect } from "next/navigation";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { z } from "zod";

import { ApiError } from "./api-client";
import { runAction, runValidatedAction } from "./server-action";

vi.mock("next/cache", () => ({ revalidatePath: vi.fn(), updateTag: vi.fn() }));

const options = { fallback: "Gagal.", revalidate: ["/admin"], changesKnowledge: true, message: "Beres." };

describe("runAction", () => {
  beforeEach(() => vi.clearAllMocks());

  it("refreshes the admin page and the public knowledge base after a change", async () => {
    await expect(runAction(async () => 1, options)).resolves.toEqual({ success: true, data: 1, message: "Beres." });
    expect(updateTag).toHaveBeenCalledWith("knowledge-base");
    expect(revalidatePath).toHaveBeenCalledWith("/admin");
  });

  it("leaves the public cache alone when nothing public changed", async () => {
    await runAction(async () => 1, { fallback: "Gagal." });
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
    expect(result).toMatchObject({ success: false, error: "Gagal." });
    expect(log).toHaveBeenCalled();
    log.mockRestore();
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
    const schema = z.object({ name: z.string().min(2, "Terlalu pendek") });
    await expect(runValidatedAction(schema, { name: "a" }, "Periksa data.", task, options)).resolves.toEqual({
      success: false,
      error: "Periksa data.",
      fieldErrors: { name: "Terlalu pendek" },
    });
    expect(task).not.toHaveBeenCalled();
  });
});
