import { Hono } from "hono";
import { and, eq, or } from "drizzle-orm";
import {
  attendanceSummary,
  campuses,
  createCoreDb,
  departments,
  issueCategories,
  issues,
  sections,
  settings,
  students,
  subjects,
  timetableSlots,
} from "@campus/db";
import { AppError, ok } from "../../lib/errors";
import { requireAuth } from "../../middleware/auth";
import { requirePermission } from "../../middleware/permissions";
import type { AppEnv } from "../../types";

import { writeAuditLog } from "../audit/repo";

export const reportsRoutes = new Hono<AppEnv>();

reportsRoutes.use("/reports/*", requireAuth);

function sanitizeCsvCell(value: string): string {
  const safe = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
  return `"${safe.replace(/"/g, '""')}"`;
}

function toIsoWeekLabel(isoDate: string): string {
  const d = new Date(isoDate);
  const utc = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate()));
  const dayNum = utc.getUTCDay() || 7;
  utc.setUTCDate(utc.getUTCDate() + 4 - dayNum);
  const yearStart = new Date(Date.UTC(utc.getUTCFullYear(), 0, 1));
  const weekNo = Math.ceil(((utc.getTime() - yearStart.getTime()) / 86400000 + 1) / 7);
  return `${utc.getUTCFullYear()}-W${String(weekNo).padStart(2, "0")}`;
}

reportsRoutes.get(
  "/reports/attendance",
  requirePermission("view_reports"),
  async (c) => {
    const actor = c.get("user");
    const scope = c.get("scope");
    const db = createCoreDb(c.env.DB);
    const format = c.req.query("format");
    const academicYear = c.req.query("academicYear")?.trim() || "2026-27";

    const conditions = [eq(attendanceSummary.academicYear, academicYear)];
    if (scope === "campus") {
      if (!actor.campusId) throw new AppError(403, "FORBIDDEN", "No campus scope.");
      conditions.push(eq(departments.campusId, actor.campusId));
    } else if (scope === "dept") {
      if (!actor.departmentId) throw new AppError(403, "FORBIDDEN", "No dept scope.");
      conditions.push(eq(departments.id, actor.departmentId));
    } else if (scope === "own" && actor.role === "student") {
      conditions.push(eq(students.userId, actor.id));
    } else if (scope === "own" && actor.role === "staff") {
      const staffSlots = await db
        .select({
          sectionId: timetableSlots.sectionId,
          subjectId: timetableSlots.subjectId,
        })
        .from(timetableSlots)
        .where(eq(timetableSlots.staffUserId, actor.id));
      if (staffSlots.length === 0) {
        if (format === "csv") {
          await writeAuditLog(db, {
            actorId: actor.id,
            action: "reports.attendance_exported",
            entity: "attendance_summary",
            reason: `academicYear=${academicYear}, rows=0`,
          });
          return new Response(
            "campus,department,register_no,student_name,subject,held,attended,pct",
            {
              headers: {
                "content-type": "text/csv; charset=utf-8",
                "content-disposition": 'attachment; filename="attendance-report.csv"',
              },
            }
          );
        }
        return ok(c, {
          thresholdPct: 75,
          campuses: [],
          departments: [],
          totalRows: 0,
        });
      }
      const pairFilters = staffSlots.map((s) =>
        and(
          eq(students.sectionId, s.sectionId),
          eq(attendanceSummary.subjectId, s.subjectId)
        )
      );
      conditions.push(or(...pairFilters)!);
    } else if (scope !== "all") {
      throw new AppError(403, "FORBIDDEN", "Not allowed to view attendance reports.");
    }

    const rows = await db
      .select({
        campusId: campuses.id,
        campusCode: campuses.code,
        campusName: campuses.name,
        departmentId: departments.id,
        departmentCode: departments.code,
        studentId: students.id,
        registerNo: students.registerNo,
        studentName: students.name,
        subjectCode: subjects.code,
        held: attendanceSummary.held,
        attended: attendanceSummary.attended,
      })
      .from(attendanceSummary)
      .innerJoin(students, eq(attendanceSummary.studentId, students.id))
      .innerJoin(sections, eq(students.sectionId, sections.id))
      .innerJoin(departments, eq(sections.departmentId, departments.id))
      .innerJoin(campuses, eq(departments.campusId, campuses.id))
      .innerJoin(subjects, eq(attendanceSummary.subjectId, subjects.id))
      .where(and(...conditions))
      .limit(format === "csv" ? 5000 : 10000);

    const [thresholdRow] = await db
      .select({ value: settings.value })
      .from(settings)
      .where(eq(settings.key, "attendance_threshold_pct"))
      .limit(1);
    const thresholdPct = Number(thresholdRow?.value ?? "75") || 75;

    if (format === "csv") {
      await writeAuditLog(db, {
        actorId: actor.id,
        action: "reports.attendance_exported",
        entity: "attendance_summary",
        reason: `academicYear=${academicYear}, rows=${rows.length}`,
      });
      const csvLines = [
        "campus,department,register_no,student_name,subject,held,attended,pct",
        ...rows.map((r) => {
          const pct = r.held > 0 ? Math.round((r.attended / r.held) * 100) : 100;
          return [
            sanitizeCsvCell(r.campusCode),
            sanitizeCsvCell(r.departmentCode),
            sanitizeCsvCell(r.registerNo),
            sanitizeCsvCell(r.studentName),
            sanitizeCsvCell(r.subjectCode),
            String(r.held),
            String(r.attended),
            String(pct),
          ].join(",");
        }),
      ];
      return new Response(csvLines.join("\n"), {
        headers: {
          "content-type": "text/csv; charset=utf-8",
          "content-disposition": 'attachment; filename="attendance-report.csv"',
        },
      });
    }

    const byCampus = new Map<
      string,
      { campusCode: string; campusName: string; held: number; attended: number }
    >();
    const byDept = new Map<
      string,
      {
        departmentCode: string;
        campusCode: string;
        held: number;
        attended: number;
        shortageCount: number;
      }
    >();

    for (const r of rows) {
      const cEntry = byCampus.get(r.campusId) ?? {
        campusCode: r.campusCode,
        campusName: r.campusName,
        held: 0,
        attended: 0,
      };
      cEntry.held += r.held;
      cEntry.attended += r.attended;
      byCampus.set(r.campusId, cEntry);

      const dEntry = byDept.get(r.departmentId) ?? {
        departmentCode: r.departmentCode,
        campusCode: r.campusCode,
        held: 0,
        attended: 0,
        shortageCount: 0,
      };
      dEntry.held += r.held;
      dEntry.attended += r.attended;
      const pct = r.held > 0 ? (r.attended / r.held) * 100 : 100;
      if (pct < thresholdPct) dEntry.shortageCount += 1;
      byDept.set(r.departmentId, dEntry);
    }

    return ok(c, {
      thresholdPct,
      campuses: Array.from(byCampus.values()).map((x) => ({
        ...x,
        pct: x.held > 0 ? Math.round((x.attended / x.held) * 100) : 100,
      })),
      departments: Array.from(byDept.values()).map((x) => ({
        ...x,
        pct: x.held > 0 ? Math.round((x.attended / x.held) * 100) : 100,
      })),
      totalRows: rows.length,
    });
  }
);

