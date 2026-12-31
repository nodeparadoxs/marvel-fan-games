import type { Env } from './types';
import { sha256Hex } from './crypto';
import { BOX_OFFICE_FILMS, EMOJI_PLOTS } from './content-extra';
import { extraScenes, scenesFor } from './frame-scenes';

type ImageIssuer = (url: string, blur: boolean, brightness?: number | null) => Promise<string>;
export type Question = { game: string; prompt: string; options: string[]; key: number; hint: string; picture: string };
type Player = { hash: string; agent: number; seen: number; lastChat?: number; lastOp?: string };
type State = {
  deck: Question[]; players: Player[]; host: string; votes: Record<string, number>;
  chat: { agent: number; text: string }[]; round: number; score: number; revealed: boolean;
};
type Input = { id?: string | null; token: string; create?: string; round?: number; vote?: number; text?: string; op?: string; action?: 'next' | 'resolve' };
const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const MAX_BODY = 2048, TTL = 7_200_000, HEARTBEAT = 10_000, OFFLINE = 35_000, SEAT_LEASE = 90_000;

const shuffle = <T>(items: T[]) => {
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [items[i], items[j]] = [items[j], items[i]];
  }
  return items;
};
const range = "puzzle_date BETWEEN date('now','-1 day') AND date('now','+1 day')";
const exclusion = (column: string) => `id NOT IN (SELECT ${column} FROM daily_schedule WHERE ${range})`;
const jsonExclusion = (column: string) => `id NOT IN (SELECT value FROM daily_schedule,json_each(${column}) WHERE ${range})`;
const str = (x: unknown): x is string => typeof x === 'string' && x.trim().length > 0;
const strings = (x: unknown): string[] => Array.isArray(x) ? x.filter(str) : [];
const parse = (x: string) => { try { return JSON.parse(x); } catch { return null; } };

