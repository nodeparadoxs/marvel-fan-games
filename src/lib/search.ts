export interface AcOption {
  id: string;
  label: string;
  meta?: string;
  /** Extra searchable text (aliases, actor, variants). Comma-separated alias phrases are matched whole. */
  search?: string;
}

export function normalizeSearch(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

function aliasPhrases(option: AcOption): string[] {
  if (!option.search) return [];
  return option.search.split(',').map((p) => normalizeSearch(p)).filter(Boolean);
}

/**
 * Ranked matching: exact label > label prefix > label word prefix >
 * alias phrase prefix / all query words prefix-matching > substring
 * (only for 4+ char queries, so "ant" never offers Black Panther).
 * "Wanda", "Maximoff", "Tony", "Rhodey", "Bucky", "Kang" all resolve
 * through the alias phrases in `search`.
 */
export function filterAcOptions(options: AcOption[], query: string): AcOption[] {
  const q = normalizeSearch(query);
  if (!q) return options.slice(0, 12);
  const qWords = q.split(' ');
  const tiers: AcOption[][] = [[], [], [], [], []];
  for (const o of options) {
    const label = normalizeSearch(o.label);
    const words = label.split(' ');
    const phrases = aliasPhrases(o);
    const extra = normalizeSearch(`${o.meta || ''} ${o.search || ''}`);
    const extraWords = extra.split(' ');
    if (label === q) tiers[0].push(o);
    else if (label.startsWith(q)) tiers[1].push(o);
    else if (words.some((w) => w.startsWith(q)) || phrases.some((p) => p === q)) tiers[2].push(o);
    else if (
      phrases.some((p) => p.startsWith(q))
      || qWords.every((qw) => extraWords.some((w) => w.startsWith(qw)) || words.some((w) => w.startsWith(qw)))
    ) tiers[3].push(o);
    else if (q.length >= 4 && (label.includes(q) || extra.includes(q))) tiers[4].push(o);
  }
  return tiers.flat().slice(0, 16);
}

/** Exact label first, then exact alias phrase ("Wanda" -> Scarlet Witch) so Enter submits. */
export function exactAcMatch(options: AcOption[], query: string): AcOption | null {
  const q = normalizeSearch(query);
  if (!q) return null;
  return (
    options.find((o) => normalizeSearch(o.label) === q)
    || options.find((o) => aliasPhrases(o).some((p) => p === q))
    || null
  );
}
