import { fireEvent, render, screen, waitFor } from "@/tests/helpers/render";
import { describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";

vi.mock("recharts", () => {
  const Pass = ({ children }: { children?: ReactNode }) => <div>{children}</div>;
  return {
    Bar: Pass, BarChart: Pass, CartesianGrid: Pass, Cell: Pass, Legend: Pass, Line: Pass, LineChart: Pass,
    Pie: Pass, PieChart: Pass, ResponsiveContainer: Pass, Tooltip: Pass, XAxis: Pass, YAxis: Pass,
  };
});

import { AnalyticsDashboard } from "@/components/admin/analytics/AnalyticsDashboard";
import type { AIUsageSummary, AnalyticsSummary } from "@/lib/types/admin";

const page = { items: [], page: 1, limit: 25, total: 0 };
const totals = {
  calls: 0, failed: 0, promptTokens: 0, cachedTokens: 0, completionTokens: 0, thoughtTokens: 0, costUsd: 0, unpriced: 0,
};
const usage: AIUsageSummary = { rangeStart: "2026-01-01", rangeEnd: "2026-01-07", totals, models: [], daily: [] };
const summary = (totalChats: number): AnalyticsSummary => ({
  enabled: true,
  rangeStart: "2026-01-01",
  rangeEnd: "2026-01-07",
  totalChats,
  avgResponseTime: 100,
  successRate: 1,
  uniqueUsers: 1,
  conversions: 0,
  providerBreakdown: {},
  daily: [],
});

function setup(fetchAnalytics: Parameters<typeof AnalyticsDashboard>[0]["fetchAnalytics"]) {
  render(
    <AnalyticsDashboard
      initialData={{ summary: summary(7), events: page, usage }}
      initialFetchedAt="2026-01-07T03:00:00.000Z"
      defaultRange={{ from: "2026-01-01", to: "2026-01-07" }}
      fetchAnalytics={fetchAnalytics}
    />,
  );
  fireEvent.change(screen.getByLabelText("Sumber"), { target: { value: "x" } });
}

describe("AnalyticsDashboard", () => {
  it("shows an alert on failure, keeps data, and retries", async () => {
    const action = vi
      .fn()
      .mockResolvedValueOnce({ success: false, error: "Backend mati" })
      .mockResolvedValueOnce({ success: true, data: { summary: summary(42), events: page, usage } });
    setup(action);
    expect((await screen.findByRole("alert")).textContent).toContain("Backend mati");
    expect(screen.getByText("7")).toBeTruthy();
    expect(screen.getByTestId("analytics-stale")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Coba lagi" }));
    await waitFor(() => expect(action).toHaveBeenCalledTimes(2));
    await waitFor(() => expect(screen.getByText("42")).toBeTruthy());
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("shows the same alert when the action rejects", async () => {
    setup(vi.fn().mockRejectedValue(new Error("network")));
    expect((await screen.findByRole("alert")).textContent).toContain("Gagal memuat data analitik.");
  });

  it("replaces data on success", async () => {
    setup(vi.fn().mockResolvedValue({ success: true, data: { summary: summary(42), events: page, usage } }));
    await waitFor(() => expect(screen.getByText("42")).toBeTruthy());
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("explains how to turn analytics on when it is off", () => {
    render(
      <AnalyticsDashboard
        initialData={{ summary: { ...summary(0), enabled: false }, events: page, usage }}
        initialFetchedAt="2026-01-07T03:00:00.000Z"
        defaultRange={{ from: "2026-01-01", to: "2026-01-07" }}
        fetchAnalytics={vi.fn()}
      />,
    );
    expect(screen.getByRole("note")).toHaveTextContent("ENABLE_ANALYTICS=true");
  });

  it("does not present unknown prices as free", () => {
    const row = { ...totals, calls: 4, unpriced: 4, provider: "ollama", model: "gemma4", task: "chat" as const };
    const priced = { ...totals, calls: 2, costUsd: 0.5, provider: "openai", model: "gpt", task: "chat" as const };
    render(
      <AnalyticsDashboard
        initialData={{
          summary: summary(0),
          events: page,
          usage: { ...usage, totals: { ...totals, calls: 6, unpriced: 4, costUsd: 0.5 }, models: [priced, row] },
        }}
        initialFetchedAt="2026-01-07T03:00:00.000Z"
        defaultRange={{ from: "2026-01-01", to: "2026-01-07" }}
        fetchAnalytics={vi.fn()}
      />,
    );
    expect(screen.getByRole("row", { name: /gemma4/ })).toHaveTextContent("Harga tidak diketahui");
    expect(screen.getByRole("row", { name: /gpt/ })).toHaveTextContent("US$0,50");
    expect(screen.getByText("≥ US$0,50")).toBeInTheDocument();
  });

  it("says when the numbers are from, in the time zone of the site", () => {
    setup(vi.fn());
    expect(screen.getByText(/10[.:]00\s+WIB/)).toBeTruthy();
  });

  it("shows no zeros and no time when there was never any data", () => {
    render(
      <AnalyticsDashboard
        initialData={null}
        initialError="gagal"
        initialFetchedAt="2026-01-07T03:00:00.000Z"
        defaultRange={{ from: "2026-01-01", to: "2026-01-07" }}
        fetchAnalytics={vi.fn()}
      />,
    );
    expect(screen.getByRole("alert")).toHaveTextContent("gagal");
    expect(screen.queryByText("0")).toBeNull();
    expect(screen.queryByText(/WIB/)).toBeNull();
  });
});
