// Time handling. All storage is UTC ISO-8601; "today" is the America/Toronto local calendar day.
export const LOCAL_TZ = 'America/Toronto';
export const FUTURE_TOLERANCE_MS = 10 * 60 * 1000; // 10 min clock skew tolerance

const FMT = new Map<string, Intl.DateTimeFormat>();
function fmtFor(tz: string) {
  let f = FMT.get(tz);
  if (!f) {
    f = new Intl.DateTimeFormat('en-CA', { timeZone: tz, year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23' });
    FMT.set(tz, f);
  }
  return f;
}
function partsInTz(d: Date, tz: string) {
  const f = fmtFor(tz);
  const p: Record<string, number> = {};
  for (const x of f.formatToParts(d)) if (x.type !== 'literal') p[x.type] = parseInt(x.value, 10);
  return p as { year: number; month: number; day: number; hour: number; minute: number; second: number };
}

/** Offset (ms) of tz from UTC at instant d. */
function tzOffsetMs(d: Date, tz: string): number {
  const p = partsInTz(d, tz);
  const asUtc = Date.UTC(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  return asUtc - Math.floor(d.getTime() / 1000) * 1000;
}

/** UTC instant of local midnight (start of the local calendar day containing `now`). DST-safe. */
export function localDayStart(now: Date, tz = LOCAL_TZ): Date {
  const p = partsInTz(now, tz);
  const guess = Date.UTC(p.year, p.month - 1, p.day, 0, 0, 0);
  // Midnight local = guess - offset(at midnight). Iterate twice for DST transitions.
  let t = guess - tzOffsetMs(new Date(guess), tz);
  t = guess - tzOffsetMs(new Date(t), tz);
  return new Date(t);
}

export function localDateKey(d: Date, tz = LOCAL_TZ): string {
  const p = partsInTz(d, tz);
  return `${p.year}-${String(p.month).padStart(2, '0')}-${String(p.day).padStart(2, '0')}`;
}

/**
 * Parses a feed date. Returns null for missing/invalid dates (=> "date inconnue", never "today"),
 * and { quarantined: true } for timestamps too far in the future.
 */
export function parseFeedDate(raw: unknown, now: Date): { iso: string | null; quarantined: boolean } {
  if (typeof raw !== 'string' && typeof raw !== 'number') return { iso: null, quarantined: false };
  const s = String(raw).trim();
  if (!s) return { iso: null, quarantined: false };
  let t = typeof raw === 'number' ? raw : Date.parse(s);
  if (!Number.isFinite(t)) {
    // RFC-822 variants with timezone names Date.parse may not know
    const m = s.match(/(\d{1,2}) (\w{3}) (\d{4}) (\d{2}):(\d{2})(?::(\d{2}))? ?([A-Z]{2,4}|[+-]\d{4})?/);
    if (m) {
      const zones: Record<string, string> = { EST: '-0500', EDT: '-0400', CST: '-0600', CDT: '-0500', MST: '-0700', MDT: '-0600', PST: '-0800', PDT: '-0700', GMT: '+0000', UTC: '+0000', UT: '+0000' };
      const z = m[7] ? (zones[m[7]] ?? m[7]) : '+0000';
      t = Date.parse(`${m[1]} ${m[2]} ${m[3]} ${m[4]}:${m[5]}:${m[6] ?? '00'} ${z}`);
    }
  }
  if (!Number.isFinite(t)) return { iso: null, quarantined: false };
  if (t > now.getTime() + FUTURE_TOLERANCE_MS) return { iso: null, quarantined: true };
  if (t < Date.UTC(2000, 0, 1)) return { iso: null, quarantined: false };
  return { iso: new Date(t).toISOString(), quarantined: false };
}

let dayCache: { key: number; tz: string; start: number } | null = null;
function dayStartMs(now: Date, tz: string): number {
  const key = Math.floor(now.getTime() / 60000);
  if (dayCache && dayCache.key === key && dayCache.tz === tz) return dayCache.start;
  const start = localDayStart(now, tz).getTime();
  dayCache = { key, tz, start };
  return start;
}

export function isToday(iso: string | null, now: Date, tz = LOCAL_TZ): boolean {
  if (!iso) return false;
  const t = Date.parse(iso);
  return t >= dayStartMs(now, tz) && t <= now.getTime() + FUTURE_TOLERANCE_MS;
}

/** "Il y a 2 h", "Il y a 12 min", "Hier", or a date. */
export function relativeFr(iso: string | null, now: Date, tz = LOCAL_TZ): string {
  if (!iso) return 'Date inconnue';
  const t = Date.parse(iso);
  const diff = Math.max(0, now.getTime() - t);
  const min = Math.round(diff / 60000);
  if (min < 1) return 'À l’instant';
  if (min < 60) return `Il y a ${min} min`;
  const h = Math.floor(min / 60);
  if (isToday(iso, now, tz) || h < 12) return `Il y a ${h} h`;
  const ds = dayStartMs(now, tz);
  if (t >= ds - 86400000) return 'Hier';
  return new Intl.DateTimeFormat('fr-CA', { timeZone: tz, day: 'numeric', month: 'short' }).format(new Date(t));
}

export function formatDateTimeFr(iso: string | null, tz = LOCAL_TZ): string {
  if (!iso) return 'inconnue';
  return new Intl.DateTimeFormat('fr-CA', { timeZone: tz, dateStyle: 'medium', timeStyle: 'short' }).format(new Date(iso));
}
