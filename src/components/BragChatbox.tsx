import React, { useEffect, useState, useRef, forwardRef, useImperativeHandle } from 'react';
import { Send, ChevronDown, ChevronUp } from 'lucide-react';
import { TrophyIcon, BragChatIcon, CopyIcon, CheckBadgeIcon } from './Icons';
import { api } from '../lib/api';
import type { ChatMessage, DailyResultsSummary, PublicUser } from '../lib/types';
import { GAME_KEYS } from '../lib/types';
import { buildBragMessage } from '../lib/storage';

export interface BragChatboxHandle {
  triggerBrag: () => void;
}

interface Props {
  dayNumber: number;
  dateStr: string;
  summary: DailyResultsSummary;
  overallStreak: number;
  user: PublicUser | null;
}

export const BragChatbox = forwardRef<BragChatboxHandle, Props>(function BragChatbox(
  { dayNumber, dateStr, summary, overallStreak, user },
  ref,
) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [text, setText] = useState('');
  const [guestName, setGuestName] = useState(() => {
    try { return localStorage.getItem('assemble_guest_name') || ''; } catch { return ''; }
  });
  const [expanded, setExpanded] = useState(false);
  const [sending, setSending] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState('');
  const [hideBrags, setHideBrags] = useState(false);
  const [revealed, setRevealed] = useState<Set<string>>(new Set());
  const [bragPreview, setBragPreview] = useState<string | null>(null);
  const feedRef = useRef<HTMLDivElement>(null);
  const sectionRef = useRef<HTMLElement>(null);

  const completedCount = GAME_KEYS.filter((k) => Boolean(summary[k])).length;

  const loadMessages = async () => {
    try {
      const data = await api<{ messages: ChatMessage[] }>('/api/chat');
      setMessages(data.messages || []);
    } catch {}
  };

  useEffect(() => {
    loadMessages();
    const id = setInterval(loadMessages, 25000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    if (completedCount > 0) loadMessages();
  }, [completedCount]);

  useEffect(() => {
    if (feedRef.current) feedRef.current.scrollTop = feedRef.current.scrollHeight;
  }, [messages.length, expanded]);

  const postMessage = async (body: string, isBrag = false) => {
    const trimmed = body.trim();
    if (!trimmed || sending) return;
    setError('');
    setSending(true);
    try {
      const name = user ? user.username : guestName.trim() || 'Guest Avenger';
      if (!user && guestName.trim()) {
        try { localStorage.setItem('assemble_guest_name', guestName.trim()); } catch {}
      }
      const res = await api<{ message: ChatMessage }>('/api/chat', {
        method: 'POST',
        body: JSON.stringify({
          message: trimmed,
          displayName: name,
          isBrag,
          bragSummary: isBrag ? summary : null,
          puzzleDate: dateStr,
        }),
      });
      setMessages((prev) => [...prev.slice(-59), res.message]);
      setExpanded(true);
      if (!isBrag) setText('');
    } catch (e: any) {
      setError(e.message || 'Could not post message');
      setExpanded(true);
    } finally {
      setSending(false);
    }
  };

  // One tap must never post publicly: preview the exact text + alias first.
  const handleBrag = () => {
    const msg = buildBragMessage(dayNumber, dateStr, summary, overallStreak);
    setExpanded(true);
    setBragPreview(msg);
    sectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const confirmBrag = async () => {
    if (!bragPreview) return;
    const msg = bragPreview;
    setBragPreview(null);
    await postMessage(msg, true);
  };

  useImperativeHandle(ref, () => ({
    triggerBrag: handleBrag,
  }));

  const handleCopy = async () => {
    const msg = buildBragMessage(dayNumber, dateStr, summary, overallStreak);
    try {
      await navigator.clipboard.writeText(msg);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {}
  };

  const msgCountSuffix = messages.length > 0 ? ' • ' + messages.length + ' msgs' : '';

  return (
    <section ref={sectionRef} className="card chatbox" aria-label="Brag Score Chatbox">
      <div className="chatbox-header">
        <button
          type="button"
          className="chatbox-title"
          onClick={() => setExpanded((e) => !e)}
          style={{ background: 'none', border: 'none', color: 'inherit', padding: 0, cursor: 'pointer' }}
        >
          <span className="live-dot" />
          <BragChatIcon size={18} style={{ color: '#f5b731' }} />
          <span>Brag Box</span>
          <span style={{ fontSize: 12, color: 'var(--text-muted)', fontFamily: 'var(--font-body)', fontWeight: 600 }}>
            ({completedCount}/7 done{msgCountSuffix}) — scores hidden until you tap
          </span>
        </button>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <button className="btn btn-gold btn-sm" type="button" onClick={handleBrag} disabled={sending}>
            <TrophyIcon size={14} /> Brag Score
          </button>
          <button className="btn btn-ghost btn-sm" type="button" onClick={handleCopy} title="Copy score summary">
            {copied ? <CheckBadgeIcon size={14} style={{ color: '#4ade80' }} /> : <CopyIcon size={14} />}
            {copied ? 'Copied' : 'Copy'}
          </button>
          <button className="btn btn-ghost btn-sm" type="button" onClick={() => setExpanded((e) => !e)} aria-label={expanded ? 'Collapse chatbox' : 'Expand chatbox'} aria-expanded={expanded}>
            {expanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
          </button>
        </div>
      </div>

      {expanded && bragPreview && (
        <div className="brag-confirm" role="alertdialog" aria-label="Confirm brag post">
          <div className="brag-confirm-title">Post this brag publicly?</div>
          <div className="brag-confirm-alias">
            Posting as <strong>{user ? user.username : guestName.trim() || 'Guest Avenger'}</strong>{user ? '' : ' (guest alias)'}
          </div>
          <pre className="brag-confirm-text">{bragPreview}</pre>
          <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
            <button className="btn btn-gold btn-sm" type="button" disabled={sending} onClick={confirmBrag}>
              <TrophyIcon size={14} /> Post brag
            </button>
            <button className="btn btn-ghost btn-sm" type="button" disabled={sending} onClick={() => setBragPreview(null)}>
              Cancel
            </button>
          </div>
        </div>
      )}

      {expanded && (
        <>
          <div className="chat-feed" ref={feedRef}>
            {messages.length === 0 ? (
              <div style={{ color: 'var(--text-dim)', fontSize: 13, textAlign: 'center', padding: '12px 0' }}>
                {completedCount > 0
                  ? <>You&apos;ve finished <strong>{completedCount}/7</strong> today! Tap <strong>Brag Score</strong> to post your run to the board.</>
                  : <>No brags yet today. Finish a game and tap <strong>Brag Score</strong> to be first on the board!</>}
              </div>
            ) : (
              messages.filter((m) => !(hideBrags && m.isBrag)).map((m) => (
                <div key={m.id} className={`chat-msg ${m.isBrag ? 'brag' : ''}`}>
                  <div className="chat-msg-head">
                    <span className="chat-author" style={{ display: 'inline-flex', alignItems: 'center', gap: 5 }}>
                      {m.isBrag && <TrophyIcon size={13} style={{ color: '#f5b731', flexShrink: 0 }} />}
                      <span>{m.displayName}</span>
                      {m.isGuest && <span className="guest-badge">Guest</span>}
                    </span>
                    <span className="chat-time">
                      {new Date(m.createdAt).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}
                    </span>
                  </div>
                  {m.isBrag && !revealed.has(m.id) ? (
                    <button
                      type="button"
                      className="spoiler-btn"
                      aria-label={`Show brag score from ${m.displayName} (may contain spoilers)`}
                      onClick={() => setRevealed((prev) => new Set(prev).add(m.id))}
                    >
                      🏆 Brag score hidden — tap to reveal
                    </button>
                  ) : (
                    <div className="chat-text">{m.message}</div>
                  )}
                </div>
              ))
            )}
          </div>
          <div style={{ display: 'flex', gap: 8, alignItems: 'center', padding: '8px 14px 0', flexWrap: 'wrap' }}>
            <label style={{ fontSize: 12, color: 'var(--text-muted)', display: 'inline-flex', gap: 6, alignItems: 'center', cursor: 'pointer' }}>
              <input type="checkbox" checked={hideBrags} onChange={(e) => setHideBrags(e.target.checked)} />
              Hide brag scores (spoiler-free chat)
            </label>
            <span style={{ fontSize: 11, color: 'var(--text-dim)' }}>Guests post under any alias — no spoilers, please.</span>
          </div>
          <form
            className="chat-compose"
            onSubmit={(e) => {
              e.preventDefault();
              postMessage(text, false);
            }}
          >
            {!user && (
              <input
                className="chat-input"
                style={{ flex: '0 0 130px', minWidth: 100 }}
                placeholder="Guest alias"
                aria-label="Guest alias"
                value={guestName}
                onChange={(e) => setGuestName(e.target.value)}
                maxLength={24}
              />
            )}
            <input
              className="chat-input"
              placeholder="Talk smack or drop a hint-free reaction..."
              aria-label="Chat message"
              value={text}
              onChange={(e) => setText(e.target.value)}
              maxLength={400}
            />
            <button className="btn btn-primary btn-sm" type="submit" disabled={sending || !text.trim()} title={!text.trim() ? 'Type a message first' : undefined}>
              <Send size={14} /> Post
            </button>
          </form>
          {error && <div role="alert" style={{ color: '#ff6b70', fontSize: 12, padding: '0 14px 8px' }}>{error}</div>}
        </>
      )}
    </section>
  );
});
