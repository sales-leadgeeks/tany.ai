import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { ReactNode } from "react";

vi.mock("recharts", () => {
  const Pass = ({ children }: { children?: ReactNode }) => <div>{children}</div>;
  return {
    Bar: Pass, BarChart: Pass, CartesianGrid: Pass, Cell: Pass, Line: Pass, LineChart: Pass,
    Pie: Pass, PieChart: Pass, ResponsiveContainer: Pass, Tooltip: Pass, XAxis: Pass, YAxis: Pass,
  };
});

import { AnalyticsDashboard } from "@/components/admin/analytics/AnalyticsDashboard";
import type { AnalyticsSummary } from "@/lib/types/admin";

const page = { items: [], page: 1, limit: 25, total: 0 };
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
      initialData={{ summary: summary(7), events: page }}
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
      .mockResolvedValueOnce({ success: true, data: { summary: summary(42), events: page } });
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
    setup(vi.fn().mockResolvedValue({ success: true, data: { summary: summary(42), events: page } }));
    await waitFor(() => expect(screen.getByText("42")).toBeTruthy());
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("explains how to turn analytics on when it is off", () => {
    render(
      <AnalyticsDashboard
        initialData={{ summary: { ...summary(0), enabled: false }, events: page }}
        initialFetchedAt="2026-01-07T03:00:00.000Z"
        defaultRange={{ from: "2026-01-01", to: "2026-01-07" }}
        fetchAnalytics={vi.fn()}
      />,
    );
    expect(screen.getByRole("note")).toHaveTextContent("ENABLE_ANALYTICS=true");
  });

  it("formats the last-updated time in WIB", () => {
    render(
      <AnalyticsDashboard
        initialData={null}
        initialError="gagal"
        initialFetchedAt="2026-01-07T03:00:00.000Z"
        defaultRange={{ from: "2026-01-01", to: "2026-01-07" }}
        fetchAnalytics={vi.fn()}
      />,
    );
    expect(screen.getByText(/10[.:]00\s+WIB/)).toBeTruthy();
  });
});
