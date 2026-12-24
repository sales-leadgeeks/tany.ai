import { act, cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi, type Mock } from "vitest";
import type { ComponentProps } from "react";

import type { Job } from "@/lib/admin-api";
import type { ExternalItem, ExternalSource } from "@/lib/types/admin";

import { ExternalIntegrationView } from "../ExternalIntegrationView";

const refreshMock = vi.fn();

vi.mock("next/navigation", () => ({
  useRouter: () => ({ refresh: refreshMock, replace: vi.fn() }),
  usePathname: () => "/admin/integrations",
  useSearchParams: () => new URLSearchParams(),
}));

const pageOf = (items: ExternalItem[]) => ({ items, page: 1, limit: 20, total: items.length });

const baseSource: ExternalSource = {
  id: "source-1",
  name: "noahis.me",
  baseUrl: "https://noahis.me",
  sourceType: "auto",
  enabled: true,
  lastSyncedAt: undefined,
  lastModified: undefined,
};

const baseItem: ExternalItem = {
  id: "item-1",
  sourceName: "noahis.me",
  kind: "post",
  title: "Membangun sesuatu",
  summary: "Ringkasan",
  url: "https://noahis.me/post",
  visible: true,
  publishedAt: undefined,
  metadata: {},
};

const startedJob = { jobId: "job-1", type: "external_sync", status: "running" as const };
const runningJob: Job = { id: "job-1", type: "external_sync", status: "running" };

const ok = <T,>(data: T) => ({ success: true as const, data });

type ViewProps = ComponentProps<typeof ExternalIntegrationView>;

type Mocks = {
  syncSource: Mock<ViewProps["syncSource"]>;
  getJobStatus: Mock<ViewProps["getJobStatus"]>;
  toggleItem: Mock<ViewProps["toggleItem"]>;
};

function setup(
  overrides: Partial<Mocks> = {},
  props: { sources?: ExternalSource[]; items?: ExternalItem[] } = {},
) {
  const mocks: Mocks = {
    syncSource: vi.fn().mockResolvedValue(ok(startedJob)),
    getJobStatus: vi.fn().mockResolvedValue(ok(runningJob)),
    toggleItem: vi.fn().mockResolvedValue(ok({ ...baseItem, visible: false })),
    ...overrides,
  };
  const user = userEvent.setup({ advanceTimers: vi.advanceTimersByTime });
  const view = render(
    <ExternalIntegrationView
      initialSources={props.sources ?? [baseSource]}
      initialItems={pageOf(props.items ?? [baseItem])}
      syncSource={mocks.syncSource}
      getJobStatus={mocks.getJobStatus}
      toggleItem={mocks.toggleItem}
    />,
  );
  return { ...mocks, user, view };
}

const advance = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

async function clickSync(user: ReturnType<typeof userEvent.setup>) {
  await user.click(screen.getAllByRole("button", { name: /sinkron sekarang/i })[0]);
  await advance(0);
}

