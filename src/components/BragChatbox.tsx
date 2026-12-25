import React, { useEffect, useState, useRef, forwardRef, useImperativeHandle } from 'react';
import { Send, ChevronDown, ChevronUp } from 'lucide-react';
import { TrophyIcon, BragChatIcon, CopyIcon, CheckBadgeIcon } from './Icons';
import { api } from '../lib/api';
import type { ChatMessage, DailyResultsSummary, PublicUser } from '../lib/types';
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
  const [expanded, setExpanded] = useState(() => (typeof window !== 'undefined' ? window.innerWidth >= 768 : false));
  const [sending, setSending] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState('');
  const feedRef = useRef<HTMLDivElement>(null);
  const sectionRef = useRef<HTMLElement>(null);

  const completedCount = Object.keys(summary).length;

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

  const handleBrag = () => {
    const msg = buildBragMessage(dayNumber, dateStr, summary, overallStreak);
    setExpanded(true);
    sectionRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    postMessage(msg, true);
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
            ({completedCount}/7 done{msgCountSuffix})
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
              messages.map((m) => (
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
                  <div className="chat-text">{m.message}</div>
                </div>
              ))
            )}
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
            <button className="btn btn-primary btn-sm" type="submit" disabled={sending || !text.trim()}>
              <Send size={14} /> Post
            </button>
          </form>
          {error && <div role="alert" style={{ color: '#ff6b70', fontSize: 12, padding: '0 14px 8px' }}>{error}</div>}
        </>
      )}
    </section>
  );
});
