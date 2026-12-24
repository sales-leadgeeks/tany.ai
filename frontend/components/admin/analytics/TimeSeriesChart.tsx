"use client";

import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

import { formatDay } from "@/lib/format";

type TimeSeriesChartProps = {
  data: { date: string }[];
  dataKey: string;
  name: string;
  kind: "bar" | "line";
  formatValue: (value: number) => string;
  /** Fixed scale, e.g. [0, 1] for shares. */
  domain?: [number, number];
};

const AXIS = { stroke: "hsl(var(--muted-foreground))", fontSize: 12, tickLine: false, axisLine: false } as const;
const COLOR = "var(--chart-1)";

/** One measure over time. Two measures get two charts, never two axes. */
export default function TimeSeriesChart({ data, dataKey, name, kind, formatValue, domain }: TimeSeriesChartProps) {
  const Chart = kind === "bar" ? BarChart : LineChart;
  return (
    <ResponsiveContainer width="100%" height="100%" minWidth={0} initialDimension={{ width: 320, height: 200 }}>
      <Chart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
        <CartesianGrid vertical={false} stroke="hsl(var(--border))" />
        <XAxis dataKey="date" tickFormatter={(value) => formatDay(value)} minTickGap={16} {...AXIS} />
        <YAxis width={52} allowDecimals={kind === "line"} domain={domain} tickFormatter={formatValue} {...AXIS} />
        <Tooltip
          cursor={{ fill: "hsl(var(--muted))", stroke: "hsl(var(--border))" }}
          contentStyle={{
            borderRadius: 8,
            background: "hsl(var(--popover))",
            borderColor: "hsl(var(--border))",
            color: "hsl(var(--popover-foreground))",
          }}
          itemStyle={{ color: "hsl(var(--popover-foreground))" }}
          labelFormatter={(value) => formatDay(String(value))}
          formatter={(value) => [formatValue(Number(value)), name]}
        />
        {kind === "bar" ? (
          <Bar dataKey={dataKey} name={name} fill={COLOR} maxBarSize={24} radius={[4, 4, 0, 0]} isAnimationActive={false} />
        ) : (
          <Line
            dataKey={dataKey}
            name={name}
            stroke={COLOR}
            strokeWidth={2}
            connectNulls
            isAnimationActive={false}
            dot={{ r: 4, fill: COLOR, stroke: "hsl(var(--card))", strokeWidth: 2 }}
          />
        )}
      </Chart>
    </ResponsiveContainer>
  );
}
