import React, { useMemo, useState, useRef, useEffect, useCallback, useId } from 'react';
import { createPortal } from 'react-dom';

export type { AcOption } from '../lib/search';
import { filterAcOptions, exactAcMatch, placeDropdown, type AcOption } from '../lib/search';
export { filterAcOptions, exactAcMatch };

interface Props {
  options: AcOption[];
  placeholder: string;
  disabled?: boolean;
  onSelect: (opt: AcOption) => void;
  buttonLabel?: string;
  /** Word used in the "no match" hint, e.g. "movie or show" / "hero". */
  noun?: string;
}

/**
 * Autocomplete whose dropdown is rendered in a portal with fixed positioning,
 * so it can never be clipped by the game card's overflow:hidden (the mobile
 * "red sliver" bug) and stays fully visible/scrollable above the iPhone
 * keyboard. Tapping a suggestion guesses immediately; Enter guesses an exact
 * match (or the highlighted suggestion). Unrecognized text can never submit:
 * Guess is disabled with a clear "no match" hint instead of failing silently.
 */
export function AutocompleteInput({ options, placeholder, disabled, onSelect, buttonLabel = 'Guess', noun = 'title' }: Props) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [highlight, setHighlight] = useState(0);
  const [rect, setRect] = useState<{ left: number; width: number; top: number; bottom: number } | null>(null);
  const [view, setView] = useState<{ layoutH: number; layoutW: number; visualTop: number; visualH: number } | null>(null);
  const wrapRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const listId = useId().replace(/[:]/g, '');

  const filtered = useMemo(() => filterAcOptions(options, query), [options, query]);
  const exact = useMemo(() => exactAcMatch(options, query), [options, query]);
  const trimmed = query.trim();
  const noMatch = Boolean(trimmed) && filtered.length === 0;
  const canSubmit = !disabled && Boolean(exact);

  const updateRect = useCallback(() => {
    const el = inputRef.current;
    if (!el) return;
    const r = el.getBoundingClientRect();
    setRect({ left: r.left, width: r.width, top: r.top, bottom: r.bottom });
    const vv = window.visualViewport;
    setView({
      layoutH: window.innerHeight,
      layoutW: window.innerWidth,
      visualTop: vv?.offsetTop ?? 0,
      visualH: vv?.height ?? window.innerHeight,
    });
  }, []);

  useEffect(() => {
    if (!open) return;
    updateRect();
    const timers = [setTimeout(updateRect, 250), setTimeout(updateRect, 600)];
    const onScroll = () => updateRect();
    window.addEventListener('resize', updateRect);
    window.addEventListener('scroll', onScroll, true);
    window.visualViewport?.addEventListener('resize', updateRect);
    window.visualViewport?.addEventListener('scroll', updateRect);
    return () => {
      timers.forEach(clearTimeout);
      window.removeEventListener('resize', updateRect);
      window.removeEventListener('scroll', onScroll, true);
      window.visualViewport?.removeEventListener('resize', updateRect);
      window.visualViewport?.removeEventListener('scroll', updateRect);
    };
  }, [open, query, updateRect]);

  useEffect(() => {
    const onDoc = (e: MouseEvent | TouchEvent) => {
      const t = e.target as Node;
      if (wrapRef.current?.contains(t)) return;
      if ((t as HTMLElement)?.closest?.(`[data-ac-list="${listId}"]`)) return;
      setOpen(false);
    };
    document.addEventListener('mousedown', onDoc);
    document.addEventListener('touchstart', onDoc);
    return () => {
      document.removeEventListener('mousedown', onDoc);
      document.removeEventListener('touchstart', onDoc);
    };
  }, [listId]);

  const submit = (opt: AcOption) => {
    if (disabled) return;
    // Synchronous guard (window-scoped so it survives remounts): rapid
    // double-Enter/tap must not burn two guesses while busy state flushes.
    const now = Date.now();
    const w = window as unknown as { __acLastSubmit?: number };
    if (now - (w.__acLastSubmit || 0) < 900) return;
    w.__acLastSubmit = now;
    onSelect(opt);
    setQuery('');
    setOpen(false);
    setHighlight(0);
  };

  // Placement in layout-viewport coordinates, clamped to the visible
  // (visualViewport) region: flips above the input when the iOS keyboard
  // leaves too little room below, so suggestions are never behind it.
  const placement = rect && view
    ? placeDropdown({
        inputTop: rect.top,
        inputBottom: rect.bottom,
        layoutHeight: view.layoutH,
        visualTop: view.visualTop,
        visualHeight: view.visualH,
        itemCount: filtered.length,
      })
    : null;
  const listWidth = rect && view ? Math.min(rect.width, view.layoutW - 16) : rect?.width;
  const listLeft = rect && view && listWidth
    ? Math.max(8, Math.min(rect.left, view.layoutW - listWidth - 8))
    : rect?.left;

  const showList = open && !disabled && filtered.length > 0 && rect && placement;

  return (
    <div className="ac-wrap" ref={wrapRef}>
      <div className="ac-row">
        <input
          ref={inputRef}
          className="ac-input"
          type="text"
          value={query}
          disabled={disabled}
          placeholder={placeholder}
          role="combobox"
          aria-expanded={Boolean(showList)}
          aria-controls={listId}
          aria-autocomplete="list"
          aria-activedescendant={showList ? `${listId}-${highlight}` : undefined}
          autoComplete="off"
          autoCorrect="off"
          autoCapitalize="off"
          spellCheck={false}
          enterKeyHint="go"
          onFocus={() => { setOpen(true); updateRect(); }}
          onChange={(e) => {
            setQuery(e.target.value);
            setOpen(true);
            setHighlight(0);
          }}
          onKeyDown={(e) => {
            if (e.key === 'ArrowDown') {
              e.preventDefault();
              setOpen(true);
              setHighlight((h) => Math.min(filtered.length - 1, h + 1));
            } else if (e.key === 'ArrowUp') {
              e.preventDefault();
              setHighlight((h) => Math.max(0, h - 1));
            } else if (e.key === 'Enter') {
              e.preventDefault();
              if (exact) submit(exact);
              else if (open && filtered[highlight]) submit(filtered[highlight]);
            } else if (e.key === 'Escape') {
              setOpen(false);
            }
          }}
        />
        <button
          className="btn btn-primary ac-guess-btn"
          type="button"
          disabled={!canSubmit}
          title={canSubmit ? undefined : trimmed ? `No exact ${noun} match — pick a suggestion` : `Type a ${noun} first`}
          onClick={() => { if (exact) submit(exact); }}
        >
          {buttonLabel}
        </button>
      </div>
      {noMatch && (
        <div className="ac-hint ac-hint-error" role="status">
          No match for “{trimmed}” — check the spelling or pick a {noun} from the list.
        </div>
      )}
      {!noMatch && trimmed && !exact && filtered.length > 0 && (
        <div className="ac-hint" role="status">
          Tap a suggestion to guess, or finish typing the exact {noun}.
        </div>
      )}
      {showList && createPortal(
        <div
          id={listId}
          data-ac-list={listId}
          className="ac-list ac-list-portal"
          role="listbox"
          style={{
            left: listLeft,
            width: listWidth,
            top: placement.top,
            maxHeight: placement.maxHeight,
            ...(placement.openUp ? { height: placement.maxHeight } : {}),
          }}
        >
          {filtered.map((opt, idx) => (
            <button
              key={opt.id}
              id={`${listId}-${idx}`}
              type="button"
              role="option"
              aria-selected={idx === highlight}
              className={`ac-item ${idx === highlight ? 'selected' : ''}`}
              onMouseEnter={() => setHighlight(idx)}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => submit(opt)}
            >
              <span>{opt.label}</span>
              {opt.meta && <span className="ac-item-meta">{opt.meta}</span>}
            </button>
          ))}
        </div>,
        document.body,
      )}
    </div>
  );
}
