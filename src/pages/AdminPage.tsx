import React, { useEffect, useState } from 'react';
import { Shield, Trash2, Save, Plus, ArrowLeft, Calendar, Film, Users, MessageSquare, Brain, Grid3X3, Clock, MessageSquareQuote } from 'lucide-react';
import { api } from '../lib/api';

type Tab = 'overview' | 'daily' | 'movies' | 'chars' | 'trivia' | 'quotes' | 'connections' | 'timelines' | 'chat' | 'users';

export function AdminPage({ onBack }: { onBack: () => void }) {
  const [status, setStatus] = useState<{ needsSetup: boolean; isAdmin: boolean; user: { username: string } | null } | null>(null);
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [setupToken, setSetupToken] = useState('');
  const [authErr, setAuthErr] = useState('');
  const [tab, setTab] = useState<Tab>('overview');
  const [overview, setOverview] = useState<any>(null);
  const [msg, setMsg] = useState('');

  // Lists
  const [movies, setMovies] = useState<any[]>([]);
  const [chars, setChars] = useState<any[]>([]);
  const [trivia, setTrivia] = useState<any[]>([]);
  const [quotes, setQuotes] = useState<any[]>([]);
  const [conns, setConns] = useState<any[]>([]);
  const [timelines, setTimelines] = useState<any[]>([]);
  const [chats, setChats] = useState<any[]>([]);
  const [users, setUsers] = useState<any[]>([]);

  // Daily override
  const [editDate, setEditDate] = useState(new Date().toISOString().slice(0, 10));
  const [dayData, setDayData] = useState<any>(null);
  const [ovFrame, setOvFrame] = useState('');
  const [ovBlur, setOvBlur] = useState('');
  const [ovConn, setOvConn] = useState('');
  const [ovTime, setOvTime] = useState('');

  // Add forms
  const [newMov, setNewMov] = useState({ title: '', year: 2025, mediaType: 'movie', phase: 'Phase 5', frame1Url: '', frame1Hint: '', frame2Url: '', frame2Hint: '', frame1ContainsTitleCharacter: false, frame2ContainsTitleCharacter: false, frame1Brightness: '', frame2Brightness: '', curationNote: '' });
  const [newChar, setNewChar] = useState({ name: '', actor: '', team: 'Avengers', imageUrl: '', hint: '', aliases: '', inBlurPool: true });
  const [newTrv, setNewTrv] = useState({ tier: 'medium', question: '', o0: '', o1: '', o2: '', o3: '', correctIndex: 0, explanation: '', franchise: 'MCU' });
  const [newQte, setNewQte] = useState({ prefix: '', missingPhrase: '', suffix: '', d1: '', d2: '', d3: '', characterName: '', sourceTitle: '', year: 2019 });

  const flash = (s: string) => { setMsg(s); setTimeout(() => setMsg(''), 3000); };

  const checkStatus = async () => {
    try {
      const s = await api<any>('/api/admin/status');
      setStatus(s);
    } catch (e: any) {
      setAuthErr(e.message);
    }
  };

  useEffect(() => { checkStatus(); }, []);

  const loadAll = async () => {
    try {
      const [ov, m, c, t, q, cn, tl, ch, us] = await Promise.all([
        api('/api/admin/overview'),
        api('/api/admin/movies'),
        api('/api/admin/characters'),
        api('/api/admin/trivia'),
        api('/api/admin/quotes'),
        api('/api/admin/connections'),
        api('/api/admin/timelines'),
        api('/api/admin/chat'),
        api('/api/admin/users'),
      ]);
      setOverview(ov);
      setMovies(m.items || []);
      setChars(c.items || []);
      setTrivia(t.items || []);
      setQuotes(q.items || []);
      setConns(cn.items || []);
      setTimelines(tl.items || []);
      setChats(ch.items || []);
      setUsers(us.items || []);
    } catch (e: any) {
      flash('Error: ' + e.message);
    }
  };

  useEffect(() => {
    if (status?.isAdmin) loadAll();
  }, [status?.isAdmin]);

  const loadDaily = async (d: string) => {
    try {
      const data = await api<any>(`/api/admin/daily?date=${d}`);
      setDayData(data);
      setOvFrame(data.frame?.movieId || '');
      setOvBlur(data.blur?.charId || '');
      setOvConn(data.connections?.id || '');
      setOvTime(data.timeline?.id || '');
    } catch (e: any) {
      flash(e.message);
    }
  };

  useEffect(() => {
    if (status?.isAdmin && tab === 'daily') loadDaily(editDate);
  }, [status?.isAdmin, tab, editDate]);

  const confirmDelete = async (label: string, endpoint: string) => {
    if (!window.confirm(`Delete "${label}"? This cannot be undone.`)) return;
    setMsg('');
    try {
      await api(endpoint, { method: 'DELETE' });
      setMsg(`Deleted "${label}".`);
      loadAll();
    } catch (err: any) {
      setMsg(`Error: ${err.message || 'Delete failed'}`);
    }
  };

  const submitAuth = async (e: React.FormEvent) => {
    e.preventDefault();
    setAuthErr('');
    try {
      const path = status?.needsSetup ? '/api/admin/setup' : '/api/admin/login';
      await api<any>(path, { method: 'POST', body: JSON.stringify({ username: username.trim(), password, ...(status?.needsSetup ? { setupToken } : {}) }) });
      setUsername(''); setPassword(''); setSetupToken('');
      await checkStatus();
    } catch (err: any) {
      setAuthErr(err.message);
    }
  };

  if (!status) {
    return <div className="container" style={{ paddingTop: 40, textAlign: 'center', color: 'var(--text-muted)' }}>Loading admin console...</div>;
  }

  if (!status.isAdmin) {
    return (
      <div className="container" style={{ maxWidth: 460, paddingTop: 36 }}>
        <button className="btn btn-ghost btn-sm" style={{ marginBottom: 14 }} onClick={onBack}><ArrowLeft size={14} /> Back to Games</button>
        <div className="card" style={{ padding: 24 }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 12 }}>
            <Shield size={24} color="#e62429" />
            <div>
              <h1 style={{ margin: 0, fontFamily: 'var(--font-display)', fontSize: 28, textTransform: 'uppercase' }}>
                {status.needsSetup ? 'First-Time Admin Setup' : 'Admin Sign In'}
              </h1>
              <p style={{ margin: 0, fontSize: 12, color: 'var(--text-muted)' }}>
                {status.needsSetup
                  ? 'No admin account exists yet. The site owner must configure a private setup key before creating the administrator.'
                  : 'Enter your admin credentials to manage daily puzzles, content, and chat moderation.'}
              </p>
            </div>
          </div>
          <form onSubmit={submitAuth}>
            <div className="field">
              <label>Admin Username</label>
              <input value={username} onChange={(e) => setUsername(e.target.value)} required minLength={3} placeholder="e.g. director_fury" />
            </div>
            <div className="field">
              <label>Admin Password</label>
              <input type="password" value={password} onChange={(e) => setPassword(e.target.value)} required minLength={status.needsSetup ? 8 : 8} placeholder={status.needsSetup ? 'Minimum 8 characters' : 'Your admin password'} />
            </div>
            {status.needsSetup && <div className="field">
              <label htmlFor="admin-setup-token">Private setup key</label>
              <input id="admin-setup-token" type="password" autoComplete="off" value={setupToken} onChange={(e) => setSetupToken(e.target.value)} required minLength={32} />
            </div>}
            {authErr && <div style={{ color: '#ff6b70', fontSize: 12, marginBottom: 10 }}>{authErr}</div>}
            <button className="btn btn-primary" style={{ width: '100%' }} type="submit">
              {status.needsSetup ? 'Claim Admin Dashboard' : 'Unlock Admin Dashboard'}
            </button>
          </form>
        </div>
      </div>
    );
  }

  return (
    <div className="container" style={{ paddingTop: 18 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 12, flexWrap: 'wrap', gap: 10 }}>
        <div>
          <h1 style={{ margin: 0, fontFamily: 'var(--font-display)', fontSize: 32, textTransform: 'uppercase', display: 'flex', alignItems: 'center', gap: 8 }}>
            <Shield size={24} color="#e62429" /> Admin Command Center
          </h1>
          <div style={{ fontSize: 12, color: 'var(--text-muted)' }}>Signed in as <strong>{status.user?.username}</strong></div>
        </div>
        <div style={{ display: 'flex', gap: 8 }}>
          {msg && <span className="tier-badge tier-easy">{msg}</span>}
          <button className="btn btn-ghost btn-sm" onClick={onBack}><ArrowLeft size={14} /> Back to Arcade</button>
        </div>
      </div>

      <div className="admin-tabs">
        {([
          ['overview', 'Overview', Shield],
          ['daily', 'Daily Editor', Calendar],
          ['movies', `Movies (${movies.length})`, Film],
          ['chars', `Heroes (${chars.length})`, Users],
          ['trivia', `Trivia (${trivia.length})`, Brain],
          ['quotes', `Quotes (${quotes.length})`, MessageSquareQuote],
          ['connections', `4×4 (${conns.length})`, Grid3X3],
          ['timelines', `Timelines (${timelines.length})`, Clock],
          ['chat', `Chat (${chats.length})`, MessageSquare],
          ['users', `Users (${users.length})`, Users],
        ] as const).map(([id, label, Icon]) => (
          <button key={id} type="button" className={`btn btn-sm ${tab === id ? 'btn-primary' : 'btn-ghost'}`} onClick={() => setTab(id)}>
            <Icon size={13} /> {label}
          </button>
        ))}
      </div>

      {tab === 'overview' && overview && (
        <div className="card" style={{ padding: 18 }}>
          <div className="admin-grid">
            <div className="stat-box"><div className="stat-val">{overview.scheduleDays}</div><div className="stat-lbl">Pre-generated Days</div></div>
            <div className="stat-box"><div className="stat-val">{overview.movies}</div><div className="stat-lbl">Movies & Shows</div></div>
            <div className="stat-box"><div className="stat-val">{overview.characters}</div><div className="stat-lbl">Characters</div></div>
            <div className="stat-box"><div className="stat-val">{overview.trivia}</div><div className="stat-lbl">Trivia Qs</div></div>
            <div className="stat-box"><div className="stat-val">{overview.quotes}</div><div className="stat-lbl">Quotes</div></div>
            <div className="stat-box"><div className="stat-val">{overview.connections}</div><div className="stat-lbl">4×4 Boards</div></div>
            <div className="stat-box"><div className="stat-val">{overview.timelines}</div><div className="stat-lbl">Timelines</div></div>
            <div className="stat-box"><div className="stat-val">{overview.users}</div><div className="stat-lbl">Registered Users</div></div>
            <div className="stat-box"><div className="stat-val">{overview.dailyPlays}</div><div className="stat-lbl">Saved Plays</div></div>
            <div className="stat-box"><div className="stat-val">{overview.chatMessages}</div><div className="stat-lbl">Chat Messages</div></div>
            <div className="stat-box"><div className="stat-val">{overview.overrides}</div><div className="stat-lbl">Custom Overrides</div></div>
          </div>
          <p style={{ marginTop: 14, fontSize: 13, color: 'var(--text-muted)' }}>
            Active daily rotation spans <strong>{overview.scheduleStart}</strong> through <strong>{overview.scheduleEnd}</strong> ({overview.scheduleDays} days).
          </p>
        </div>
      )}

      {tab === 'daily' && (
        <div className="card" style={{ padding: 18 }}>
          <div style={{ display: 'flex', gap: 10, alignItems: 'flex-end', flexWrap: 'wrap', marginBottom: 14 }}>
            <div className="field" style={{ marginBottom: 0 }}>
              <label>Pick Puzzle Date</label>
              <input type="date" value={editDate} onChange={(e) => setEditDate(e.target.value)} min="2026-12-24" max="2028-12-31" />
            </div>
            {dayData && <span className={`tier-badge ${dayData.isOverride ? 'tier-medium' : 'tier-easy'}`}>Day #{dayData.dayNumber} {dayData.isOverride ? '• Custom Override' : '• Generated'}</span>}
          </div>
          {dayData && (
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(220px, 1fr))', gap: 12 }}>
              <div className="field"><label>Frame Guess Movie/Show</label><select value={ovFrame} onChange={(e) => setOvFrame(e.target.value)}>{movies.map((m) => <option key={m.id} value={m.id}>{m.title} ({m.year})</option>)}</select></div>
              <div className="field"><label>Blurry Hero Character</label><select value={ovBlur} onChange={(e) => setOvBlur(e.target.value)}>{chars.filter((c) => c.in_blur_pool !== 0 && c.image_url).map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</select></div>
              <div className="field"><label>Box Office Duel</label><div style={{ fontSize: 12, color: 'var(--text-muted)', paddingTop: 8 }}>Seeded by date from the curated gross table — no override needed.</div></div>
              <div className="field"><label>Assemble 4×4 Puzzle</label><select value={ovConn} onChange={(e) => setOvConn(e.target.value)}>{conns.map((c) => <option key={c.id} value={c.id}>{c.title}</option>)}</select></div>
              <div className="field"><label>Sacred Timeline Puzzle</label><select value={ovTime} onChange={(e) => setOvTime(e.target.value)}>{timelines.map((t) => <option key={t.id} value={t.id}>{t.title}</option>)}</select></div>
            </div>
          )}
          <button className="btn btn-primary" style={{ marginTop: 8 }} onClick={async () => {
            await api(`/api/admin/daily/${editDate}`, {
              method: 'PUT',
              body: JSON.stringify({ frameMovieId: ovFrame, blurCharId: ovBlur, connectionId: ovConn, timelineId: ovTime }),
            });
            flash('Saved override for ' + editDate);
            loadDaily(editDate);
            loadAll();
          }}><Save size={14} /> Save Daily Override</button>
        </div>
      )}

      {tab === 'movies' && (
        <div className="card" style={{ padding: 18 }}>
          <h3 style={{ marginTop: 0 }}>Add Movie / Show + Frame Pair</h3>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 8 }}>
            <div className="field"><label>Title</label><input value={newMov.title} onChange={(e) => setNewMov({ ...newMov, title: e.target.value })} placeholder="Movie or show title" /></div>
            <div className="field"><label>Year</label><input type="number" value={newMov.year} onChange={(e) => setNewMov({ ...newMov, year: Number(e.target.value) })} /></div>
            <div className="field"><label>Type</label><select value={newMov.mediaType} onChange={(e) => setNewMov({ ...newMov, mediaType: e.target.value })}><option value="movie">Movie</option><option value="show">Show</option></select></div>
            <div className="field"><label>Frame 1 URL</label><input value={newMov.frame1Url} onChange={(e) => setNewMov({ ...newMov, frame1Url: e.target.value })} placeholder="https://..." /></div>
            <div className="field"><label>Frame 2 URL (5-wrong bonus)</label><input value={newMov.frame2Url} onChange={(e) => setNewMov({ ...newMov, frame2Url: e.target.value })} placeholder="https://..." /></div>
            <div className="field"><label>Frame 1 Hint</label><input value={newMov.frame1Hint} onChange={(e) => setNewMov({ ...newMov, frame1Hint: e.target.value })} /></div>
            <div className="field"><label>Frame 2 Hint</label><input value={newMov.frame2Hint} onChange={(e) => setNewMov({ ...newMov, frame2Hint: e.target.value })} /></div>
            <div className="field"><label>Frame 1 brightness (0–255)</label><input type="number" value={newMov.frame1Brightness} onChange={(e) => setNewMov({ ...newMov, frame1Brightness: e.target.value })} placeholder="&lt;38 gets lifted" /></div>
            <div className="field"><label>Frame 2 brightness (0–255)</label><input type="number" value={newMov.frame2Brightness} onChange={(e) => setNewMov({ ...newMov, frame2Brightness: e.target.value })} /></div>
            <label style={{ fontSize: 12, display: 'flex', gap: 6, alignItems: 'center' }}><input type="checkbox" checked={newMov.frame1ContainsTitleCharacter} onChange={(e) => setNewMov({ ...newMov, frame1ContainsTitleCharacter: e.target.checked })} /> Frame 1 shows title character ⚠️</label>
            <label style={{ fontSize: 12, display: 'flex', gap: 6, alignItems: 'center' }}><input type="checkbox" checked={newMov.frame2ContainsTitleCharacter} onChange={(e) => setNewMov({ ...newMov, frame2ContainsTitleCharacter: e.target.checked })} /> Frame 2 shows title character (side-cropped in play)</label>
          </div>
          <p style={{ fontSize: 12, color: 'var(--text-muted)' }}>Curation rule: Frame 1 should be a location/prop/scene without the title hero front-and-center. Frame 2 is served side-cropped/softened until the round ends.</p>
          <button className="btn btn-primary btn-sm" onClick={async () => {
            await api('/api/admin/movies', { method: 'POST', body: JSON.stringify(newMov) });
            setNewMov({ title: '', year: 2025, mediaType: 'movie', phase: 'Phase 5', frame1Url: '', frame1Hint: '', frame2Url: '', frame2Hint: '', frame1ContainsTitleCharacter: false, frame2ContainsTitleCharacter: false, frame1Brightness: '', frame2Brightness: '', curationNote: '' });
            flash('Added movie!'); loadAll();
          }}><Plus size={14} /> Add Movie</button>
          <div style={{ overflowX: 'auto', marginTop: 14 }}>
            <table className="admin-table">
              <thead><tr><th>Title</th><th>Year</th><th>Frames</th><th></th></tr></thead>
              <tbody>
                {movies.map((m) => (
                  <tr key={m.id}>
                    <td><strong>{m.title}</strong><div style={{ color: 'var(--text-dim)' }}>{m.phase} • {m.media_type}</div>
                      <div style={{ fontSize: 11, color: 'var(--gold)' }}>
                        {m.frame1_contains_title_character ? '⚠️ F1 hero ' : ''}{m.frame2_contains_title_character ? 'F2 hero (cropped) ' : ''}
                        {typeof m.frame1_brightness === 'number' && m.frame1_brightness < 38 ? `F1 dark (${Math.round(m.frame1_brightness)})` : ''}
                      </div></td>
                    <td>{m.year}</td>
                    <td>
                      <div style={{ display: 'flex', gap: 6 }}>
                        <img src={m.frame1_url} alt="" referrerPolicy="no-referrer" style={{ width: 64, height: 36, objectFit: 'cover', borderRadius: 4 }} />
                        <img src={m.frame2_url} alt="" referrerPolicy="no-referrer" style={{ width: 64, height: 36, objectFit: 'cover', borderRadius: 4 }} />
                      </div>
                    </td>
                    <td><button className="btn btn-danger btn-sm" onClick={() => confirmDelete(m.title, `/api/admin/movies/${m.id}`)}><Trash2 size={13} /></button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'chars' && (
        <div className="card" style={{ padding: 18 }}>
          <h3 style={{ marginTop: 0 }}>Add Character / Cast Member</h3>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 8 }}>
            <div className="field"><label>Name</label><input value={newChar.name} onChange={(e) => setNewChar({ ...newChar, name: e.target.value })} /></div>
            <div className="field"><label>Actor</label><input value={newChar.actor} onChange={(e) => setNewChar({ ...newChar, actor: e.target.value })} /></div>
            <div className="field"><label>Team</label><input value={newChar.team} onChange={(e) => setNewChar({ ...newChar, team: e.target.value })} /></div>
            <div className="field"><label>Image URL</label><input value={newChar.imageUrl} onChange={(e) => setNewChar({ ...newChar, imageUrl: e.target.value })} placeholder="https://..." /></div>
            <div className="field"><label>Hint</label><input value={newChar.hint} onChange={(e) => setNewChar({ ...newChar, hint: e.target.value })} /></div>
            <div className="field"><label>Aliases (comma-separated)</label><input value={newChar.aliases} onChange={(e) => setNewChar({ ...newChar, aliases: e.target.value })} placeholder="Wanda, Wanda Maximoff" /></div>
            <label style={{ fontSize: 12, display: 'flex', gap: 6, alignItems: 'center' }}><input type="checkbox" checked={newChar.inBlurPool} onChange={(e) => setNewChar({ ...newChar, inBlurPool: e.target.checked })} /> In Blurry pool (needs image)</label>
          </div>
          <button className="btn btn-primary btn-sm" onClick={async () => {
            await api('/api/admin/characters', { method: 'POST', body: JSON.stringify(newChar) });
            setNewChar({ name: '', actor: '', team: 'Avengers', imageUrl: '', hint: '', aliases: '', inBlurPool: true });
            flash('Added character!'); loadAll();
          }}><Plus size={14} /> Add Character</button>
          <div style={{ overflowX: 'auto', marginTop: 14 }}>
            <table className="admin-table">
              <thead><tr><th>Photo</th><th>Name</th><th>Actor</th><th>Team</th><th></th></tr></thead>
              <tbody>
                {chars.map((c) => (
                  <tr key={c.id}>
                    <td><img src={c.image_url} alt="" referrerPolicy="no-referrer" style={{ width: 44, height: 44, objectFit: 'cover', borderRadius: 6 }} /></td>
                    <td><strong>{c.name}</strong>{c.in_blur_pool === 0 && <div style={{ fontSize: 11, color: 'var(--text-dim)' }}>guess-only</div>}{c.aliases && <div style={{ fontSize: 11, color: 'var(--text-dim)' }}>{c.aliases}</div>}</td><td>{c.actor}</td><td>{c.team}</td>
                    <td><button className="btn btn-danger btn-sm" onClick={() => confirmDelete(c.name, `/api/admin/characters/${c.id}`)}><Trash2 size={13} /></button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'trivia' && (
        <div className="card" style={{ padding: 18 }}>
          <h3 style={{ marginTop: 0 }}>Add Trivia Question</h3>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 8 }}>
            <div className="field"><label>Tier</label><select value={newTrv.tier} onChange={(e) => setNewTrv({ ...newTrv, tier: e.target.value })}><option value="easy">Easy</option><option value="medium">Medium</option><option value="hard">Hard</option><option value="deep">Deep Knowledge</option></select></div>
            <div className="field"><label>Franchise</label><input value={newTrv.franchise} onChange={(e) => setNewTrv({ ...newTrv, franchise: e.target.value })} /></div>
            <div className="field" style={{ gridColumn: '1 / -1' }}><label>Question</label><input value={newTrv.question} onChange={(e) => setNewTrv({ ...newTrv, question: e.target.value })} /></div>
            <div className="field"><label>Option A</label><input value={newTrv.o0} onChange={(e) => setNewTrv({ ...newTrv, o0: e.target.value })} /></div>
            <div className="field"><label>Option B</label><input value={newTrv.o1} onChange={(e) => setNewTrv({ ...newTrv, o1: e.target.value })} /></div>
            <div className="field"><label>Option C</label><input value={newTrv.o2} onChange={(e) => setNewTrv({ ...newTrv, o2: e.target.value })} /></div>
            <div className="field"><label>Option D</label><input value={newTrv.o3} onChange={(e) => setNewTrv({ ...newTrv, o3: e.target.value })} /></div>
            <div className="field"><label>Correct Option (0-3)</label><input type="number" min={0} max={3} value={newTrv.correctIndex} onChange={(e) => setNewTrv({ ...newTrv, correctIndex: Number(e.target.value) })} /></div>
            <div className="field"><label>Explanation</label><input value={newTrv.explanation} onChange={(e) => setNewTrv({ ...newTrv, explanation: e.target.value })} /></div>
          </div>
          <button className="btn btn-primary btn-sm" onClick={async () => {
            await api('/api/admin/trivia', { method: 'POST', body: JSON.stringify({ tier: newTrv.tier, question: newTrv.question, options: [newTrv.o0, newTrv.o1, newTrv.o2, newTrv.o3], correctIndex: newTrv.correctIndex, explanation: newTrv.explanation, franchise: newTrv.franchise }) });
            flash('Added trivia question!'); loadAll();
          }}><Plus size={14} /> Add Question</button>
          <div style={{ overflowX: 'auto', marginTop: 14 }}>
            <table className="admin-table">
              <thead><tr><th>Tier</th><th>Question</th><th>Answer</th><th></th></tr></thead>
              <tbody>
                {trivia.slice(0, 80).map((t) => (
                  <tr key={t.id}>
                    <td><span className={`tier-badge tier-${t.tier}`}>{t.tier}</span></td>
                    <td>{t.question}</td>
                    <td>{t.options?.[t.correct_index]}</td>
                    <td><button className="btn btn-danger btn-sm" onClick={() => confirmDelete(t.id, `/api/admin/trivia/${t.id}`)}><Trash2 size={13} /></button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'quotes' && (
        <div className="card" style={{ padding: 18 }}>
          <h3 style={{ marginTop: 0 }}>Add Quote</h3>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(170px, 1fr))', gap: 8 }}>
            <div className="field"><label>Prefix</label><input value={newQte.prefix} onChange={(e) => setNewQte({ ...newQte, prefix: e.target.value })} /></div>
            <div className="field"><label>Missing Phrase (Answer)</label><input value={newQte.missingPhrase} onChange={(e) => setNewQte({ ...newQte, missingPhrase: e.target.value })} /></div>
            <div className="field"><label>Suffix (optional)</label><input value={newQte.suffix} onChange={(e) => setNewQte({ ...newQte, suffix: e.target.value })} /></div>
            <div className="field"><label>Wrong Choice 1</label><input value={newQte.d1} onChange={(e) => setNewQte({ ...newQte, d1: e.target.value })} /></div>
            <div className="field"><label>Wrong Choice 2</label><input value={newQte.d2} onChange={(e) => setNewQte({ ...newQte, d2: e.target.value })} /></div>
            <div className="field"><label>Wrong Choice 3</label><input value={newQte.d3} onChange={(e) => setNewQte({ ...newQte, d3: e.target.value })} /></div>
            <div className="field"><label>Character</label><input value={newQte.characterName} onChange={(e) => setNewQte({ ...newQte, characterName: e.target.value })} /></div>
            <div className="field"><label>Movie/Show</label><input value={newQte.sourceTitle} onChange={(e) => setNewQte({ ...newQte, sourceTitle: e.target.value })} /></div>
          </div>
          <button className="btn btn-primary btn-sm" onClick={async () => {
            await api('/api/admin/quotes', { method: 'POST', body: JSON.stringify({ ...newQte, options: [newQte.missingPhrase, newQte.d1, newQte.d2, newQte.d3], correctIndex: 0 }) });
            flash('Added quote!'); loadAll();
          }}><Plus size={14} /> Add Quote</button>
          <div style={{ overflowX: 'auto', marginTop: 14 }}>
            <table className="admin-table">
              <thead><tr><th>Quote</th><th>Source</th><th></th></tr></thead>
              <tbody>
                {quotes.map((q) => (
                  <tr key={q.id}>
                    <td>&ldquo;{q.prefix} <strong>{q.missing_phrase}</strong> {q.suffix}&rdquo;</td>
                    <td>{q.character_name} — {q.source_title}</td>
                    <td><button className="btn btn-danger btn-sm" onClick={() => confirmDelete(q.id, `/api/admin/quotes/${q.id}`)}><Trash2 size={13} /></button></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
      )}

      {tab === 'connections' && (
        <div className="card" style={{ padding: 18 }}>
          <h3 style={{ marginTop: 0 }}>Assemble 4×4 Boards ({conns.length})</h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {conns.map((c) => (
              <div key={c.id} style={{ padding: 12, borderRadius: 10, background: 'var(--surface-2)', border: '1px solid var(--border)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                  <strong>{c.title}</strong>
                  <button className="btn btn-danger btn-sm" onClick={() => confirmDelete(c.title, `/api/admin/connections/${c.id}`)}><Trash2 size={13} /></button>
                </div>
                <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 6, fontSize: 11 }}>
                  {c.groups.map((g: any) => (
                    <div key={g.tier} style={{ padding: 6, borderRadius: 6, background: 'rgba(0,0,0,0.28)' }}>
                      <strong>[{g.tier.toUpperCase()}] {g.category}:</strong> {g.items.join(', ')}
                    </div>
                  ))}
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'timelines' && (
        <div className="card" style={{ padding: 18 }}>
          <h3 style={{ marginTop: 0 }}>Sacred Timeline Sets ({timelines.length})</h3>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
            {timelines.map((t) => (
              <div key={t.id} style={{ padding: 12, borderRadius: 10, background: 'var(--surface-2)', border: '1px solid var(--border)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                  <strong>{t.title}</strong> <span className={`tier-badge ${t.orderMode === 'release' ? 'tier-medium' : 'tier-deep'}`} style={{ fontSize: 10, marginLeft: 6 }}>{t.orderMode === 'release' ? 'Release Order' : 'In-Universe Chronology'}</span>
                  <button className="btn btn-danger btn-sm" onClick={() => confirmDelete(t.title, `/api/admin/timelines/${t.id}`)}><Trash2 size={13} /></button>
                </div>
                <ol style={{ margin: 0, paddingLeft: 18, fontSize: 12, color: 'var(--text-muted)' }}>
                  {t.events.map((e: any, i: number) => <li key={i}><strong>{e.year}</strong> — {e.label}</li>)}
                </ol>
              </div>
            ))}
          </div>
        </div>
      )}

      {tab === 'chat' && (
        <div className="card" style={{ padding: 18 }}>
          <h3 style={{ marginTop: 0 }}>Chatbox Moderation</h3>
          <table className="admin-table">
            <thead><tr><th>User</th><th>Message</th><th>Date</th><th></th></tr></thead>
            <tbody>
              {chats.map((m) => (
                <tr key={m.id}>
                  <td><strong>{m.display_name}</strong>{m.is_brag ? ' 🏆' : ''}</td>
                  <td style={{ whiteSpace: 'pre-wrap' }}>{m.message}</td>
                  <td>{m.puzzle_date}</td>
                  <td><button className="btn btn-danger btn-sm" onClick={() => confirmDelete(`chat by ${m.display_name}`, `/api/admin/chat/${m.id}`)}><Trash2 size={13} /></button></td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {tab === 'users' && (
        <div className="card" style={{ padding: 18 }}>
          <h3 style={{ marginTop: 0 }}>Registered Players ({users.length})</h3>
          <table className="admin-table">
            <thead><tr><th>Username</th><th>Role</th><th>Best Streak</th><th>Plays</th><th>Joined</th><th></th></tr></thead>
            <tbody>
              {users.map((u) => (
                <tr key={u.id}>
                  <td><strong>{u.username}</strong></td>
                  <td><span className={`tier-badge ${u.role === 'admin' ? 'tier-hard' : 'tier-easy'}`}>{u.role}</span></td>
                  <td>{u.best_streak}</td>
                  <td>{u.total_plays}</td>
                  <td>{new Date(u.created_at).toLocaleDateString()}</td>
                  <td>{u.role !== 'admin' && <button className="btn btn-danger btn-sm" onClick={() => confirmDelete(u.username, `/api/admin/users/${u.id}`)}><Trash2 size={13} /></button>}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
