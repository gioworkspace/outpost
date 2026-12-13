// D1-compatible adapter over node:sqlite for integration tests and the CI live run.
import { DatabaseSync } from 'node:sqlite';
import type { DB, Stmt } from '../worker/src/db';

function runSync(s: Stmt) { return (s as Stmt & { _sync: () => unknown })._sync(); }

export function createSqliteD1(path = ':memory:'): DB & { raw: DatabaseSync; reads: number; writes: number } {
  const raw = new DatabaseSync(path);
  raw.exec('PRAGMA foreign_keys = ON');
  const self = {
    raw, reads: 0, writes: 0,
    prepare(sql: string): Stmt {
      let params: unknown[] = [];
      const norm = (v: unknown) => (v === undefined ? null : typeof v === 'boolean' ? (v ? 1 : 0) : v);
      const stmt: Stmt & { _sync: () => { meta: { changes: number } } } = {
        _sync() { const r = raw.prepare(sql).run(...(params as never[])); self.writes += Number(r.changes); return { meta: { changes: Number(r.changes) } }; },
        bind(...values: unknown[]) { params = values.map(norm); return stmt; },
        async run() { const r = raw.prepare(sql).run(...(params as never[])); self.writes += Number(r.changes); return { meta: { changes: Number(r.changes) } }; },
        async all<T>() { const rows = raw.prepare(sql).all(...(params as never[])) as T[]; self.reads += rows.length; return { results: rows.map((r) => ({ ...(r as object) }) as T) }; },
        async first<T>() { const r = raw.prepare(sql).get(...(params as never[])) as T | undefined; self.reads += r ? 1 : 0; return r ? ({ ...(r as object) } as T) : null; },
      };
      return stmt;
    },
    async batch(stmts: Stmt[]) {
      // Statements run synchronously inside one transaction (like a D1 batch); no awaits in between.
      raw.exec('BEGIN');
      try {
        const out = [];
        for (const s of stmts) out.push(runSync(s));
        raw.exec('COMMIT');
        return out;
      } catch (e) { raw.exec('ROLLBACK'); throw e; }
    },
  };
  return self;
}
