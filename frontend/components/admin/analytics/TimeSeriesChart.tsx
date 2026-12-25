"use client";

import { Bar, BarChart, CartesianGrid, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

import { useI18n } from "@/lib/i18n/client";

type TimeSeriesChartProps = {
  data: { date: string }[];
  dataKey: string;
  name: string;
  kind: "bar" | "line";
  formatValue: (value: number) => string;
  /** For counts: the axis has no steps between whole numbers. */
  wholeNumbers?: boolean;
  /** Fixed scale, e.g. [0, 1] for shares. */
  domain?: [number, number];
};

const AXIS = { stroke: "var(--ink-2)", fontSize: 13, tickLine: false, axisLine: false, tickMargin: 8 } as const;
const COLOR = "var(--ink)";

/** One measure over time. Two measures get two charts, never two axes. */
export default function TimeSeriesChart({ data, dataKey, name, kind, formatValue, wholeNumbers = false, domain }: TimeSeriesChartProps) {
  const { format } = useI18n();
  const Chart = kind === "bar" ? BarChart : LineChart;
  return (
    <ResponsiveContainer width="100%" height="100%" minWidth={0} initialDimension={{ width: 320, height: 200 }}>
      <Chart data={data} margin={{ top: 8, right: 8, bottom: 4, left: 0 }}>
        <CartesianGrid vertical={false} stroke="var(--rule)" />
        <XAxis dataKey="date" tickFormatter={(value) => format.day(value)} minTickGap={16} {...AXIS} />
        <YAxis width="auto" allowDecimals={!wholeNumbers} domain={domain} tickFormatter={formatValue} {...AXIS} />
        <Tooltip
          cursor={{ fill: "var(--shade)", stroke: "var(--rule)" }}
          contentStyle={{
            borderRadius: 4,
            background: "var(--sheet)",
            borderColor: "var(--ink)",
            color: "var(--ink)",
            boxShadow: "var(--float)",
            fontSize: 14,
          }}
          itemStyle={{ color: "var(--ink)" }}
          labelFormatter={(value) => format.day(String(value))}
          formatter={(value) => [formatValue(Number(value)), name]}
        />
        {kind === "bar" ? (
          <Bar dataKey={dataKey} name={name} fill={COLOR} maxBarSize={24} radius={[2, 2, 0, 0]} isAnimationActive={false} />
        ) : (
          <Line
            dataKey={dataKey}
            name={name}
            stroke={COLOR}
            strokeWidth={2}
            connectNulls
            isAnimationActive={false}
            dot={{ r: 4, fill: COLOR, stroke: "var(--sheet)", strokeWidth: 2 }}
          />
        )}
      </Chart>
    </ResponsiveContainer>
  );
}
