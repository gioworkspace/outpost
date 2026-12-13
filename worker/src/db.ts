// Minimal D1-compatible surface used by the pipeline (implemented by Cloudflare D1 and by
// tests/d1-sqlite.ts over node:sqlite for local integration tests).
export interface Stmt {
  bind(...values: unknown[]): Stmt;
  run(): Promise<{ meta: { changes: number } }>;
  all<T = Record<string, unknown>>(): Promise<{ results: T[] }>;
  first<T = Record<string, unknown>>(): Promise<T | null>;
}
export interface DB {
  prepare(sql: string): Stmt;
  batch(stmts: Stmt[]): Promise<unknown[]>;
}

export function splitSql(sql: string): string[] {
  return sql.split('\n').filter((l) => !l.trim().startsWith('--')).join('\n')
    .split(';').map((s) => s.replace(/--[^\n]*$/gm, '').trim()).filter(Boolean);
}

/** Runs statements in chunks (D1 batch is atomic per call). */
export async function batchAll(db: DB, stmts: Stmt[], chunk = 50) {
  for (let i = 0; i < stmts.length; i += chunk) await db.batch(stmts.slice(i, i + chunk));
}
