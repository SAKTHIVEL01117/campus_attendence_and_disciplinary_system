import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import type { DatabaseSync } from "node:sqlite";

export function applyCoreMigrations(sqlite: DatabaseSync): void {
  const dir = resolve(process.cwd(), "../../packages/db/migrations/core");
  sqlite.exec(readFileSync(resolve(dir, "0001_initial_core.sql"), "utf8"));
  sqlite.exec(readFileSync(resolve(dir, "0002_rate_limits.sql"), "utf8"));
}

export function applyAttendanceMigrations(sqlite: DatabaseSync): void {
  const dir = resolve(process.cwd(), "../../packages/db/migrations/attendance");
  sqlite.exec(readFileSync(resolve(dir, "0001_initial_attendance.sql"), "utf8"));
}

export function createSqliteD1(sqlite: DatabaseSync): D1Database {
  const makeStatement = (sql: string, params: unknown[] = []) => {
    const isRead = /^\s*(SELECT|PRAGMA|WITH)\b/i.test(sql);
    const execAll = () => {
      const stmt = sqlite.prepare(sql);
      return {
        results: stmt.all(...(params as never[])) as Record<string, unknown>[],
        success: true,
        meta: {},
      };
    };
    const execRun = () => {
      const stmt = sqlite.prepare(sql);
      const info = stmt.run(...(params as never[]));
      return {
        results: [],
        success: true,
        meta: { changes: Number(info.changes), last_row_id: Number(info.lastInsertRowid) },
      };
    };

    return {
      bind: (...args: unknown[]) => makeStatement(sql, args),
      all: async () => execAll(),
      raw: async () => {
        const stmt = sqlite.prepare(sql);
        stmt.setReturnArrays(true);
        return stmt.all(...(params as never[])) as unknown as unknown[][];
      },
      first: async (col?: string) => {
        const stmt = sqlite.prepare(sql);
        const row = stmt.get(...(params as never[])) as Record<string, unknown> | undefined;
        if (!row) return null;
        return col ? (row[col] ?? null) : row;
      },
      run: async () => execRun(),
      _execBatch: () => (isRead ? execAll() : execRun()),
    };
  };

  return {
    prepare: (sql: string) => makeStatement(sql) as unknown as D1PreparedStatement,
    batch: async (stmts: D1PreparedStatement[]) => {
      sqlite.exec("BEGIN");
      try {
        const results = [];
        for (const s of stmts) {
          results.push((s as unknown as { _execBatch: () => unknown })._execBatch());
        }
        sqlite.exec("COMMIT");
        return results;
      } catch (err) {
        sqlite.exec("ROLLBACK");
        throw err;
      }
    },
    exec: async (sql: string) => {
      sqlite.exec(sql);
      return { count: 0, duration: 0 };
    },
    dump: async () => new ArrayBuffer(0),
    withSession: () => {
      throw new Error("Not implemented");
    },
  } as unknown as D1Database;
}

export function createMemoryR2(): R2Bucket {
  const store = new Map<string, Uint8Array>();
  return {
    put: async (key: string, value: ArrayBuffer | Uint8Array | string) => {
      const bytes =
        typeof value === "string"
          ? new TextEncoder().encode(value)
          : value instanceof Uint8Array
            ? value
            : new Uint8Array(value);
      store.set(key, bytes);
      return null;
    },
    get: async (key: string) => {
      const bytes = store.get(key);
      if (!bytes) return null;
      return {
        body: new ReadableStream({
          start(controller) {
            controller.enqueue(bytes);
            controller.close();
          },
        }),
      } as unknown as R2ObjectBody;
    },
  } as unknown as R2Bucket;
}
