import { DurableObject } from "cloudflare:workers";
import { app } from "./app";
import type { Env } from "./types";

export { IssueTimers } from "./workflows/IssueTimers";

/**
 * Live class session coordinator (implemented in Phase 3).
 */
export class ClassSession extends DurableObject<Env> {
  async fetch(): Promise<Response> {
    return new Response(JSON.stringify({ ok: true }), {
      headers: { "content-type": "application/json" },
    });
  }
}

export default app;
