import { parseNewsFeed } from './news';
import { parseCccs, parseEccc, parseGdacs, parseNws, parseUsgs, parseWhoDon } from './official';
import type { SourceDef } from '../sources';
import type { ParseResult } from './records';

export function parseSource(text: string, src: SourceDef, now: Date): ParseResult {
  switch (src.parser) {
    case 'rss': return parseNewsFeed(text, src, now);
    case 'eccc-ogc': return parseEccc(text, src, now);
    case 'nws': return parseNws(text, src, now);
    case 'usgs': return parseUsgs(text, src, now);
    case 'gdacs': return parseGdacs(text, src, now);
    case 'cccs-rss': return parseCccs(text, src, now);
    case 'who-don': return parseWhoDon(text, src, now);
  }
}
export type { ParseResult } from './records';
