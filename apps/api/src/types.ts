import type { Role, ScopeLevel } from "@campus/shared";

export interface AuthUser {
  id: string;
  loginId: string;
  name: string;
  email: string | null;
  role: Role;
  campusId: string | null;
  departmentId: string | null;
  mustChangePassword: boolean;
  hasTotp: boolean;
  sessionTokenHash: string;
}

export interface Env {
  ENVIRONMENT: string;
  APP_ORIGIN: string;
  MIN_APP_VERSION: string;
  DB: D1Database;
  ATT_2026: D1Database;
  FILES: R2Bucket;
  EVENTS: Queue;
  CLASS_SESSION: DurableObjectNamespace;
  ISSUE_TIMERS: Workflow;
  TOTP_ENCRYPTION_KEY?: string;
  PASS_SIGNING_KEY?: string;
  TURNSTILE_SECRET?: string;
}

export type AppVariables = {
  requestId: string;
  user: AuthUser;
  scope: ScopeLevel;
};

export type AppEnv = {
  Bindings: Env;
  Variables: AppVariables;
};
