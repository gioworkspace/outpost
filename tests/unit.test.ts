import { describe, expect, it } from 'vitest';
import { localDayStart, isToday, parseFeedDate, relativeFr } from '../shared/time';
import { canonicalUrl, toPlainText, decodeEntities, stableId } from '../shared/util';
import { parseFeedXml, MAX_XML_BYTES } from '../shared/parse/xml';
import { classify } from '../shared/classify';
import { findPlaces, admin1At } from '../shared/geo';
import { clusterArticles, independentOwners } from '../shared/cluster';

describe('time (America/Toronto)', () => {
  it('local midnight in winter (EST, UTC-5)', () => {
    expect(localDayStart(new Date('2026-12-13T15:00:00Z')).toISOString()).toBe('2026-12-13T05:00:00.000Z');
    // 00:30 local on Dec 14 is 05:30Z; before midnight local (04:59Z) still Dec 13
    expect(localDayStart(new Date('2026-12-14T04:59:00Z')).toISOString()).toBe('2026-12-13T05:00:00.000Z');
    expect(localDayStart(new Date('2026-12-14T05:01:00Z')).toISOString()).toBe('2026-12-14T05:00:00.000Z');
  });
  it('local midnight in summer (EDT, UTC-4)', () => {
    expect(localDayStart(new Date('2026-07-01T12:00:00Z')).toISOString()).toBe('2026-07-01T04:00:00.000Z');
  });
  it('DST transition days', () => {
    // Spring forward 2026-03-08 (midnight is still EST), fall back 2026-11-01 (midnight is EDT)
    expect(localDayStart(new Date('2026-03-08T18:00:00Z')).toISOString()).toBe('2026-03-08T05:00:00.000Z');
    expect(localDayStart(new Date('2026-11-01T18:00:00Z')).toISOString()).toBe('2026-11-01T04:00:00.000Z');
  });
  it('isToday uses local day, not UTC day', () => {
    const now = new Date('2026-12-14T03:00:00Z'); // 22:00 local Dec 13
    expect(isToday('2026-12-13T06:00:00Z', now)).toBe(true);
    expect(isToday('2026-12-13T04:00:00Z', now)).toBe(false); // 23:00 local Dec 12
    expect(isToday(null, now)).toBe(false);
  });
  it('missing, invalid and future dates', () => {
    const now = new Date('2026-12-13T15:00:00Z');
    expect(parseFeedDate('', now)).toEqual({ iso: null, quarantined: false });
    expect(parseFeedDate('not a date', now)).toEqual({ iso: null, quarantined: false });
    expect(parseFeedDate('Sun, 13 Dec 2026 20:00:00 GMT', now).quarantined).toBe(true);
    expect(parseFeedDate('Sun, 13 Dec 2026 15:05:00 GMT', now).iso).toBe('2026-12-13T15:05:00.000Z'); // within tolerance
    expect(parseFeedDate('Sun, 13 Dec 2026 09:00:00 EST', now).iso).toBe('2026-12-13T14:00:00.000Z');
  });
  it('relative French labels', () => {
    const now = new Date('2026-12-13T15:00:00Z');
    expect(relativeFr('2026-12-13T13:00:00Z', now)).toBe('Il y a 2 h');
    expect(relativeFr('2026-12-13T14:48:00Z', now)).toBe('Il y a 12 min');
    expect(relativeFr(null, now)).toBe('Date inconnue');
  });
});

describe('sanitization & URLs', () => {
  it('strips markup, scripts and decodes entities', () => {
    expect(toPlainText('<p>Hello <script>alert(1)</script><b>w&eacute;rld</b> &amp; co</p>')).toBe('Hello wérld & co');
    expect(toPlainText('&lt;img src=x onerror=alert(1)&gt;Titre')).toBe('Titre');
    expect(toPlainText('a‮b\u0000c')).toBe('abc');
    expect(decodeEntities('&#xD800;&#65;')).toBe('A');
  });
  it('canonicalizes URLs and rejects unsafe schemes', () => {
    expect(canonicalUrl('http://WWW.CBC.ca/news/1?utm_source=x&b=2&a=1#top')).toBe('https://www.cbc.ca/news/1?a=1&b=2');
    expect(canonicalUrl('javascript:alert(1)')).toBeNull();
    expect(canonicalUrl('https://user:pw@evil.com/')).toBeNull();
  });
  it('stable ids are deterministic', () => {
    expect(stableId('a', 'https://x.ca/1')).toBe(stableId('a', 'https://x.ca/1'));
    expect(stableId('a', 'https://x.ca/1')).not.toBe(stableId('a', 'https://x.ca/2'));
  });
});

