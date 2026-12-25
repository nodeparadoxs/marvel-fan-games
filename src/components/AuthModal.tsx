import React, { useState } from 'react';
import { X, Zap } from 'lucide-react';
import { api } from '../lib/api';
import { loadStreaks } from '../lib/storage';
import type { PublicUser } from '../lib/types';

interface Props {
  onClose: () => void;
  onSuccess: (user: PublicUser) => void;
}

export function AuthModal({ onClose, onSuccess }: Props) {
  const [mode, setMode] = useState<'signup' | 'login'>('signup');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setBusy(true);
    try {
      const endpoint = mode === 'signup' ? '/api/auth/signup' : '/api/auth/login';
      const res = await api<{ user: PublicUser }>(endpoint, {
        method: 'POST',
        body: JSON.stringify({ username: username.trim(), password }),
      });
      const local = loadStreaks();
      if (Object.keys(local).length > 0) {
        await api('/api/streaks/sync', { method: 'POST', body: JSON.stringify({ streaks: local }) }).catch(() => {});
      }
      onSuccess(res.user);
      onClose();
    } catch (err: any) {
      setError(err.message || 'Authentication failed');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="modal-backdrop" onClick={onClose}>
      <div className="modal" role="dialog" aria-modal="true" aria-label={mode === 'signup' ? 'Sign Up' : 'Sign In'} onClick={(e) => e.stopPropagation()}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 14 }}>
          <div>
            <h2 style={{ margin: 0, fontFamily: 'var(--font-display)', fontSize: 26, textTransform: 'uppercase' }}>
              {mode === 'signup' ? 'Quick Sign Up' : 'Welcome Back'}
            </h2>
            <p style={{ margin: '2px 0 0', fontSize: 12, color: 'var(--text-muted)' }}>
              {mode === 'signup' ? 'No email needed — save your streaks in 5 seconds.' : 'Log in to sync your streaks & brags.'}
            </p>
          </div>
          <button className="btn btn-ghost btn-sm" type="button" onClick={onClose} aria-label="Close"><X size={16} /></button>
        </div>

        <form onSubmit={submit}>
          <div className="field">
            <label htmlFor="auth-username">Username</label>
            <input id="auth-username" autoFocus value={username} onChange={(e) => setUsername(e.target.value)} placeholder="e.g. IronFan88" required minLength={3} maxLength={24} />
          </div>
          <div className="field">
            <label htmlFor="auth-password">Password</label>
            <input id="auth-password" type="password" value={password} onChange={(e) => setPassword(e.target.value)} placeholder="At least 8 characters" required minLength={8} />
          </div>
          {error && <div role="alert" style={{ color: '#ff6b70', fontSize: 12, marginBottom: 10 }}>{error}</div>}
          <button className="btn btn-primary" style={{ width: '100%' }} type="submit" disabled={busy}>
            <Zap size={15} /> {busy ? 'Saving...' : mode === 'signup' ? 'Create Account & Sync Streaks' : 'Sign In'}
          </button>
        </form>

        <div style={{ marginTop: 14, textAlign: 'center', fontSize: 12, color: 'var(--text-muted)' }}>
          {mode === 'signup' ? (
            <>Already have an account? <button type="button" style={{ background: 'none', border: 'none', color: 'var(--gold)', cursor: 'pointer', fontWeight: 700 }} onClick={() => { setMode('login'); setError(''); }}>Log in</button></>
          ) : (
            <>New here? <button type="button" style={{ background: 'none', border: 'none', color: 'var(--gold)', cursor: 'pointer', fontWeight: 700 }} onClick={() => { setMode('signup'); setError(''); }}>Sign up free</button></>
          )}
        </div>
      </div>
    </div>
  );
}