export async function deck(env: Env, image: ImageIssuer): Promise<Question[]> {
  async function rows(table: string, filter = '1') {
    return (await env.DB.prepare('SELECT * FROM content_' + table + ' WHERE active=1 AND ' + filter + ' ORDER BY random() LIMIT 40').all<any>()).results;
  }
  const [candidateMovies, heroes, quotes, connections, timelines, triviaRows, extras] = await Promise.all([
    rows('movies', exclusion('frame_movie_id')),
    rows('characters', `in_blur_pool=1 AND actor <> '' AND image_url <> '' AND ${exclusion('blur_char_id')} AND ${exclusion('zoom_char_id')}`),
    rows('quotes', jsonExclusion('quote_ids_json')),
    rows('connections', exclusion('connection_id')),
    rows('timelines', exclusion('timeline_id')),
    rows('trivia', jsonExclusion('trivia_ids_json')),
    extraScenes(env)
  ]);
  const movies=candidateMovies.map(row=>({row,scenes:scenesFor(row,extras).filter(scene=>!scene.crop)})).filter(entry=>entry.scenes.length);
  if (movies.length < 4 || heroes.length < 4 || quotes.length < 4) throw Error('Insufficient question pool');
  const groupCandidates = connections.flatMap(g => {
    const groups = parse(g.groups_json);
    return Array.isArray(groups) && groups.length >= 2 && groups.every(x => x && str(x.category) && strings(x.items).length >= 4) ? [groups] : [];
  });
  const timelineCandidates = timelines.flatMap(t => {
    const events = parse(t.events_json);
    return Array.isArray(events) && events.length >= 4 && events.every(e => e && str(e.label)) ? [{ ...t, events }] : [];
  });
  const trivia = triviaRows.find(t => str(t.question) && Number.isInteger(t.correct_index) && strings(parse(t.options_json)).length >= 2 && str(parse(t.options_json)?.[t.correct_index]));
  if (!trivia || !groupCandidates.length || !timelineCandidates.length) throw Error('Insufficient question pool');
  const [movie] = movies, [h, c] = heroes;
  const m=movie.row, scene=shuffle(movie.scenes)[0];
  const q = quotes.find(x => str(x.prefix) && str(x.missing_phrase) && strings(parse(x.options_json)).length >= 2);
  const s = quotes.find(x => q && x.id !== q.id && str(x.character_name) && str(x.missing_phrase));
  if (!q || !s) throw Error('Insufficient quote pool');
  const answers = parse(trivia.options_json);
  const groups = shuffle([...groupCandidates[0]]);
  const group = groups[0];
  const items = shuffle([...strings(group.items)]).slice(0, 4);
  const timeline = timelineCandidates[0];
  const eventOptions = shuffle<{label:string;i:number}>(timeline.events.map((e: any, i: number) => ({ label: e.label as string, i }))).slice(0, 4).sort((a,b) => a.i - b.i);
  const emoji = shuffle([...EMOJI_PLOTS]);
  const films = shuffle([...BOX_OFFICE_FILMS]);
  const a = films[0], b = films.find(f => Math.abs(f.gross - a.gross) >= 70);
  if (!b) throw Error('Insufficient box office pool');

  function pick(game: string, prompt: string, answer: string, pool: string[], hint: string, picture = ''): Question {
    if (!str(answer) || !str(prompt)) throw Error('Invalid question');
    const options = shuffle([answer, ...shuffle([...new Set(pool.filter(x => str(x) && x.trim().toLowerCase() !== answer.trim().toLowerCase()))]).slice(0, 3)]);
    if (options.length < 2) throw Error('Insufficient distinct choices');
    return { game, prompt, options, key: options.indexOf(answer), hint: str(hint) ? hint : 'Compare the clues before voting.', picture };
  }

  // The original question's hint mustn't reveal its title outright.
  const safeHint = (answer: string, hint: string) => str(hint) && !hint.toLowerCase().includes(answer.toLowerCase()) ? hint : 'Look closely at the visual clue.';
  const questions = [
    pick('Trivia', trivia.question, answers[trivia.correct_index], answers, trivia.franchise || 'Compare the clues before voting.'),
    pick('Frame Guess', 'Which title is this frame from?', m.title, movies.map(x => x.row.title), safeHint(m.title, scene.hint), await image(scene.url, false, scene.brightness)),
    pick('Blurry Hero', 'Identify the blurred hero.', h.name, heroes.map(x => x.name), safeHint(h.name, h.hint), await image(h.image_url, true)),
    pick('Box Office Duel', 'Which film earned more worldwide?', a.gross > b.gross ? a.title : b.title, [a.title, b.title], 'Compare their global theatrical runs.'),
    pick('Finish the Quote', q.prefix + ' ___ ' + q.suffix, q.missing_phrase, strings(parse(q.options_json)), q.source_title),
    pick('Assemble 4×4', 'Which completes this group? ' + items.slice(0, 3).join(' · '), items[3], groups.slice(1).flatMap((g: any) => g.items), group.category),
    pick('Sacred Timeline', timeline.order_mode === 'release' ? 'Which was released first?' : 'Which event happens first?', eventOptions[0].label, eventOptions.map((e: any) => e.label), timeline.title),
    pick('Who Said It?', s.prefix + ' ' + s.missing_phrase + ' ' + s.suffix, s.character_name, quotes.map(x => x.character_name), s.source_title),
    pick('Emoji Plot', 'Decode this film   ' + emoji[0].emojis, emoji[0].title, emoji.map(x => x.title), 'Read the symbols together.'),
    pick('Cast the Hero', 'Who played ' + c.name + '?', c.actor, heroes.map(x => x.actor), c.team)
  ];
  if (questions.length !== 10 || questions.some(q => q.key < 0 || q.options.length > 4)) throw Error('Invalid deck');
  return questions;
}

