"use client";

import { PageHeader } from "@/components/layout/PageHeader";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";

const RETENTION = [
  { data: "Attendance", keep: "Course + 3 years" },
  { data: "Issue records", keep: "Course + 1 year" },
  { data: "Evidence photos", keep: "180 days after closure" },
  { data: "Audit log", keep: "5 years" },
];

export default function MasterSettingsPage() {
  return (
    <div className="space-y-6">
      <PageHeader title="Settings" subtitle="Retention and system defaults" />

      <Card>
        <CardHeader>
          <CardTitle>Retention</CardTitle>
        </CardHeader>
        <table className="w-full border-collapse text-left text-sm">
          <thead className="bg-surface-secondary">
            <tr>
              <th className="px-4 py-3 text-xs font-medium uppercase text-text-secondary">
                Data
              </th>
              <th className="px-4 py-3 text-xs font-medium uppercase text-text-secondary">
                Keep for
              </th>
            </tr>
          </thead>
          <tbody>
            {RETENTION.map((r) => (
              <tr key={r.data} className="border-b border-border">
                <td className="px-4 py-3 text-text-primary">{r.data}</td>
                <td className="px-4 py-3 text-text-secondary">{r.keep}</td>
              </tr>
            ))}
          </tbody>
        </table>
      </Card>
    </div>
  );
}
