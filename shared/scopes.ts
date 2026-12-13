// Vigilance scopes (small module, safe to bundle in the app).
export const CA_PROVINCES = ['QC', 'ON', 'NB', 'NS', 'PE', 'NL', 'MB', 'SK', 'AB', 'BC', 'YT', 'NT', 'NU'];
export function isCanadianScope(s: string) { return CA_PROVINCES.includes(s) || s === 'CA'; }

export const SCOPES: Record<string, { label: string; members: string[] }> = {
  QC: { label: 'Québec', members: ['QC'] },
  ON: { label: 'Ontario', members: ['ON'] },
  ATL: { label: 'Provinces atlantiques', members: ['NB', 'NS', 'PE', 'NL'] },
  CA: { label: 'Canada', members: CA_PROVINCES },
};

