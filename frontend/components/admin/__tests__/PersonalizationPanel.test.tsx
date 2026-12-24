import { fireEvent, render, screen } from "@/tests/helpers/render";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";

import { PersonalizationPanel } from "../PersonalizationPanel";
import type { PersonalizationSummary } from "@/lib/types/admin";

const refreshMock = vi.fn();
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: refreshMock }) }));

const baseSummary: PersonalizationSummary = {
  enabled: true,
  provider: "gemini",
  model: "gemini-embedding-2",
  dimension: 1536,
  needsReindex: false,
  count: 10,
  weight: 0.5,
};

function setup(summary: Partial<PersonalizationSummary> = {}) {
  const updateWeight = vi.fn(async (w: number) => ({ success: true as const, data: w }));
  const reindex = vi.fn(async () => ({ success: true as const, data: { jobId: "j1" } as never }));
  const reset = vi.fn(async () => ({ success: true as const, data: null }));
  const getJobStatus = vi.fn(async () => ({
    success: true as const,
    data: { id: "j1", type: "reindex", status: "succeeded" as const },
  }));
  render(
    <PersonalizationPanel
      summary={{ ...baseSummary, ...summary }}
      updateWeight={updateWeight}
      reindex={reindex}
      reset={reset}
      getJobStatus={getJobStatus}
    />,
  );
  return { updateWeight, reindex, reset, getJobStatus };
}

describe("PersonalizationPanel", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("disables every control and explains how to enable the feature when it is off", () => {
    setup({ enabled: false });
    expect(screen.getByRole("slider")).toBeDisabled();
    expect(screen.getByRole("button", { name: "Simpan" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Perbarui data" })).toBeDisabled();
    expect(screen.getByRole("button", { name: "Hapus data" })).toBeDisabled();
    expect(screen.getByRole("note")).toHaveTextContent("ENABLE_PERSONALIZATION=true");
  });

  it("follows the re-index job to its end", async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    try {
      const { getJobStatus } = setup();
      fireEvent.click(screen.getByRole("button", { name: "Perbarui data" }));
      expect(await screen.findByText("Data gaya bicara sedang diperbarui…")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Memperbarui…" })).toBeDisabled();
      await vi.advanceTimersByTimeAsync(2100);
      expect(getJobStatus).toHaveBeenCalledWith("j1");
      expect(await screen.findByText("Data gaya bicara sudah diperbarui.")).toBeInTheDocument();
      expect(refreshMock).toHaveBeenCalled();
    } finally {
      vi.useRealTimers();
    }
  });

  it("does not reset when confirm is cancelled", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(false);
    const { reset } = setup();
    await userEvent.click(screen.getByRole("button", { name: "Hapus data" }));
    expect(reset).not.toHaveBeenCalled();
  });

  it("resets when confirm is accepted", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    const { reset } = setup();
    await userEvent.click(screen.getByRole("button", { name: "Hapus data" }));
    expect(reset).toHaveBeenCalledTimes(1);
  });

  it("saves 35% as 0.35", async () => {
    const { updateWeight } = setup();
    const slider = screen.getByRole("slider");
    fireEvent.change(slider, { target: { value: "35" } });
    expect(screen.getByText("35%")).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Simpan" }));
    expect(updateWeight).toHaveBeenCalledWith(0.35);
    expect(await screen.findByText("Nilai tersimpan: 35%")).toBeInTheDocument();
  });
});
