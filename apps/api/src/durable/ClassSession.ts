import { DurableObject } from "cloudflare:workers";
import type { Env } from "../types";

interface SessionState {
  sectionId: string;
  submitted: boolean;
  scanned: Record<string, string>;
  clientScanIds: string[];
}

export class ClassSession extends DurableObject<Env> {
  private async getState(): Promise<SessionState | null> {
    return (await this.ctx.storage.get<SessionState>("state")) ?? null;
  }

  async fetch(request: Request): Promise<Response> {
    const url = new URL(request.url);
    if (request.method === "POST" && url.pathname === "/init") {
      const body = (await request.json()) as { sectionId: string };
      const existing = await this.getState();
      if (!existing) {
        await this.ctx.storage.put("state", {
          sectionId: body.sectionId,
          submitted: false,
          scanned: {},
          clientScanIds: [],
        } satisfies SessionState);
      }
      return Response.json({ ok: true });
    }

    if (request.method === "POST" && url.pathname === "/scan") {
      const body = (await request.json()) as {
        clientScanId: string;
        studentId: string;
        status: string;
      };
      const state = await this.getState();
      if (!state) {
        return Response.json({ ok: false, code: "NOT_INITIALIZED" }, { status: 409 });
      }
      if (state.submitted) {
        return Response.json({ ok: false, code: "SESSION_SUBMITTED" }, { status: 409 });
      }
      if (state.clientScanIds.includes(body.clientScanId)) {
        return Response.json({ ok: true, outcome: "duplicate_client_scan" });
      }
      if (state.scanned[body.studentId]) {
        state.clientScanIds.push(body.clientScanId);
        await this.ctx.storage.put("state", state);
        return Response.json({ ok: true, outcome: "already_scanned" });
      }
      state.scanned[body.studentId] = body.status;
      state.clientScanIds.push(body.clientScanId);
      await this.ctx.storage.put("state", state);
      return Response.json({ ok: true, outcome: "accepted" });
    }

    if (request.method === "POST" && url.pathname === "/submit") {
      const state = await this.getState();
      if (state) {
        state.submitted = true;
        await this.ctx.storage.put("state", state);
      }
      await this.ctx.storage.setAlarm(Date.now() + 24 * 60 * 60 * 1000);
      return Response.json({ ok: true, scannedCount: Object.keys(state?.scanned ?? {}).length });
    }

    return Response.json({ ok: true });
  }

  async alarm(): Promise<void> {
    await this.ctx.storage.deleteAll();
  }
}
