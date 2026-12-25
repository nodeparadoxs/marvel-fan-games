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
  const wrapRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const onDoc = (e: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onDoc);
    return () => document.removeEventListener('mousedown', onDoc);
  }, []);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return options.slice(0, 12);
    // Prioritize prefix/word-start matches, then any substring match ("capta" -> Captain America, Captain Marvel)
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

  const submit = (opt?: AcOption) => {
    const target = opt || chosen || (query.trim() ? filtered[0] : null);
    if (!target || disabled) return;
    onSelect(target);
    setQuery('');
    setChosen(null);
    setOpen(false);
    setHighlight(0);
  };

  return (
    <div className="ac-wrap" ref={wrapRef}>
      <div className="ac-row">
        <input
          className="ac-input"
          type="text"
          value={query}
          disabled={disabled}
          placeholder={placeholder}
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
              setHighlight((h) => Math.min(filtered.length - 1, h + 1));
            } else if (e.key === 'ArrowUp') {
              e.preventDefault();
              setHighlight((h) => Math.max(0, h - 1));
            } else if (e.key === 'Enter') {
              e.preventDefault();
              if (open && filtered[highlight]) submit(filtered[highlight]);
              else submit();
            } else if (e.key === 'Escape') {
              setOpen(false);
            }
          }}
        />
        <button className="btn btn-primary" type="button" disabled={disabled || (!chosen && !query.trim())} onClick={() => submit()}>
          {buttonLabel}
        </button>
      </div>
      {open && !disabled && filtered.length > 0 && (
        <div className="ac-list" role="listbox">
          {filtered.map((opt, idx) => (
            <button
              key={opt.id}
              type="button"
              className={`ac-item ${idx === highlight ? 'selected' : ''}`}
              onMouseEnter={() => setHighlight(idx)}
              onClick={() => submit(opt)}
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
