import React, { useEffect, useState, useRef } from 'react';
import { Trophy, Send, Copy, Check, ChevronDown, ChevronUp, MessageSquare } from 'lucide-react';
import { api } from '../lib/api';
import type { ChatMessage, DailyResultsSummary, PublicUser } from '../lib/types';
import { buildBragMessage } from '../lib/storage';

interface Props {
  dayNumber: number;
  dateStr: string;
  summary: DailyResultsSummary;
  overallStreak: number;
  user: PublicUser | null;
}

export function BragChatbox({ dayNumber, dateStr, summary, overallStreak, user }: Props) {
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [text, setText] = useState('');
  const [guestName, setGuestName] = useState(() => {
    try { return localStorage.getItem('assemble_guest_name') || ''; } catch { return ''; }
  });
  const [expanded, setExpanded] = useState(true);
  const [sending, setSending] = useState(false);
  const [copied, setCopied] = useState(false);
  const [error, setError] = useState('');
  const feedRef = useRef<HTMLDivElement>(null);

  const loadMessages = async () => {
    try {
      const data = await api<{ messages: ChatMessage[] }>('/api/chat');
      setMessages(data.messages || []);
    } catch {}
  };

  useEffect(() => {
    loadMessages();
    const id = setInterval(loadMessages, 20000);
    return () => clearInterval(id);
  }, []);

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
      if (!isBrag) setText('');
    } catch (e: any) {
      setError(e.message || 'Could not post message');
    } finally {
      setSending(false);
    }
  };

  const handleBrag = () => {
    const msg = buildBragMessage(dayNumber, dateStr, summary, overallStreak);
    postMessage(msg, true);
  };

  const handleCopy = async () => {
    const msg = buildBragMessage(dayNumber, dateStr, summary, overallStreak);
    try {
      await navigator.clipboard.writeText(msg);
      setCopied(true);
      setTimeout(() => setCopied(false), 1800);
    } catch {}
  };

  const completedCount = Object.keys(summary).length;

  return (
    <section className="card chatbox" aria-label="Brag Score Chatbox">
      <div className="chatbox-header">
        <div className="chatbox-title">
          <span className="live-dot" />
          <MessageSquare size={17} color="#f5b731" />
          <span>Brag Box</span>
          <span style={{ fontSize: 12, color: 'var(--text-muted)', fontFamily: 'var(--font-body)', fontWeight: 600 }}>
            ({completedCount}/7 done today)
          </span>
        </div>
        <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
          <button className="btn btn-gold btn-sm" type="button" onClick={handleBrag} disabled={sending}>
            <Trophy size={14} /> Brag Score
          </button>
          <button className="btn btn-ghost btn-sm" type="button" onClick={handleCopy} title="Copy score summary">
            {copied ? <Check size={14} color="#4ade80" /> : <Copy size={14} />}
            {copied ? 'Copied' : 'Copy'}
          </button>
          <button className="btn btn-ghost btn-sm" type="button" onClick={() => setExpanded((e) => !e)} aria-label="Toggle chatbox">
            {expanded ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
          </button>
        </div>
      </div>

      {expanded && (
        <>
          <div className="chat-feed" ref={feedRef}>
            {messages.length === 0 ? (
              <div style={{ color: 'var(--text-dim)', fontSize: 13, textAlign: 'center', padding: '14px 0' }}>
                No brags yet today. Finish a game and tap <strong>Brag Score</strong> to be first on the board!
              </div>
            ) : (
              messages.map((m) => (
                <div key={m.id} className={`chat-msg ${m.isBrag ? 'brag' : ''}`}>
                  <div className="chat-msg-head">
                    <span className="chat-author">
                      {m.isBrag ? '🏆 ' : ''}{m.displayName}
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
                placeholder="Your alias"
                value={guestName}
                onChange={(e) => setGuestName(e.target.value)}
                maxLength={24}
              />
            )}
            <input
              className="chat-input"
              placeholder="Talk smack or drop a hint-free reaction..."
              value={text}
              onChange={(e) => setText(e.target.value)}
              maxLength={400}
            />
            <button className="btn btn-primary btn-sm" type="submit" disabled={sending || !text.trim()}>
              <Send size={14} /> Post
            </button>
          </form>
          {error && <div style={{ color: '#ff6b70', fontSize: 12, padding: '0 14px 8px' }}>{error}</div>}
        </>
      )}
    </section>
  );
}
