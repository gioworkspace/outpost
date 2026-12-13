// OUTPOST Worker: Cron-triggered ingestion + read-only snapshot API.
import { handleApi } from './api';
import { runPipeline } from './pipeline';
import type { DB } from './db';

export interface Env {
  DB: DB;
  ALLOWED_ORIGIN?: string; // e.g. https://outpost.pages.dev (CORS for direct Worker API use)
  MAX_SOURCES_PER_RUN?: string;
  USER_AGENT?: string;
  ENGINE_ARTICLE_LIMIT?: string; // lower it if Workers logs report exceeded CPU
}

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const url = new URL(req.url);
    if (url.pathname.startsWith('/api/')) return handleApi(req, env.DB, env.ALLOWED_ORIGIN ?? null);
    return new Response('OUTPOST ingestion worker. Read-only API: /api/snapshot, /api/health', { headers: { 'Content-Type': 'text/plain; charset=utf-8' } });
  },
  async scheduled(_ctrl: ScheduledController, env: Env, ctx: ExecutionContext): Promise<void> {
    ctx.waitUntil((async () => {
      const report = await runPipeline(env.DB, {
        maxSources: Math.max(1, Math.min(4, Number(env.MAX_SOURCES_PER_RUN ?? '3') || 3)),
        userAgent: env.USER_AGENT || 'OUTPOST-PWA/1.0 (personal preparedness dashboard; Cloudflare Worker)',
        log: (m) => console.log(`[outpost] ${m}`),
        articleLimit: Number(env.ENGINE_ARTICLE_LIMIT ?? '') || undefined,
      });
      console.log(`[outpost] run ${report.runId} ${report.skipped ?? 'done'} sources=${report.sources.map((s) => `${s.id}:${s.status}`).join(',')} snapshot=${report.snapshotVersion ?? '-'} engine=${report.engineMs}ms`);
    })());
  },
};