describe('safe XML extraction', () => {
  it('ignores DTD entities (XXE / billion laughs)', () => {
    const xml = `<?xml version="1.0"?><!DOCTYPE r [<!ENTITY xxe SYSTEM "file:///etc/passwd"><!ENTITY a "aaaaaaaaaa"><!ENTITY b "&a;&a;&a;&a;&a;&a;&a;&a;&a;&a;">]>
      <rss><channel><item><title>&xxe; &b; Titre</title><link>https://ici.radio-canada.ca/x</link></item></channel></rss>`;
    const r = parseFeedXml(xml);
    expect(r.items).toHaveLength(1);
    expect(toPlainText(r.items[0].title)).toBe('&xxe; &b; Titre');
    expect(r.items[0].title).not.toContain('root:');
  });
  it('rejects oversized payloads', () => {
    expect(() => parseFeedXml('x'.repeat(MAX_XML_BYTES + 1))).toThrow('xml_too_large');
  });
  it('parses Atom links', () => {
    const r = parseFeedXml('<feed><entry><title>T</title><link rel="alternate" href="https://x.ca/a"/><updated>2026-12-13T10:00:00Z</updated></entry></feed>');
    expect(r.kind).toBe('atom');
    expect(r.items[0].link).toBe('https://x.ca/a');
  });
});

describe('classification', () => {
  it('detects categories bilingually', () => {
    expect(classify('Avertissement de pluie verglaçante pour Montréal').category).toBe('weather');
    expect(classify('Hydro-Québec : 200 000 clients privés d’électricité, panne de courant').category).toBe('infrastructure');
    expect(classify('Gas prices jump 10 cents overnight').category).toBe('fuel');
  });
  it('applies negation/context checks', () => {
    expect(classify('Il y a 28 ans, la crise du verglas paralysait le Québec').negated).toBe(true);
    expect(classify('Exercice de simulation de panne au centre-ville').category).toBe('other');
    expect(classify('Le Canadien gagne le match malgré la tempête').category).toBe('other');
  });
});

describe('places', () => {
  it('finds unambiguous places and skips ambiguous names', () => {
    const p = findPlaces('Montréal et Québec sous la pluie verglaçante; London reste calme').map((x) => x.id);
    expect(p).toContain('city:CAN:montreal');
    expect(p).toContain('adm1:CAN:QC');
    expect(p.some((id) => id.includes('london'))).toBe(false);
  });
  it('province point-in-polygon', () => {
    expect(admin1At(-73.6, 45.5)).toBe('QC');
    expect(admin1At(-79.4, 43.7)).toBe('ON');
    expect(admin1At(-73.97, 40.78)).toBe('NY');
    expect(admin1At(-73.75, 45.45)).toBe('QC');
    expect(admin1At(2.35, 48.85)).toBeNull();
  });
});

describe('clustering', () => {
  const t = '2026-12-13T12:00:00Z';
  const mk = (id: string, title: string, owner: string, places: string[] = [], category = 'other') => ({ id, title, publishedAt: t, fetchedAt: t, category, placeIds: places, ownerGroup: owner });
  it('groups the same story and counts independent owners', () => {
    const c = clusterArticles([
      mk('1', 'Missile strikes hit Kyiv as Ukraine war escalates', 'bbc', ['adm0:UKR'], 'geopolitics'),
      mk('2', 'Russian missile strikes on Kyiv kill civilians, Ukraine says', 'al-jazeera', ['adm0:UKR'], 'geopolitics'),
      mk('3', 'Senate passes spending bill in Washington', 'npr'),
    ]);
    const sizes = [...c.values()].map((g) => g.length).sort();
    expect(sizes).toEqual([1, 2]);
    const g = [...c.values()].find((x) => x.length === 2)!;
    expect(independentOwners(g)).toBe(2);
  });
  it('syndicated copies (same owner) are not independent', () => {
    expect(independentOwners([{ ownerGroup: 'cbc-radio-canada' }, { ownerGroup: 'cbc-radio-canada' }])).toBe(1);
  });
  it('does not merge unrelated storms that only share keywords', () => {
    const c = clusterArticles([
      mk('1', 'Winter storm warning issued for Buffalo snow', 'npr', ['city:USA:buffalo'], 'weather'),
      mk('2', 'Winter storm warning issued for Halifax snow', 'cbc', ['city:CAN:halifax'], 'weather'),
    ]);
    expect(c.size).toBe(2);
  });
});
