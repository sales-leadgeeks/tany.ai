import { beforeEach, describe, expect, it, vi } from "vitest";

import { ApiError } from "@/lib/api-client";

import { getJobStatusAction, syncExternalSourceAction } from "./actions";

const syncExternalSourceMock = vi.fn();
const fetchJobMock = vi.fn();
const revalidatePathMock = vi.fn();

vi.mock("next/cache", () => ({
  revalidatePath: (...args: unknown[]) => revalidatePathMock(...args),
  updateTag: vi.fn(),
}));

vi.mock("@/lib/admin-api", () => ({
  syncExternalSource: (...args: unknown[]) => syncExternalSourceMock(...args),
  fetchJob: (...args: unknown[]) => fetchJobMock(...args),
  setExternalItemVisibility: vi.fn(),
}));

describe("integrations actions", () => {
  beforeEach(() => {
    syncExternalSourceMock.mockReset();
    fetchJobMock.mockReset();
    revalidatePathMock.mockReset();
  });

  it("maps 409 on sync to an Indonesian message", async () => {
    syncExternalSourceMock.mockRejectedValue(new ApiError("another sync or reindex is already running", 409));

    const result = await syncExternalSourceAction("source-1");

    expect(result).toMatchObject({
      success: false,
      error: "Sinkronisasi atau pembaruan data lain sedang berjalan. Coba lagi setelah selesai.",
    });
  });

  it("returns the sync outcome and revalidates", async () => {
    syncExternalSourceMock.mockResolvedValue({ message: "ok", itemsUpserted: 1 });

    const result = await syncExternalSourceAction("source-1");

    expect(result.success).toBe(true);
    expect(revalidatePathMock).toHaveBeenCalledWith("/admin/integrations");
  });

  it("translates known API messages and keeps unknown ones", async () => {
    syncExternalSourceMock.mockRejectedValue(new ApiError("source disabled", 400));

    expect(await syncExternalSourceAction("source-1")).toMatchObject({
      success: false,
      error: "Sumber ini sedang dinonaktifkan.",
    });

    syncExternalSourceMock.mockRejectedValue(new ApiError("pesan baru", 400));
    expect(await syncExternalSourceAction("source-1")).toMatchObject({ success: false, error: "pesan baru" });
  });

  it("returns the job without revalidating", async () => {
    const job = { id: "job-1", type: "external_sync", status: "running" };
    fetchJobMock.mockResolvedValue(job);

    expect(await getJobStatusAction("job-1")).toMatchObject({ success: true, data: job });
    expect(revalidatePathMock).not.toHaveBeenCalled();
  });

  it("maps a 404 job to data null", async () => {
    fetchJobMock.mockRejectedValue(new ApiError("not found", 404));

    expect(await getJobStatusAction("job-1")).toMatchObject({ success: true, data: null });
    expect(revalidatePathMock).not.toHaveBeenCalled();
  });

  it("returns an error for other job failures", async () => {
    fetchJobMock.mockRejectedValue(new ApiError("boom", 500));

    expect(await getJobStatusAction("job-1")).toMatchObject({ success: false, error: "boom" });
  });
});
