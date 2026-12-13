// Cloudflare Pages Function: same-origin read-only API (no CORS needed). Bind D1 as "DB"
// in Pages → Settings → Bindings. Ingestion runs only in the scheduled Worker.
import { handleApi } from '../../worker/src/api';
import type { DB } from '../../worker/src/db';

export const onRequest = async (ctx: { request: Request; env: { DB?: DB } }) => handleApi(ctx.request, ctx.env.DB, null);
