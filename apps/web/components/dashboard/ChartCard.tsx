"use client";

import {
  Bar,
  BarChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";

export interface ChartDatum {
  label: string;
  value: number;
}

export function ChartCard({
  title,
  subtitle,
  data,
  valueLabel = "Count",
}: {
  title: string;
  subtitle?: string;
  data: ChartDatum[];
  valueLabel?: string;
}) {
  return (
    <Card className="space-y-4">
      <CardHeader className="pb-0">
        <CardTitle>{title}</CardTitle>
        {subtitle ? (
          <p className="text-xs text-text-muted">{subtitle}</p>
        ) : null}
      </CardHeader>

      {data.length === 0 ? (
        <p className="py-8 text-center text-sm text-text-muted">
          No data available for this period.
        </p>
      ) : (
        <>
          <div className="h-56 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={data}>
                <CartesianGrid
                  strokeDasharray="3 3"
                  stroke="var(--chart-grid)"
                  vertical={false}
                />
                <XAxis
                  dataKey="label"
                  tick={{ fill: "var(--chart-axis)", fontSize: 12 }}
                  axisLine={{ stroke: "var(--chart-grid)" }}
                  tickLine={false}
                />
                <YAxis
                  tick={{ fill: "var(--chart-axis)", fontSize: 12 }}
                  axisLine={false}
                  tickLine={false}
                  allowDecimals={false}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: "var(--surface)",
                    borderColor: "var(--border)",
                    borderRadius: "8px",
                    color: "var(--text-primary)",
                    fontSize: "12px",
                  }}
                />
                <Bar dataKey="value" name={valueLabel} fill="var(--chart-1)" radius={[4, 4, 0, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>

          <details className="text-xs text-text-secondary">
            <summary className="cursor-pointer font-medium text-primary hover:underline">
              View data table
            </summary>
            <table className="mt-2 w-full text-left border-t border-border">
              <thead>
                <tr className="border-b border-border text-text-muted">
                  <th className="py-1.5 font-medium">Label</th>
                  <th className="py-1.5 font-medium text-right">{valueLabel}</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {data.map((d) => (
                  <tr key={d.label}>
                    <td className="py-1.5">{d.label}</td>
                    <td className="py-1.5 text-right tabular-nums">{d.value}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </details>
        </>
      )}
    </Card>
  );
}
