import { useEffect, useState } from 'react';
import { api } from '../lib/api';

interface Presence { waiting: number; remainingMs: number }
const IDLE_POLL = 10_000, ACTIVE_POLL = 2_500, REQUEST_TIMEOUT = 5_000, MAX_LOBBY_TTL = 20_000;

// A snapshot is only an invitation, never a reserved seat. Poll faster only
// while an open lobby is visible, and stop advertising it by its own deadline.
export function useGauntletPresence(enabled: boolean): number {
  const [waiting, setWaiting] = useState(0);
  useEffect(() => {
    setWaiting(0);
    if (!enabled) return;
    let disposed = false;
    let generation = 0;
    let controller: AbortController | undefined;
    let nextTimer: ReturnType<typeof setTimeout> | undefined;
    let expiryTimer: ReturnType<typeof setTimeout> | undefined;
    let requestTimer: ReturnType<typeof setTimeout> | undefined;
    const clear = () => {
      generation++;
      controller?.abort();
      clearTimeout(nextTimer);
      clearTimeout(expiryTimer);
      clearTimeout(requestTimer);
      setWaiting(0);
    };
    const refresh = async () => {
      clearTimeout(nextTimer);
      if (disposed || document.hidden) return;
      const current = ++generation;
      controller?.abort();
      controller = new AbortController();
      const request = controller;
      const started = performance.now();
      requestTimer = setTimeout(() => request.abort(), REQUEST_TIMEOUT);
      let delay = IDLE_POLL;
      try {
        const res = await api<Presence>('/api/gauntlet/presence', { signal: request.signal });
        if (disposed || current !== generation || document.hidden) return;
        // Subtract the entire round-trip time conservatively; no clock sync or
        // client wall-clock assumptions. Malformed/old server responses fail closed.
        const validCount = Number.isInteger(res.waiting) && res.waiting > 0 && res.waiting < 5;
        const ttl = validCount && Number.isFinite(res.remainingMs)
          ? Math.max(0, Math.min(MAX_LOBBY_TTL, res.remainingMs) - (performance.now() - started))
          : 0;
        clearTimeout(expiryTimer);
        setWaiting(ttl > 0 ? res.waiting : 0);
        if (ttl > 0) {
          delay = Math.min(ACTIVE_POLL, Math.ceil(ttl));
          expiryTimer = setTimeout(() => { if (!disposed && !document.hidden) setWaiting(0); }, ttl);
        }
      } catch {
        if (disposed || current !== generation) return;
        clearTimeout(expiryTimer);
        setWaiting(0);
      } finally {
        if (!disposed && current === generation) {
          clearTimeout(requestTimer);
          if (!document.hidden) nextTimer = setTimeout(refresh, delay);
        }
      }
    };
    const resume = () => { clear(); if (!document.hidden) void refresh(); };
    document.addEventListener('visibilitychange', resume);
    window.addEventListener('focus', resume);
    window.addEventListener('pageshow', resume);
    void refresh();
    return () => {
      disposed = true;
      clear();
      document.removeEventListener('visibilitychange', resume);
      window.removeEventListener('focus', resume);
      window.removeEventListener('pageshow', resume);
    };
  }, [enabled]);
  return enabled ? waiting : 0;
}
