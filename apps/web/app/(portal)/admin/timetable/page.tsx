"use client";

import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { PageHeader } from "@/components/layout/PageHeader";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { EmptyState } from "@/components/ui/EmptyState";
import { ErrorState } from "@/components/ui/ErrorState";
import { Skeleton } from "@/components/ui/skeleton";
import { apiFetch, ApiClientError } from "@/lib/api-client";

interface SlotItem {
  id: string;
  sectionName: string;
  subjectCode: string;
  subjectName: string;
  staffName: string;
  weekday: number;
  startTime: string;
  endTime: string;
}

interface OptionItem {
  id: string;
  name: string;
  code?: string;
}

const WEEKDAYS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export default function AdminTimetablePage() {
  const qc = useQueryClient();
  const [sectionId, setSectionId] = React.useState("");
  const [subjectId, setSubjectId] = React.useState("");
  const [staffUserId, setStaffUserId] = React.useState("");
  const [weekday, setWeekday] = React.useState("1");
  const [startTime, setStartTime] = React.useState("09:00");
  const [endTime, setEndTime] = React.useState("09:50");

  const slots = useQuery({
    queryKey: ["timetable"],
    queryFn: () => apiFetch<SlotItem[]>("/timetable").then((r) => r.data),
  });
  const sections = useQuery({
    queryKey: ["org", "sections"],
    queryFn: () => apiFetch<OptionItem[]>("/org/sections").then((r) => r.data),
  });
  const subjects = useQuery({
    queryKey: ["org", "subjects"],
    queryFn: () => apiFetch<OptionItem[]>("/org/subjects").then((r) => r.data),
  });
  const staff = useQuery({
    queryKey: ["users", "staff"],
    queryFn: () => apiFetch<OptionItem[]>("/users?role=staff&limit=100").then((r) => r.data),
  });

  const createMutation = useMutation({
    mutationFn: () =>
      apiFetch("/timetable", {
        method: "POST",
        body: JSON.stringify({
          sectionId,
          subjectId,
          staffUserId,
          weekday: Number(weekday),
          startTime,
          endTime,
          validFrom: "2026-06-01",
        }),
      }),
    onSuccess: () => {
      toast.success("Timetable slot added.");
      qc.invalidateQueries({ queryKey: ["timetable"] });
    },
    onError: (e) => {
      toast.error(e instanceof ApiClientError ? e.message : "Failed to add slot.");
    },
  });

  return (
    <div className="space-y-6">
      <PageHeader title="Timetable" subtitle="Section weekly schedule" />

      <Card className="space-y-4">
        <CardHeader className="pb-0">
          <CardTitle>Add period slot</CardTitle>
        </CardHeader>
        <form
          onSubmit={(e) => {
            e.preventDefault();
            createMutation.mutate();
          }}
          className="grid gap-3 md:grid-cols-6"
        >
          <Select value={sectionId} onChange={(e) => setSectionId(e.target.value)} required>
            <option value="">Section</option>
            {(sections.data ?? []).map((s) => (
              <option key={s.id} value={s.id}>
                {s.name}
              </option>
            ))}
          </Select>
          <Select value={subjectId} onChange={(e) => setSubjectId(e.target.value)} required>
            <option value="">Subject</option>
            {(subjects.data ?? []).map((s) => (
              <option key={s.id} value={s.id}>
                {s.code ? `${s.code} · ${s.name}` : s.name}
              </option>
            ))}
          </Select>
          <Select value={staffUserId} onChange={(e) => setStaffUserId(e.target.value)} required>
            <option value="">Staff</option>
            {(staff.data ?? []).map((u) => (
              <option key={u.id} value={u.id}>
                {u.name}
              </option>
            ))}
          </Select>
          <Select value={weekday} onChange={(e) => setWeekday(e.target.value)}>
            {WEEKDAYS.map((d, i) => (
              <option key={d} value={String(i + 1)}>
                {d}
              </option>
            ))}
          </Select>
          <Input type="time" value={startTime} onChange={(e) => setStartTime(e.target.value)} required />
          <div className="flex gap-2">
            <Input type="time" value={endTime} onChange={(e) => setEndTime(e.target.value)} required />
            <Button type="submit" disabled={createMutation.isPending}>
              Add
            </Button>
          </div>
        </form>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>Weekly slots</CardTitle>
        </CardHeader>
        {slots.isLoading ? (
          <Skeleton className="h-40 w-full" />
        ) : slots.isError ? (
          <ErrorState message="Unable to load timetable." onRetry={() => slots.refetch()} />
        ) : (slots.data ?? []).length === 0 ? (
          <EmptyState title="No timetable slots yet" />
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left text-sm border-collapse">
              <thead className="bg-surface-secondary text-xs uppercase text-text-secondary">
                <tr>
                  <th className="px-4 py-3">Period</th>
                  {WEEKDAYS.slice(0, 6).map((day) => (
                    <th key={day} className="px-4 py-3">
                      {day}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-border">
                {Array.from(
                  new Set((slots.data ?? []).map((s) => `${s.startTime}–${s.endTime}`))
                )
                  .sort()
                  .map((timeRange, idx) => (
                    <tr key={timeRange} className="hover:bg-surface-secondary">
                      <td className="px-4 py-3 font-medium tabular-nums">
                        P{idx + 1} · {timeRange}
                      </td>
                      {[1, 2, 3, 4, 5, 6].map((wd) => {
                        const match = (slots.data ?? []).find(
                          (s) =>
                            s.weekday === wd &&
                            `${s.startTime}–${s.endTime}` === timeRange
                        );
                        return (
                          <td key={wd} className="px-4 py-3">
                            {match ? (
                              <div>
                                <p className="font-medium text-text-primary">
                                  {match.subjectCode}
                                </p>
                                <p className="text-xs text-text-muted">
                                  {match.sectionName} · {match.staffName}
                                </p>
                              </div>
                            ) : (
                              <span className="text-xs text-text-muted">—</span>
                            )}
                          </td>
                        );
                      })}
                    </tr>
                  ))}
              </tbody>
            </table>
          </div>
        )}
      </Card>
    </div>
  );
}