async function readInput(req: Request): Promise<Input | null> {
  const length = req.headers.get('content-length');
  if (length !== null && (!/^\d+$/.test(length) || Number(length) > MAX_BODY)) return null;
  if (!/^application\/json(?:\s*;\s*charset=utf-8)?$/i.test(req.headers.get('content-type') || '')) return null;
  if (!req.body) return null;
  const reader = req.body.getReader();
  let size = 0;
  const parts: Uint8Array[] = [];
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      size += value.byteLength;
      if (size > MAX_BODY) { void reader.cancel().catch(() => {}); return null; }
      parts.push(value);
    }
    const bytes = new Uint8Array(size);
    let offset = 0;
    for (const part of parts) { bytes.set(part, offset); offset += part.byteLength; }
    const b = JSON.parse(new TextDecoder('utf-8', { fatal: true, ignoreBOM: false }).decode(bytes));
    if (!b || typeof b !== 'object' || Array.isArray(b) || Object.keys(b).some(k => !['id','token','create','round','vote','text','op','action'].includes(k))) return null;
    if (typeof b.token !== 'string' || !UUID.test(b.token)) return null;
    if (b.id != null && (typeof b.id !== 'string' || !UUID.test(b.id))) return null;
    if (b.id == null && (typeof b.create !== 'string' || !UUID.test(b.create))) return null;
    if (b.create !== undefined && (typeof b.create !== 'string' || !UUID.test(b.create))) return null;
    const mutation = b.vote !== undefined || b.text !== undefined || b.action !== undefined;
    if (mutation && (!b.id || !Number.isInteger(b.round) || b.round < 0 || b.round > 9)) return null;
    if (b.round !== undefined && (!Number.isInteger(b.round) || b.round < 0 || b.round > 9)) return null;
    if (b.vote !== undefined && (!Number.isInteger(b.vote) || b.vote < 0 || b.vote > 3)) return null;
    if (b.text !== undefined && (typeof b.text !== 'string' || !b.text.trim() || b.text.length > 160 || typeof b.op !== 'string' || !UUID.test(b.op))) return null;
    if (b.op !== undefined && (typeof b.op !== 'string' || !UUID.test(b.op) || b.text === undefined)) return null;
    if (b.action !== undefined && (b.action !== 'resolve' && b.action !== 'next' || b.text !== undefined || b.vote !== undefined)) return null;
    return b;
  } catch { return null; }
  finally { reader.releaseLock(); }
}

