// RSS/Atom news → ArticleRecord (headline, link, short excerpt only).
import { parseFeedXml } from './xml';
import { canonicalUrl, stableId, toPlainText } from '../util';
import { parseFeedDate } from '../time';
import { classify } from '../classify';
import { findPlaces, isCanadianScope } from '../geo';
import type { SourceDef } from '../sources';
import type { ArticleRecord, ParseResult } from './records';
import type { Region } from '../types';

export const EXCERPT_MAX = 280;

export function regionFromPlaces(placeIds: { place: { country: string; scope: string | null } }[], fallback: Region): { region: Region; basis: 'place' | 'feed-section' } {
  if (!placeIds.length) return { region: fallback, basis: 'feed-section' };
  const first = placeIds[0].place;
  if (first.country === 'CAN' || (first.scope && isCanadianScope(first.scope))) return { region: 'canada', basis: 'place' };
  if (['USA', 'MEX'].includes(first.country)) return { region: 'northAmerica', basis: 'place' };
  // Mentions of Canada anywhere take precedence for the Canada tab
  if (placeIds.some((p) => p.place.country === 'CAN')) return { region: 'canada', basis: 'place' };
  if (placeIds.some((p) => ['USA', 'MEX'].includes(p.place.country))) return { region: 'northAmerica', basis: 'place' };
  return { region: 'world', basis: 'place' };
}

export function parseNewsFeed(xml: string, src: SourceDef, now: Date): ParseResult {
  const { items } = parseFeedXml(xml);
  const out: ArticleRecord[] = [];
  let quarantined = 0, undated = 0;
  const seen = new Set<string>();
  for (const it of items) {
    const url = canonicalUrl(toPlainText(it.link, 2000));
    const title = toPlainText(it.title, 240);
    if (!url || !title) continue;
    if (seen.has(url)) continue;
    seen.add(url);
    const pub = parseFeedDate(toPlainText(it.published, 80), now);
    const upd = parseFeedDate(toPlainText(it.updated, 80), now);
    if (pub.quarantined) { quarantined++; continue; }
    if (!pub.iso) undated++;
    const excerpt = toPlainText(it.description, EXCERPT_MAX) || null;
    const cats = it.categories.map((c) => toPlainText(c, 60));
    const cls = classify(title, excerpt ?? '', cats);
    const places = findPlaces(`${title}. ${excerpt ?? ''}`);
    const reg = regionFromPlaces(places, src.region);
    out.push({
      id: stableId('a', url), sourceId: src.id, canonicalUrl: url, title, excerpt, language: src.language,
      publishedAt: pub.iso, updatedAt: upd.iso, fetchedAt: now.toISOString(), region: reg.region, regionBasis: reg.basis,
      category: cls.category, placeIds: places.slice(0, 6).map((p) => p.id), rights: src.rights,
    });
  }
  return { articles: out, alerts: [], quarantined, undated, itemsSeen: items.length };
}
