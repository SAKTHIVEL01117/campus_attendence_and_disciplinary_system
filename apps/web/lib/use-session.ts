"use client";

import * as React from "react";
import { useRouter } from "next/navigation";
import { useQuery } from "@tanstack/react-query";
import { ROLE_HOME_ROUTE, type Role } from "@campus/shared";
import { apiFetch } from "@/lib/api-client";

export interface MeResponse {
  id: string;
  loginId: string;
  name: string;
  email: string | null;
  role: Role;
  campusId: string | null;
  departmentId: string | null;
  mustChangePassword: boolean;
  hasTotp: boolean;
}

export function useRequireRole(allowedRoles: Role[]) {
  const router = useRouter();
  const query = useQuery({
    queryKey: ["me"],
    queryFn: () => apiFetch<MeResponse>("/me").then((r) => r.data),
    retry: false,
  });

  React.useEffect(() => {
    if (query.isError) {
      router.replace("/login");
      return;
    }
    if (query.data && !allowedRoles.includes(query.data.role)) {
      router.replace(ROLE_HOME_ROUTE[query.data.role] ?? "/login");
    }
  }, [query.isError, query.data, allowedRoles, router]);

  return query;
}