export async function incursion(req: Request, env: Env, image: ImageIssuer, ip = req.headers.get('CF-Connecting-IP') || 'local') {
  const reply = (data: unknown, status = 200, retryAfter?: number) => Response.json(data, { status, headers: {'Cache-Control':'no-store', ...(retryAfter ? {'Retry-After':String(retryAfter)} : {}) } });
  if (req.method !== 'POST') return reply({ error: 'Method not allowed' }, 405);
  if (req.headers.get('origin') !== new URL(req.url).origin || req.headers.get('sec-fetch-site') === 'cross-site') return reply({ error: 'Invalid origin' }, 403);
  const b = await readInput(req);
  if (!b) return reply({ error: 'Invalid request' }, 400);
  const player = await sha256Hex(b.token);
  const now = Date.now();
  let id = b.id;
  if (!id) {
    // A duplicate/retried create uses exactly the same reservation.
    const creationKey = await sha256Hex(player + ':' + b.create);
    const net = await sha256Hex('incursion-network:' + ip.slice(0, 80));
    await env.DB.prepare('DELETE FROM incursions WHERE expires<=?').bind(now).run();
    const prior = await env.DB.prepare('SELECT id FROM incursions WHERE creation_key=?').bind(creationKey).first<{id:string}>();
    if (prior) id = prior.id;
    else {
      id = crypto.randomUUID();
      // Reserve before fetching a deck; the single SQL statement makes every
      // capacity check atomic across concurrent workers. Pending rooms expire quickly.
      const reserved = await env.DB.prepare(`INSERT OR IGNORE INTO incursions(id,state,expires,creator,creator_net,creation_key,created)
        SELECT ?, '', ?, ?, ?, ?, ?
        WHERE (SELECT count(*) FROM incursions WHERE expires>?)<256
          AND (SELECT count(*) FROM incursions WHERE creator=? AND finished=0 AND expires>?)<3
          AND (SELECT count(*) FROM incursions WHERE creator_net=? AND finished=0 AND expires>?)<16
          AND (SELECT count(*) FROM incursions WHERE creator_net=? AND created>?)<12`
      ).bind(id, now+60_000, player, net, creationKey, now, now, player, now, net, now, net, now-60_000).run();
      if (!reserved.meta.changes) {
        const duplicate = await env.DB.prepare('SELECT id FROM incursions WHERE creation_key=?').bind(creationKey).first<{id:string}>();
        if (duplicate) id = duplicate.id;
        else return reply({ error: 'Too many new rooms. Join an existing room or try again shortly.', code: 'capacity' }, 429, 30);
      } else {
        try {
          const state: State = { deck: await deck(env,image), players: [{hash:player,agent:1,seen:now}], host: player, votes: {}, chat: [], round: 0, score: 0, revealed: false };
          await env.DB.prepare('UPDATE incursions SET state=?,expires=? WHERE id=? AND state=?').bind(JSON.stringify(state), now+TTL, id, '').run();
        } catch {
          await env.DB.prepare('DELETE FROM incursions WHERE id=? AND state=?').bind(id, '').run();
          return reply({ error: 'Question pool temporarily unavailable. Try again.', code: 'busy' }, 503, 5);
        }
      }
    }
  }

  for (let attempt = 0; attempt < 6; attempt++) {
    const row = await env.DB.prepare('SELECT state,version FROM incursions WHERE id=? AND expires>?').bind(id,now).first<{state:string,version:number}>();
    if (!row) return reply({ error: 'Room expired. Start a new match.', code: 'expired' }, 404);
    if (!row.state) return reply({ error: 'Preparing your room…', code: 'busy' }, 503, 2);
    const r: State = JSON.parse(row.state);
    r.players = r.players.filter(p => p.hash === player || now - p.seen < SEAT_LEASE);
    let member = r.players.find(p => p.hash === player);
    if (!member) {
      if (r.players.length >= 16) return reply({ error: 'Room full. Start another room or retry shortly.', code: 'full' }, 409);
      const agent = Array.from({length:16}, (_,i)=>i+1).find(a=>!r.players.some(p=>p.agent===a))!;
      member = {hash:player,agent,seen:now};
      r.players.push(member);
    } else if (now - member.seen >= HEARTBEAT) member.seen = now;
    const active = r.players.filter(p => now - p.seen < OFFLINE);
    if (!active.some(p=>p.hash===r.host)) r.host = active.sort((a,b)=>a.agent-b.agent)[0].hash;
    if (!r.revealed) {
      for (const hash of Object.keys(r.votes)) if (!active.some(p=>p.hash===hash)) delete r.votes[hash];
    }
    const tally = () => r.deck[r.round].options.map((_,i)=>Object.values(r.votes).filter(v=>v===i).length);
    const leader = () => {const a=tally(),max=Math.max(...a);return max&&a.filter(v=>v===max).length===1?a.indexOf(max):-1};
    const finished = r.round === 9 && r.revealed;
    if (b.round === r.round && !finished) {
      if (b.vote !== undefined && b.vote >= r.deck[r.round].options.length) return reply({ error: 'Invalid vote' }, 400);
      if (b.text && b.op !== member.lastOp) {
        if (member.lastChat != null && now - member.lastChat < 1000) return reply({ error: 'Please wait a moment before sending another message.', code: 'busy' }, 429, 1);
        member.lastChat = now; member.lastOp = b.op;
        r.chat.push({agent:member.agent,text:b.text.trim()});
        r.chat = r.chat.slice(-30);
      }
      if (!r.revealed) {
        if (b.vote !== undefined) r.votes[player] = b.vote;
        if (r.host === player && b.action === 'resolve' && leader() >= 0) {
          r.score += leader() === r.deck[r.round].key ? 1 : -1;
          r.revealed = true;
        }
      } else if (r.host === player && b.action === 'next') {
        r.round++; r.votes = {}; r.revealed = false; r.chat = [];
      }
    }
    const state = JSON.stringify(r), isFinished = r.round === 9 && r.revealed;
    if (state !== row.state) {
      // CAS: a retry can never score a round twice or overwrite another agent.
      const result = await env.DB.prepare('UPDATE incursions SET state=?,version=version+1,finished=? WHERE id=? AND version=? AND expires>?').bind(state,isFinished?1:0,id,row.version,now).run();
      if (!result.meta.changes) continue;
    }
    const { key, ...question } = r.deck[r.round];
    return reply({ id, agent: member.agent, host: r.host === player, players: active.length, seats: r.players.length, round:r.round, score:r.score, chat:r.chat, counts:tally(), leader:leader(), vote:r.votes[player], key:r.revealed?key:undefined, ...question });
  }
  return reply({ error: 'Another agent just moved. Please retry.', code: 'busy' }, 409, 1);
}
