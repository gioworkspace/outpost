// Minimal, safe RSS/Atom extraction. Not a general XML parser by design:
// - DOCTYPE/ENTITY declarations are removed and never expanded (no XXE / billion laughs)
// - input size and item count are bounded by the caller and here
// - all extracted strings are later sanitized with toPlainText()

export interface RawItem {
  title: string;
  link: string;
  guid: string;
  published: string;
  updated: string;
  description: string;
  categories: string[];
  ext: Record<string, string>; // namespaced extras (georss:point, gdacs:alertlevel, ...)
}

export const MAX_XML_BYTES = 1_500_000;
export const MAX_ITEMS = 60;

function unwrap(s: string): string {
  const c = s.match(/^\s*<!\[CDATA\[([\s\S]*?)\]\]>\s*$/);
  return c ? c[1] : s;
}

function esc(name: string) { return name.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'); }

export function tagText(block: string, name: string): string {
  const m = block.match(new RegExp(`<${esc(name)}(?:\\s[^>]*)?>([\\s\\S]*?)</${esc(name)}>`, 'i'));
  return m ? unwrap(m[1]).trim() : '';
}

function allTagText(block: string, name: string, max = 10): string[] {
  const re = new RegExp(`<${esc(name)}(?:\\s[^>]*)?>([\\s\\S]*?)</${esc(name)}>`, 'gi');
  const out: string[] = [];
  let m: RegExpExecArray | null;
  while ((m = re.exec(block)) && out.length < max) out.push(unwrap(m[1]).trim());
  return out;
}

function attr(tag: string, a: string): string {
  const m = tag.match(new RegExp(`\\s${a}\\s*=\\s*("([^"]*)"|'([^']*)')`, 'i'));
  return m ? (m[2] ?? m[3] ?? '') : '';
}

const EXT_TAGS = [
  'georss:point', 'georss:polygon', 'geo:lat', 'geo:long', 'gdacs:alertlevel', 'gdacs:eventtype', 'gdacs:country',
  'gdacs:severity', 'gdacs:fromdate', 'gdacs:todate', 'gdacs:iscurrent', 'gdacs:eventid', 'dc:date', 'dc:creator',
  'media:title', 'cap:severity', 'cap:urgency', 'cap:certainty', 'cap:event', 'cap:effective', 'cap:expires', 'cap:areaDesc', 'cap:msgType', 'cap:status',
];

export function parseFeedXml(xml: string): { kind: 'rss' | 'atom' | 'unknown'; items: RawItem[] } {
  if (xml.length > MAX_XML_BYTES) throw new Error('xml_too_large');
  let s = xml.replace(/<!DOCTYPE[\s\S]*?(\[[\s\S]*?\]\s*)?>/gi, '').replace(/<!ENTITY[\s\S]*?>/gi, '');
  s = s.replace(/<!--[\s\S]*?-->/g, '');
  const isAtom = /<feed[\s>]/i.test(s) && /<entry[\s>]/i.test(s);
  const isRss = /<item[\s>]/i.test(s);
  const items: RawItem[] = [];
  const re = isAtom && !isRss ? /<entry(?:\s[^>]*)?>([\s\S]*?)<\/entry>/gi : /<item(?:\s[^>]*)?>([\s\S]*?)<\/item>/gi;
  let m: RegExpExecArray | null;
  while ((m = re.exec(s)) && items.length < MAX_ITEMS) {
    const b = m[1];
    let link = tagText(b, 'link');
    if (!link || link.startsWith('<')) {
      // Atom: <link rel="alternate" href="..."/>
      const links = b.match(/<link\b[^>]*>/gi) ?? [];
      const alt = links.find((l) => !/rel\s*=/.test(l) || /rel\s*=\s*["']alternate["']/i.test(l)) ?? links[0];
      link = alt ? attr(alt, 'href') : '';
    }
    const ext: Record<string, string> = {};
    for (const t of EXT_TAGS) { const v = tagText(b, t); if (v) ext[t] = v; }
    items.push({
      title: tagText(b, 'title'),
      link: link.trim(),
      guid: tagText(b, 'guid') || tagText(b, 'id'),
      published: tagText(b, 'pubDate') || tagText(b, 'published') || ext['dc:date'] || '',
      updated: tagText(b, 'updated') || tagText(b, 'atom:updated'),
      description: tagText(b, 'description') || tagText(b, 'summary') || tagText(b, 'content'),
      categories: allTagText(b, 'category', 8).concat((b.match(/<category\b[^>]*term="([^"]*)"/gi) ?? []).map((x) => attr(x, 'term'))),
      ext,
    });
  }
  return { kind: isAtom && !isRss ? 'atom' : isRss ? 'rss' : 'unknown', items };
}