describe("ExternalIntegrationView", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    // RTL's asyncWrapper (used by user-event) only advances fake timers when it detects a global `jest`.
    // Without this shim every userEvent call hangs on its own faked setTimeout under vitest.
    vi.stubGlobal("jest", { advanceTimersByTime: (ms: number) => vi.advanceTimersByTime(ms) });
    refreshMock.mockReset();
  });

  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
    vi.useRealTimers();
  });

  it("toggles item visibility", async () => {
    const { user, toggleItem } = setup();

    const switchInput = screen.getByLabelText(/atur visibilitas/i) as HTMLInputElement;
    expect(switchInput.checked).toBe(true);

    await user.click(switchInput);
    await advance(0);

    expect(toggleItem).toHaveBeenCalledWith({ id: "item-1", visible: false });
    expect(switchInput.checked).toBe(false);
  });

  describe("empty state", () => {
    it("offers a CTA for the first enabled source and notes it never synced", async () => {
      const disabled: ExternalSource = { ...baseSource, id: "source-off", name: "off", enabled: false };
      const second: ExternalSource = { ...baseSource, id: "source-2", name: "second" };
      const { user, syncSource } = setup(
        { syncSource: vi.fn().mockResolvedValue(ok({ message: "Selesai", itemsUpserted: 2 })) },
        { sources: [disabled, baseSource, second], items: [] },
      );

      expect(screen.getByText("Belum ada konten. Sinkronkan sumber untuk mulai.")).toBeInTheDocument();
      expect(screen.getByText("Belum pernah disinkronkan")).toBeInTheDocument();

      const buttons = screen.getAllByRole("button", { name: /sinkron sekarang/i });
      expect(buttons).toHaveLength(4);
      await user.click(buttons[buttons.length - 1]);
      await advance(0);

      expect(syncSource).toHaveBeenCalledTimes(1);
      expect(syncSource).toHaveBeenCalledWith("source-1");
    });

    it("shows text only when no source is enabled", () => {
      setup({}, { sources: [{ ...baseSource, enabled: false }], items: [] });

      expect(screen.getByText("Belum ada sumber aktif untuk disinkronkan.")).toBeInTheDocument();
      // Only the source row button remains.
      expect(screen.getAllByRole("button", { name: /sinkron sekarang/i })).toHaveLength(1);
    });
  });

  describe("synchronous response (no jobId)", () => {
    it("shows the message, refreshes and does not poll", async () => {
      const { user, getJobStatus } = setup({
        syncSource: vi.fn().mockResolvedValue(ok({ message: "Sinkronisasi mock berhasil", itemsUpserted: 1 })),
      });

      await clickSync(user);

      expect(screen.getByRole("status")).toHaveTextContent(/Sinkronisasi mock berhasil/);
      expect(screen.getByRole("status")).toHaveTextContent(/1 item/);
      expect(refreshMock).toHaveBeenCalledTimes(1);

      await advance(10_000);
      expect(getJobStatus).not.toHaveBeenCalled();
    });
  });

  describe("start failures", () => {
    it("shows the error from a failed start (409 message)", async () => {
      const message = "Sinkronisasi atau reindex lain sedang berjalan. Coba lagi setelah selesai.";
      const { user, getJobStatus } = setup({
        syncSource: vi.fn().mockResolvedValue({ success: false, error: message }),
      });

      await clickSync(user);

      expect(screen.getByRole("status")).toHaveTextContent(/sinkronisasi atau reindex/i);
      expect(getJobStatus).not.toHaveBeenCalled();
      expect(screen.getByRole("button", { name: /sinkron sekarang/i })).toBeEnabled();
    });

    it("shows an error when the start action rejects", async () => {
      const { user } = setup({ syncSource: vi.fn().mockRejectedValue(new Error("boom")) });

      await clickSync(user);

      expect(screen.getByRole("status")).toHaveTextContent("Gagal sinkronisasi sumber.");
      expect(screen.getByRole("button", { name: /sinkron sekarang/i })).toBeEnabled();
    });
  });

  describe("job polling", () => {
    it("polls every 2s while running, then shows the result on success", async () => {
      const getJobStatus = vi
        .fn()
        .mockResolvedValueOnce(ok(runningJob))
        .mockResolvedValueOnce(
          ok({
            ...runningJob,
            status: "succeeded",
            result: { message: "Sinkron 3 item", itemsUpserted: 3 },
          } satisfies Job),
        );
      const { user } = setup({ getJobStatus });

      await clickSync(user);
      expect(screen.getByRole("status")).toHaveTextContent("Sinkronisasi berjalan…");
      expect(getJobStatus).not.toHaveBeenCalled();

      await advance(2000);
      expect(getJobStatus).toHaveBeenCalledTimes(1);
      expect(getJobStatus).toHaveBeenCalledWith("job-1");
      expect(screen.getByRole("status")).toHaveTextContent("Sinkronisasi berjalan…");
      expect(refreshMock).not.toHaveBeenCalled();

      await advance(2000);
      expect(getJobStatus).toHaveBeenCalledTimes(2);
      expect(screen.getByRole("status")).toHaveTextContent("Sinkronisasi selesai (3 item diperbarui)");
      expect(screen.getByRole("status")).not.toHaveTextContent("Sinkron 3 item");
      expect(refreshMock).toHaveBeenCalledTimes(1);
      expect(screen.getByRole("button", { name: /sinkron sekarang/i })).toBeEnabled();

      // Polling has stopped.
      await advance(10_000);
      expect(getJobStatus).toHaveBeenCalledTimes(2);
    });

    it("falls back to a default message when the job has no result", async () => {
      const { user } = setup({
        getJobStatus: vi.fn().mockResolvedValue(ok({ ...runningJob, status: "succeeded" } satisfies Job)),
      });

      await clickSync(user);
      await advance(2000);

      expect(screen.getByRole("status")).toHaveTextContent("Sinkronisasi selesai");
    });

    it("shows Indonesian copy for an English 'no changes' or zero-count result", async () => {
      const { user } = setup({
        getJobStatus: vi.fn().mockResolvedValue(
          ok({
            ...runningJob,
            status: "succeeded",
            result: { message: "no changes", itemsUpserted: 0 },
          } satisfies Job),
        ),
      });

      await clickSync(user);
      await advance(2000);

      expect(screen.getByRole("status")).toHaveTextContent("Tidak ada perubahan");
      expect(screen.getByRole("status")).not.toHaveTextContent(/no changes/);
    });

    it("truncates a long job error to about 160 characters", async () => {
      const longError = "x".repeat(400);
      const { user } = setup({
        getJobStatus: vi
          .fn()
          .mockResolvedValue(ok({ ...runningJob, status: "failed", error: longError } satisfies Job)),
      });

      await clickSync(user);
      await advance(2000);

      const text = screen.getByRole("status").textContent ?? "";
      expect(text.startsWith("Sinkronisasi gagal: ")).toBe(true);
      expect(text).toContain("x".repeat(160));
      expect(text).not.toContain("x".repeat(161));
    });

    it("shows the job error and stops when the job fails", async () => {
      const getJobStatus = vi
        .fn()
        .mockResolvedValue(ok({ ...runningJob, status: "failed", error: "upstream down" } satisfies Job));
      const { user } = setup({ getJobStatus });

      await clickSync(user);
      await advance(2000);

      expect(screen.getByRole("status")).toHaveTextContent("Sinkronisasi gagal: upstream down");
      expect(refreshMock).not.toHaveBeenCalled();
      expect(screen.getByRole("button", { name: /sinkron sekarang/i })).toBeEnabled();

      await advance(10_000);
      expect(getJobStatus).toHaveBeenCalledTimes(1);
    });

    it("stops and refreshes when the job is gone (404)", async () => {
      const getJobStatus = vi.fn().mockResolvedValue(ok(null));
      const { user } = setup({ getJobStatus });

      await clickSync(user);
      await advance(2000);

      expect(screen.getByRole("status")).toHaveTextContent(
        "Status sinkronisasi tidak tersedia lagi. Muat ulang untuk melihat hasil.",
      );
      expect(refreshMock).toHaveBeenCalledTimes(1);
      expect(screen.getByRole("button", { name: /sinkron sekarang/i })).toBeEnabled();

      await advance(10_000);
      expect(getJobStatus).toHaveBeenCalledTimes(1);
    });

    it("stops on a failed status result", async () => {
      const getJobStatus = vi.fn().mockResolvedValue({ success: false, error: "Tidak terotorisasi" });
      const { user } = setup({ getJobStatus });

      await clickSync(user);
      await advance(2000);

      expect(screen.getByRole("status")).toHaveTextContent("Tidak terotorisasi");
      await advance(10_000);
      expect(getJobStatus).toHaveBeenCalledTimes(1);
    });

    it("stops when the status action rejects (network error)", async () => {
      const getJobStatus = vi.fn().mockRejectedValue(new Error("network"));
      const { user } = setup({ getJobStatus });

      await clickSync(user);
      await advance(2000);

      expect(screen.getByRole("status")).toHaveTextContent("Gagal memeriksa status sinkronisasi.");
      expect(screen.getByRole("button", { name: /sinkron sekarang/i })).toBeEnabled();
      await advance(10_000);
      expect(getJobStatus).toHaveBeenCalledTimes(1);
    });

    it("gives up after 60s with a non-error message", async () => {
      const getJobStatus = vi.fn().mockResolvedValue(ok(runningJob));
      const { user } = setup({ getJobStatus });

      await clickSync(user);
      await advance(59_000);
      expect(screen.getByRole("status")).toHaveTextContent("Sinkronisasi berjalan…");

      await advance(1000);
      const status = screen.getByRole("status");
      const message = within(status).getByText(/masih berjalan di latar belakang/);
      expect(status).toHaveTextContent(
        "Sinkronisasi masih berjalan di latar belakang. Muat ulang halaman ini beberapa saat lagi untuk melihat hasilnya.",
      );
      expect(message.className).not.toMatch(/rose/);
      expect(screen.getByRole("button", { name: /sinkron sekarang/i })).toBeEnabled();

      const calls = getJobStatus.mock.calls.length;
      await advance(10_000);
      expect(getJobStatus).toHaveBeenCalledTimes(calls);
    });

    it("disables every sync button while polling", async () => {
      const { user } = setup({}, { items: [] });

      expect(screen.getAllByRole("button", { name: /sinkron sekarang/i })).toHaveLength(2);

      await user.click(screen.getAllByRole("button", { name: /sinkron sekarang/i })[0]);
      await advance(0);

      const sources = screen.getAllByRole("list")[0];
      expect(within(sources).getByRole("button")).toBeDisabled();
      expect(within(sources).getByRole("button")).toHaveTextContent("Menyinkronkan...");
      const ctas = screen.getAllByRole("button", { name: /menyinkronkan/i });
      expect(ctas.length).toBeGreaterThan(0);
      for (const button of screen.getAllByRole("button")) {
        expect(button).toBeDisabled();
      }
    });

    it("stops polling on unmount and ignores late responses", async () => {
      let resolveStatus: (value: unknown) => void = () => {};
      const getJobStatus = vi
        .fn()
        .mockResolvedValueOnce(ok(runningJob))
        .mockImplementationOnce(() => new Promise((resolve) => (resolveStatus = resolve)));
      const { user, view } = setup({ getJobStatus });

      await clickSync(user);
      await advance(2000);
      expect(getJobStatus).toHaveBeenCalledTimes(1);

      // Second poll is in flight; unmount before it resolves.
      await advance(2000);
      expect(getJobStatus).toHaveBeenCalledTimes(2);
      view.unmount();

      await act(async () => {
        resolveStatus(ok({ ...runningJob, status: "succeeded" } satisfies Job));
      });
      await advance(120_000);

      expect(getJobStatus).toHaveBeenCalledTimes(2);
      expect(refreshMock).not.toHaveBeenCalled();
      expect(vi.getTimerCount()).toBe(0);
    });
  });

  it("renders the live region before any message", () => {
    setup();
    const region = screen.getByRole("status");
    expect(region).toBeEmptyDOMElement();
    expect(region).toHaveAttribute("aria-live", "polite");
  });

  it("disables another source's button while the first source's job polls", async () => {
    const second: ExternalSource = { ...baseSource, id: "source-2", name: "second" };
    const { user } = setup({}, { sources: [baseSource, second] });

    const buttons = screen.getAllByRole("button", { name: /sinkron sekarang/i });
    expect(buttons).toHaveLength(2);
    await user.click(buttons[0]);
    await advance(0);

    const rows = within(screen.getAllByRole("list")[0]).getAllByRole("listitem");
    const firstRowButton = within(rows[0]).getByRole("button");
    const secondRowButton = within(rows[1]).getByRole("button");
    expect(firstRowButton).toHaveTextContent("Menyinkronkan...");
    expect(firstRowButton).toBeDisabled();
    expect(secondRowButton).toHaveTextContent("Sinkron sekarang");
    expect(secondRowButton).toBeDisabled();
  });

  it("triggers only one sync call on a quick double click", async () => {
    let resolveSync: (value: unknown) => void = () => {};
    const syncSource = vi.fn().mockImplementation(() => new Promise((resolve) => (resolveSync = resolve)));
    const { user } = setup({ syncSource });

    const button = screen.getAllByRole("button", { name: /sinkron sekarang/i })[0];
    await user.dblClick(button);
    await advance(0);

    expect(syncSource).toHaveBeenCalledTimes(1);

    await act(async () => {
      resolveSync(ok({ message: "Selesai", itemsUpserted: 1 }));
    });
  });

  it("does nothing after unmount when the start action resolves late", async () => {
    let resolveSync: (value: unknown) => void = () => {};
    const syncSource = vi.fn().mockImplementation(() => new Promise((resolve) => (resolveSync = resolve)));
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    const { user, view, getJobStatus } = setup({ syncSource });

    await user.click(screen.getAllByRole("button", { name: /sinkron sekarang/i })[0]);
    await advance(0);
    view.unmount();

    await act(async () => {
      resolveSync(ok({ message: "Selesai", itemsUpserted: 1 }));
    });
    await advance(10_000);

    expect(refreshMock).not.toHaveBeenCalled();
    expect(getJobStatus).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
    expect(errorSpy).not.toHaveBeenCalled();
    errorSpy.mockRestore();
  });

  it("does not start polling when the start action resolves with a job after unmount", async () => {
    let resolveSync: (value: unknown) => void = () => {};
    const syncSource = vi.fn().mockImplementation(() => new Promise((resolve) => (resolveSync = resolve)));
    const { user, view, getJobStatus } = setup({ syncSource });

    await user.click(screen.getAllByRole("button", { name: /sinkron sekarang/i })[0]);
    await advance(0);
    view.unmount();

    await act(async () => {
      resolveSync(ok(startedJob));
    });
    await advance(10_000);

    expect(getJobStatus).not.toHaveBeenCalled();
    expect(vi.getTimerCount()).toBe(0);
  });

  it("resyncs items when initialItems changes", () => {
    const { view, syncSource, getJobStatus, toggleItem } = setup();
    expect(screen.getByText("Membangun sesuatu")).toBeInTheDocument();

    view.rerender(
      <ExternalIntegrationView
        initialSources={[baseSource]}
        initialItems={pageOf([{ ...baseItem, id: "item-2", title: "Artikel baru" }])}
        syncSource={syncSource}
        getJobStatus={getJobStatus}
        toggleItem={toggleItem}
      />,
    );

    expect(screen.getByText("Artikel baru")).toBeInTheDocument();
    expect(screen.queryByText("Membangun sesuatu")).not.toBeInTheDocument();
  });
});
