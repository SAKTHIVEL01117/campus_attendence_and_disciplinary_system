import type { Role, ScopeLevel } from "@campus/shared";
import type { StorageAdapter } from "@campus/storage";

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
  B2_ENDPOINT: string;
  B2_REGION: string;
  B2_BUCKET_NAME: string;
  B2_ACCESS_KEY_ID?: string;
  B2_SECRET_ACCESS_KEY?: string;
  STORAGE?: StorageAdapter;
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
