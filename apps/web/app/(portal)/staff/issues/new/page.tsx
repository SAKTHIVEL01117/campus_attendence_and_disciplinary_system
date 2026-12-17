"use client";

import * as React from "react";
import { useMutation, useQuery } from "@tanstack/react-query";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { PageHeader } from "@/components/layout/PageHeader";
import { Button } from "@/components/ui/button";
import { Card, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Select } from "@/components/ui/select";
import { StatusBadge } from "@/components/ui/StatusBadge";
import { Textarea } from "@/components/ui/textarea";
import { StatutoryNotice } from "@/components/issues/StatutoryNotice";
import { apiFetch, ApiClientError } from "@/lib/api-client";

interface Category {
  id: string;
  name: string;
  severity: string;
}

interface LookupStudent {
  studentId: string;
  registerNo: string;
  name: string;
  sectionName: string;
  cardStatus: string;
}

export default function RaiseIssuePage() {
  const router = useRouter();
  const [barcodeOrReg, setBarcodeOrReg] = React.useState("");
  const [student, setStudent] = React.useState<LookupStudent | null>(null);
  const [categoryId, setCategoryId] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [file, setFile] = React.useState<File | null>(null);

  const categoriesQuery = useQuery({
    queryKey: ["org", "categories"],
    queryFn: () =>
      apiFetch<Category[]>("/org/categories").then((r) => r.data),
  });

  const selectedCat =
    (categoriesQuery.data ?? []).find((c) => c.id === categoryId) ??
    categoriesQuery.data?.[0];

  const isStatutory =
    selectedCat &&
    /ragging|harassment/i.test(selectedCat.name);

  const lookupStudent = async () => {
    try {
      const { data } = await apiFetch<LookupStudent>(
        `/students/lookup?barcode=${encodeURIComponent(barcodeOrReg.trim())}`
      );
      setStudent(data);
    } catch (e) {
      toast.error(e instanceof ApiClientError ? e.message : "Student not found.");
    }
  };

  const submitMutation = useMutation({
    mutationFn: async () => {
      if (!student || !selectedCat) {
        throw new Error("Select a student and category.");
      }
      const { data } = await apiFetch<{ id: string }>("/issues", {
        method: "POST",
        body: JSON.stringify({
          studentId: student.studentId,
          categoryId: selectedCat.id,
          description,
        }),
      });

      if (file) {
        const fd = new FormData();
        fd.append("file", file);
        const uploadRes = await fetch(`/api/v1/issues/${data.id}/evidence`, {
          method: "POST",
          body: fd,
          credentials: "include",
        });
        if (!uploadRes.ok) {
          toast.error("Issue created, but photo upload failed.");
        }
      }
      return data;
    },
    onSuccess: () => {
      toast.success("Issue submitted to HOD.");
      router.push("/staff/issues");
    },
    onError: (e) =>
      toast.error(e instanceof Error ? e.message : "Unable to submit issue."),
  });

  return (
    <div className="space-y-6">
      <PageHeader title="Raise issue" />

      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-2 space-y-4">
          <CardHeader className="pb-0">
            <CardTitle>Details</CardTitle>
          </CardHeader>

          <div className="space-y-1.5">
            <label className="text-sm font-medium text-text-secondary">
              Student
            </label>
            <div className="flex gap-2">
              <Input
                value={barcodeOrReg}
                onChange={(e) => setBarcodeOrReg(e.target.value)}
                placeholder="Scan card barcode"
              />
              <Button type="button" variant="secondary" onClick={lookupStudent}>
                Lookup
              </Button>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-1.5">
              <label className="text-sm font-medium text-text-secondary">
                Category
              </label>
              <Select
                value={selectedCat?.id ?? ""}
                onChange={(e) => setCategoryId(e.target.value)}
              >
                {(categoriesQuery.data ?? []).map((cat) => (
                  <option key={cat.id} value={cat.id}>
                    {cat.name} ({cat.severity})
                  </option>
                ))}
              </Select>
            </div>
          </div>

          <div className="space-y-1.5">
            <label className="text-sm font-medium text-text-secondary">
              Note
            </label>
            <Textarea
              value={description}
              onChange={(e) => setDescription(e.target.value)}
              placeholder="What happened"
            />
          </div>

          <div className="space-y-1.5">
            <label className="text-sm font-medium text-text-secondary">
              Photo evidence (JPEG or PNG, 5 MB)
            </label>
            <Input
              type="file"
              accept="image/jpeg,image/png"
              onChange={(e) => setFile(e.target.files?.[0] ?? null)}
            />
          </div>

          <Button
            onClick={() => submitMutation.mutate()}
            disabled={submitMutation.isPending || !student}
          >
            {submitMutation.isPending ? "Submitting..." : "Submit report"}
          </Button>
        </Card>

        <div className="space-y-4">
          <Card className="space-y-3">
            <CardHeader className="pb-0">
              <CardTitle>Student</CardTitle>
            </CardHeader>
            {student ? (
              <div className="space-y-2">
                <p className="text-sm font-semibold text-text-primary">
                  {student.name}
                </p>
                <p className="text-xs text-text-muted tabular-nums">
                  {student.registerNo} · {student.sectionName}
                </p>
                <StatusBadge domain="card" value={student.cardStatus} />
              </div>
            ) : (
              <p className="text-xs text-text-muted">
                Scan a card to confirm the student before submitting.
              </p>
            )}
          </Card>

          {isStatutory ? <StatutoryNotice /> : null}
        </div>
      </div>
    </div>
  );
}
