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

export interface DropdownPlacement {
  openUp: boolean;
  /** Fixed-position top in LAYOUT-viewport coordinates (same space as getBoundingClientRect). */
  top: number;
  maxHeight: number;
}

/**
 * Place the autocomplete dropdown so it stays inside the *visible* region
 * (visualViewport) even with the iOS keyboard up.
 *
 * The bug this replaces: `bottom` was computed from visualViewport.height
 * but CSS `position: fixed` anchors to the layout viewport. On iPhone
 * (layout 844 tall, keyboard leaving ~500 visible) an upward list got
 * bottom ≈ 121px, i.e. its bottom edge sat at layout y≈723 — behind the
 * keyboard. Typing "rag" matched Thor: Ragnarok, the hint showed, but the
 * suggestion itself was invisible/untappable.
 *
 * All inputs/outputs here are layout-viewport coordinates: the visible
 * region is [visualTop, visualTop + visualHeight] in that space, and the
 * returned `top` is used directly as the fixed-position top.
 */
export function placeDropdown(args: {
  inputTop: number;
  inputBottom: number;
  layoutHeight: number;
  visualTop: number;
  visualHeight: number;
  itemCount: number;
}): DropdownPlacement {
  const gap = 6;
  const margin = 8;
  const desired = Math.min(300, Math.max(52, args.itemCount * 48 + 8));
  const visibleTop = args.visualTop;
  const visibleBottom = Math.min(args.layoutHeight, args.visualTop + args.visualHeight);
  const spaceBelow = visibleBottom - args.inputBottom - gap - margin;
  const spaceAbove = args.inputTop - visibleTop - gap - margin;
  const openUp = spaceBelow < desired && spaceAbove > spaceBelow;
  const available = openUp ? spaceAbove : spaceBelow;
  const maxHeight = Math.max(44, Math.min(desired, available));
  const top = openUp
    ? Math.max(visibleTop + margin, args.inputTop - gap - maxHeight)
    : args.inputBottom + gap;
  return { openUp, top, maxHeight };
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
