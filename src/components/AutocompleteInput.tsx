import React, { useMemo, useState, useRef, useEffect } from 'react';

export interface AcOption {
  id: string;
  label: string;
  meta?: string;
}

interface Props {
  options: AcOption[];
  placeholder: string;
  disabled?: boolean;
  onSelect: (opt: AcOption) => void;
  buttonLabel?: string;
}

export function AutocompleteInput({ options, placeholder, disabled, onSelect, buttonLabel = 'Guess' }: Props) {
  const [query, setQuery] = useState('');
  const [open, setOpen] = useState(false);
  const [chosen, setChosen] = useState<AcOption | null>(null);
  const [highlight, setHighlight] = useState(0);
  const [openUp, setOpenUp] = useState(false);
  const [maxHeight, setMaxHeight] = useState(260);
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDoc = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, []);

  useEffect(() => {
    if (!open || !wrapRef.current) return;
    const updatePosition = () => {
      if (!wrapRef.current) return;
      const rect = wrapRef.current.getBoundingClientRect();
      const spaceBelow = window.innerHeight - rect.bottom - 16;
      const spaceAbove = rect.top - 16;
      if (spaceBelow < 210 && spaceAbove > spaceBelow) {
        setOpenUp(true);
        setMaxHeight(Math.max(140, Math.min(280, spaceAbove)));
      } else {
        setOpenUp(false);
        setMaxHeight(Math.max(140, Math.min(280, spaceBelow)));
      }
    };
    updatePosition();
    window.addEventListener('resize', updatePosition);
    window.addEventListener('scroll', updatePosition, true);
    return () => {
      window.removeEventListener('resize', updatePosition);
      window.removeEventListener('scroll', updatePosition, true);
    };
  }, [open, query]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options.slice(0, 12);
    const starts: AcOption[] = [];
    const contains: AcOption[] = [];
    for (const o of options) {
      const hay = o.label.toLowerCase();
      if (hay.startsWith(q) || hay.split(/[\s:-]+/).some((w) => w.startsWith(q))) {
        starts.push(o);
      } else if (hay.includes(q) || (o.meta && o.meta.toLowerCase().includes(q))) {
        contains.push(o);
      }
    }
    return [...starts, ...contains].slice(0, 16);
  }, [options, query]);

  const choose = (opt: AcOption) => {
    setChosen(opt);
    setQuery(opt.label);
    setOpen(false);
  };

  const submit = (explicit?: AcOption) => {
    const trimmed = query.trim();
    if (!explicit && !chosen && !trimmed) return;
    const exactMatch = !explicit && !chosen
      ? filtered.find((o) => o.label.toLowerCase() === trimmed.toLowerCase()) || null
      : null;
    const target = explicit || chosen || exactMatch || (trimmed ? filtered[highlight] || filtered[0] : null);
    if (!target || disabled) return;
    onSelect(target);
    setQuery('');
    setChosen(null);
    setOpen(false);
    setHighlight(0);
  };

  const canSubmit = !disabled && (Boolean(chosen) || Boolean(query.trim()));

  return (
    <div className="ac-wrap" ref={wrapRef}>
      <div className="ac-row">
        <input
          className="ac-input"
          type="text"
          value={query}
          disabled={disabled}
          placeholder={placeholder}
          role="combobox"
          aria-expanded={open && filtered.length > 0}
          aria-autocomplete="list"
          onFocus={() => setOpen(true)}
          onChange={(e) => {
            setQuery(e.target.value);
            setChosen(null);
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
              if (!query.trim() && !chosen) return;
              if (chosen) submit(chosen);
              else if (open && filtered[highlight]) choose(filtered[highlight]);
              else submit();
            } else if (e.key === 'Escape') {
              setOpen(false);
            }
          }}
        />
        <button className="btn btn-primary" type="button" disabled={!canSubmit} onClick={() => submit()}>
          {buttonLabel}
        </button>
      </div>
      {chosen && (
        <div style={{ fontSize: 11, color: 'var(--gold)', marginTop: 4, paddingLeft: 4 }}>
          Selected: <strong>{chosen.label}</strong> — click <strong>{buttonLabel}</strong> or press Enter to submit.
        </div>
      )}
      {open && !disabled && filtered.length > 0 && (
        <div
          className={`ac-list ${openUp ? 'ac-list-up' : ''}`}
          style={{ maxHeight }}
          role="listbox"
        >
          {filtered.map((opt, idx) => (
            <button
              key={opt.id}
              type="button"
              role="option"
              aria-selected={idx === highlight}
              className={`ac-item ${idx === highlight ? 'selected' : ''}`}
              onMouseEnter={() => setHighlight(idx)}
              onClick={() => choose(opt)}
            >
              <span>{opt.label}</span>
              {opt.meta && <span className="ac-item-meta">{opt.meta}</span>}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
