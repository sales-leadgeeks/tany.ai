"use client";

import { Bar, BarChart, CartesianGrid, Legend, Line, LineChart, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";

import { useI18n } from "@/lib/i18n/client";

export type ChartSeries = { dataKey: string; name: string; color?: string };

type TimeSeriesChartProps = {
  data: { date: string }[];
  /** Several series are parts of one whole and get stacked. */
  series: ChartSeries[];
  kind: "bar" | "line";
  formatValue: (value: number) => string;
  /** For counts: the axis has no steps between whole numbers. */
  wholeNumbers?: boolean;
  /** Fixed scale, e.g. [0, 1] for shares. */
  domain?: [number, number];
};

const AXIS = { stroke: "var(--ink-2)", fontSize: 13, tickLine: false, axisLine: false } as const;
/** One series needs no colour of its own. */
const COLOR = "var(--ink)";

/** One measure over time. Two measures get two charts, never two axes. */
export default function TimeSeriesChart({ data, series, kind, formatValue, wholeNumbers = false, domain }: TimeSeriesChartProps) {
  const { format } = useI18n();
  const stacked = series.length > 1;
  const Chart = kind === "bar" ? BarChart : LineChart;
  return (
    <ResponsiveContainer width="100%" height="100%" minWidth={0} initialDimension={{ width: 320, height: 200 }}>
      <Chart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
        <CartesianGrid vertical={false} stroke="var(--rule)" />
        <XAxis dataKey="date" tickFormatter={(value) => format.day(value)} minTickGap={16} {...AXIS} />
        <YAxis width={stacked ? 72 : 52} allowDecimals={!wholeNumbers} domain={domain} tickFormatter={formatValue} {...AXIS} />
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
          formatter={(value, name) => [formatValue(Number(value)), name]}
        />
        {stacked ? (
          <Legend
            iconType="square"
            iconSize={10}
            wrapperStyle={{ fontSize: 13 }}
            formatter={(name) => <span className="text-ink">{name}</span>}
          />
        ) : null}
        {series.map(({ dataKey, name, color = COLOR }) =>
          kind === "bar" ? (
            <Bar
              key={dataKey}
              dataKey={dataKey}
              name={name}
              fill={color}
              maxBarSize={24}
              isAnimationActive={false}
              // The outline in the colour of the ground separates stacked parts.
              {...(stacked ? { stackId: "total", stroke: "var(--sheet)", strokeWidth: 1 } : { radius: [2, 2, 0, 0] })}
            />
          ) : (
            <Line
              key={dataKey}
              dataKey={dataKey}
              name={name}
              stroke={color}
              strokeWidth={2}
              connectNulls
              isAnimationActive={false}
              dot={{ r: 4, fill: color, stroke: "var(--sheet)", strokeWidth: 2 }}
            />
          ),
        )}
      </Chart>
    </ResponsiveContainer>
  );
}
