"use client";

import * as React from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { DEPARTMENTS } from "@campus/shared";
import { PageHeader } from "@/components/layout/PageHeader";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { DataTable } from "@/components/ui/DataTable";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { apiFetch, ApiClientError } from "@/lib/api-client";

interface Campus {
  id: string;
  code: string;
  name: string;
}

interface Department {
  id: string;
  campusId: string;
  code: string;
  name: string;
}

export default function MasterOrgPage() {
  const qc = useQueryClient();
  const [campusCode, setCampusCode] = React.useState("");
  const [campusName, setCampusName] = React.useState("");
  const [deptCampusId, setDeptCampusId] = React.useState("");
  const [deptCode, setDeptCode] = React.useState<string>(DEPARTMENTS[0]);
  const [deptName, setDeptName] = React.useState("");

  const campuses = useQuery({
    queryKey: ["org", "campuses"],
    queryFn: () => apiFetch<Campus[]>("/org/campuses").then((r) => r.data),
  });

  const departments = useQuery({
    queryKey: ["org", "departments"],
    queryFn: () =>
      apiFetch<Department[]>("/org/departments").then((r) => r.data),
  });

  const createCampus = useMutation({
    mutationFn: () =>
      apiFetch("/org/campuses", {
        method: "POST",
        body: JSON.stringify({ code: campusCode, name: campusName }),
      }),
    onSuccess: () => {
      toast.success("Campus created.");
      setCampusCode("");
      setCampusName("");
      qc.invalidateQueries({ queryKey: ["org", "campuses"] });
    },
    onError: (e) =>
      toast.error(e instanceof ApiClientError ? e.message : "Failed."),
  });

  const createDept = useMutation({
    mutationFn: () =>
      apiFetch("/org/departments", {
        method: "POST",
        body: JSON.stringify({
          campusId: deptCampusId || campuses.data?.[0]?.id,
          code: deptCode,
          name: deptName,
        }),
      }),
    onSuccess: () => {
      toast.success("Department created.");
      setDeptName("");
      qc.invalidateQueries({ queryKey: ["org", "departments"] });
    },
    onError: (e) =>
      toast.error(e instanceof ApiClientError ? e.message : "Failed."),
  });

  return (
    <div className="space-y-6">
      <PageHeader title="Organisation" subtitle="Campuses and departments" />

      <div className="grid gap-6 md:grid-cols-2">
        <Card className="space-y-4">
          <CardHeader className="pb-0">
            <CardTitle>Add campus</CardTitle>
          </CardHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              createCampus.mutate();
            }}
            className="space-y-3"
          >
            <Input
              value={campusCode}
              onChange={(e) => setCampusCode(e.target.value)}
              placeholder="Code (e.g. CMA)"
              required
            />
            <Input
              value={campusName}
              onChange={(e) => setCampusName(e.target.value)}
              placeholder="Campus name"
              required
            />
            <Button type="submit" disabled={createCampus.isPending}>
              Create campus
            </Button>
          </form>
        </Card>

        <Card className="space-y-4">
          <CardHeader className="pb-0">
            <CardTitle>Add department</CardTitle>
          </CardHeader>
          <form
            onSubmit={(e) => {
              e.preventDefault();
              createDept.mutate();
            }}
            className="space-y-3"
          >
            <Select
              value={deptCampusId || campuses.data?.[0]?.id || ""}
              onChange={(e) => setDeptCampusId(e.target.value)}
            >
              {(campuses.data ?? []).map((c) => (
                <option key={c.id} value={c.id}>
                  {c.name} ({c.code})
                </option>
              ))}
            </Select>
            <Select
              value={deptCode}
              onChange={(e) => setDeptCode(e.target.value)}
            >
              {DEPARTMENTS.map((d) => (
                <option key={d} value={d}>
                  {d}
                </option>
              ))}
            </Select>
            <Input
              value={deptName}
              onChange={(e) => setDeptName(e.target.value)}
              placeholder="Department name"
              required
            />
            <Button type="submit" disabled={createDept.isPending}>
              Create department
            </Button>
          </form>
        </Card>
      </div>

      <Card>
        <CardHeader>
          <CardTitle>Departments</CardTitle>
        </CardHeader>
        <DataTable
          data={departments.data ?? []}
          isLoading={departments.isLoading}
          columns={[
            { header: "Code", accessorKey: "code" },
            { header: "Name", accessorKey: "name" },
            {
              header: "Status",
              cell: () => <StatusBadge domain="card" value="active" />,
            },
          ]}
        />
      </Card>
    </div>
  );
}