reportsRoutes.get(
  "/reports/discipline",
  requirePermission("view_reports"),
  async (c) => {
    const actor = c.get("user");
    const scope = c.get("scope");
    const db = createCoreDb(c.env.DB);

    const conditions = [];
    if (scope === "campus") {
      if (!actor.campusId) throw new AppError(403, "FORBIDDEN", "No campus scope.");
      conditions.push(eq(departments.campusId, actor.campusId));
    } else if (scope === "dept") {
      if (!actor.departmentId) throw new AppError(403, "FORBIDDEN", "No dept scope.");
      conditions.push(eq(departments.id, actor.departmentId));
    } else if (scope === "own") {
      if (actor.role === "staff") {
        conditions.push(eq(issues.raisedBy, actor.id));
      } else if (actor.role === "student") {
        conditions.push(eq(students.userId, actor.id));
      }
    }

    const rows = await db
      .select({
        id: issues.id,
        studentId: issues.studentId,
        registerNo: students.registerNo,
        studentName: students.name,
        campusCode: campuses.code,
        departmentCode: departments.code,
        severity: issueCategories.severity,
        status: issues.status,
        escalationLevel: issues.escalationLevel,
        createdAt: issues.createdAt,
      })
      .from(issues)
      .innerJoin(students, eq(issues.studentId, students.id))
      .innerJoin(departments, eq(issues.departmentId, departments.id))
      .innerJoin(campuses, eq(departments.campusId, campuses.id))
      .innerJoin(issueCategories, eq(issues.categoryId, issueCategories.id))
      .where(conditions.length > 0 ? and(...conditions) : undefined);

    const byWeek = new Map<string, number>();
    const bySeverity: Record<string, number> = {
      low: 0,
      medium: 0,
      high: 0,
      critical: 0,
    };
    const studentCounts = new Map<
      string,
      { studentId: string; registerNo: string; studentName: string; count: number }
    >();

    let openCount = 0;
    let escalatedCount = 0;

    for (const r of rows) {
      const weekKey = toIsoWeekLabel(r.createdAt);
      byWeek.set(weekKey, (byWeek.get(weekKey) ?? 0) + 1);
      bySeverity[r.severity] = (bySeverity[r.severity] ?? 0) + 1;
      if (r.status !== "closed" && r.status !== "dismissed") openCount += 1;
      if (r.escalationLevel > 0) escalatedCount += 1;

      const sEntry = studentCounts.get(r.studentId) ?? {
        studentId: r.studentId,
        registerNo: r.registerNo,
        studentName: r.studentName,
        count: 0,
      };
      sEntry.count += 1;
      studentCounts.set(r.studentId, sEntry);
    }

    const repeatCases = Array.from(studentCounts.values())
      .filter((s) => s.count >= 2)
      .sort((a, b) => b.count - a.count);

    const weeklySeries = Array.from(byWeek.entries())
      .sort(([a], [b]) => a.localeCompare(b))
      .map(([label, count]) => ({ label, count }));

    return ok(c, {
      total: rows.length,
      openCount,
      escalatedCount,
      bySeverity,
      byWeek: weeklySeries,
      byDay: weeklySeries,
      repeatCases,
    });
  }
);
