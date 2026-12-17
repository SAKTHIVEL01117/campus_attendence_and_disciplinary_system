import { Hono } from "hono";
import type { ApiErrorResponse, HealthResponse } from "@campus/shared";
import { AppError } from "./lib/errors";
import { originCheck } from "./middleware/origin";
import { authRoutes } from "./modules/auth/routes";
import { orgRoutes } from "./modules/org/routes";
import { usersRoutes } from "./modules/users/routes";
import { studentsRoutes } from "./modules/students/routes";
import { cardsRoutes } from "./modules/cards/routes";
import { auditRoutes } from "./modules/audit/routes";
import { issuesRoutes } from "./modules/issues/routes";
import { evidenceRoutes } from "./modules/evidence/routes";
import { passesRoutes } from "./modules/passes/routes";
import { notificationsRoutes } from "./modules/notifications/routes";
import { timetableRoutes } from "./modules/timetable/routes";
import { attendanceRoutes } from "./modules/attendance/routes";
import { reportsRoutes } from "./modules/reports/routes";
import type { AppEnv } from "./types";

export const app = new Hono<AppEnv>();

app.use("*", async (c, next) => {
  const requestId = c.req.header("x-request-id") ?? crypto.randomUUID();
  c.set("requestId", requestId);
  c.header("x-request-id", requestId);
  await next();
});

app.use("/api/v1/*", originCheck);

app.onError((err, c) => {
  const requestId = c.get("requestId") ?? crypto.randomUUID();
  if (err instanceof AppError) {
    const body: ApiErrorResponse = {
      error: {
        code: err.code,
        message: err.message,
        requestId,
      },
    };
    return c.json(body, err.status);
  }

  console.error(
    JSON.stringify({
      level: "error",
      requestId,
      path: c.req.path,
      method: c.req.method,
      message: err.message,
    })
  );
  const body: ApiErrorResponse = {
    error: {
      code: "INTERNAL_ERROR",
      message: "An unexpected error occurred.",
      requestId,
    },
  };
  return c.json(body, 500);
});

app.notFound((c) => {
  const requestId = c.get("requestId") ?? crypto.randomUUID();
  const body: ApiErrorResponse = {
    error: {
      code: "NOT_FOUND",
      message: "Resource not found.",
      requestId,
    },
  };
  return c.json(body, 404);
});

app.get("/api/v1/health", (c) => {
  const payload: HealthResponse = {
    ok: true,
    service: "campus-api",
    environment: c.env.ENVIRONMENT ?? "local",
    timestamp: new Date().toISOString(),
    minAppVersion: c.env.MIN_APP_VERSION ?? "1.0.0",
  };
  return c.json(payload);
});

app.route("/api/v1", authRoutes);
app.route("/api/v1", orgRoutes);
app.route("/api/v1", usersRoutes);
app.route("/api/v1", studentsRoutes);
app.route("/api/v1", cardsRoutes);
app.route("/api/v1", auditRoutes);
app.route("/api/v1", issuesRoutes);
app.route("/api/v1", evidenceRoutes);
app.route("/api/v1", passesRoutes);
app.route("/api/v1", notificationsRoutes);
app.route("/api/v1", timetableRoutes);
app.route("/api/v1", attendanceRoutes);
app.route("/api/v1", reportsRoutes);
