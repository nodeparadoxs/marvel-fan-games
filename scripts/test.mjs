// Fix-pass test suite: unit (search/share/day), content, and API integration
// against the real Worker bundle + in-memory D1. Run: npm test
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { makeDb, makeEnv, installCacheStub, loadWorker } from './local-harness.mjs';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

// Bundle pure TS libs for unit tests
execFileSync(path.join(root, 'node_modules/.bin/esbuild'), [
  path.join(root, 'src/lib/search.ts'), path.join(root, 'src/lib/storage.ts'), path.join(root, 'src/lib/frameQuality.ts'),
  '--bundle', '--format=esm', `--outdir=/tmp/marvel-unit-${process.pid}`,
], { stdio: 'inherit' });
const search = await import(`/tmp/marvel-unit-${process.pid}/search.js`);
const storage = await import(`/tmp/marvel-unit-${process.pid}/storage.js`);
const quality = await import(`/tmp/marvel-unit-${process.pid}/frameQuality.js`);
execFileSync(path.join(root,'node_modules/.bin/esbuild'),[path.join(root,'worker/frame-scenes.ts'),'--bundle','--format=esm',`--outfile=/tmp/marvel-unit-${process.pid}/frame-scenes.js`]);
const sceneAudit=await import(`/tmp/marvel-unit-${process.pid}/frame-scenes.js`);

installCacheStub();
const worker = await loadWorker();
const db = makeDb();
const env = makeEnv(db);
const ctx = { waitUntil: (p) => Promise.resolve(p).catch(() => {}) };
const call = async (pathName, init = {}) => {
  const res = await worker.fetch(new Request(`http://localhost${pathName}`, init), env, ctx);
  const text = await res.text();
  let body; try { body = JSON.parse(text); } catch { body = text; }
  return { status: res.status, body, headers: res.headers };
};
const post = (pathName, body, headers = {}) => call(pathName, {
  method: 'POST', headers: { 'Content-Type': 'application/json', ...headers }, body: JSON.stringify(body),
});
const DATE = '2026-12-27'; // Day #4: Ant-Man frame, Iron Man blur, con-006

test('decoded frame rejects pure black, transparent, flat and near-black images while retaining real dark scenes',()=>{
  const make=(fn)=>new Uint8ClampedArray(Array.from({length:128*72},(_,i)=>fn(i)).flat());
  assert.equal(quality.assessFramePixels(make(()=>[0,0,0,255]),640,360),'blank');
  assert.equal(quality.assessFramePixels(make(()=>[150,200,255,0]),640,360),'blank');
  assert.equal(quality.assessFramePixels(make(()=>[135,135,135,255]),640,360),'blank');
  assert.equal(quality.assessFramePixels(make(i=>[i%10,i%10,i%10,255]),640,360),'blank');
  assert.equal(quality.assessFramePixels(make(i=>i%7===0?[150,160,220,255]:[9,17,28,255]),640,360),'ready');
  assert.equal(quality.assessFramePixels(make(i=>[i%255,40,60,255]),20,20),'blank');
});

// ---------- unit: autocomplete ranking / aliases / invalid guess ----------
const heroOptions = [
  { id: 'scarlet-witch', label: 'Scarlet Witch', meta: 'Elizabeth Olsen', search: 'Wanda Maximoff, Wanda, Maximoff, Scarlet Witch, Elizabeth Olsen, Avengers' },
  { id: 'iron-man', label: 'Iron Man', meta: 'Robert Downey Jr.', search: 'Tony Stark, Tony, Stark, Iron Man, Robert Downey Jr., Avengers' },
  { id: 'war-machine', label: 'War Machine', meta: 'Don Cheadle', search: 'James Rhodes, Rhodey, Rhodes, War Machine, Don Cheadle, Avengers' },
  { id: 'winter-soldier', label: 'Winter Soldier', meta: 'Sebastian Stan', search: 'Bucky Barnes, Bucky, Winter Soldier, Sebastian Stan, Thunderbolts' },
  { id: 'kang', label: 'Kang the Conqueror', meta: 'Jonathan Majors', search: 'Kang, Nathaniel Richards, Kang the Conqueror, Jonathan Majors, Multiverse' },
  { id: 'spider-man', label: 'Spider-Man', meta: 'Tom Holland', search: 'Peter Parker, Spider-Man, Tom Holland, Avengers' },
  { id: 'miles', label: 'Miles Morales', meta: 'Shameik Moore', search: 'Miles, Spider-Man Miles Morales, Miles Morales, Shameik Moore, Spider-Verse' },
  { id: 'gwen', label: 'Spider-Gwen', meta: 'Hailee Steinfeld', search: 'Gwen Stacy, Ghost-Spider, Spider-Gwen, Hailee Steinfeld, Spider-Verse' },
  { id: 'black-panther', label: 'Black Panther', meta: 'Chadwick Boseman', search: "T'Challa, Black Panther, Chadwick Boseman, Wakanda" },
  { id: 'ant-man', label: 'Ant-Man', meta: 'Paul Rudd', search: 'Scott Lang, Ant-Man, Paul Rudd, Avengers' },
];
test('aliases resolve: Wanda/Maximoff/Tony/Rhodey/Bucky/Kang', () => {
  for (const [q, id] of [['Wanda', 'scarlet-witch'], ['Maximoff', 'scarlet-witch'], ['Tony', 'iron-man'], ['Rhodey', 'war-machine'], ['Bucky', 'winter-soldier'], ['Kang', 'kang']]) {
    assert.equal(search.filterAcOptions(heroOptions, q)[0]?.id, id, q);
    assert.equal(search.exactAcMatch(heroOptions, q)?.id, id, `exact ${q}`);
  }
});
test('"spider" offers variants; "ant" does not offer Black Panther', () => {
  const spider = search.filterAcOptions(heroOptions, 'spider').map((o) => o.id);
  assert.ok(spider.includes('spider-man') && spider.includes('miles') && spider.includes('gwen'), spider.join(','));
  const ant = search.filterAcOptions(heroOptions, 'ant').map((o) => o.id);
  assert.ok(ant.includes('ant-man') && !ant.includes('black-panther'), ant.join(','));
});
test('"rag" suggests Thor: Ragnarok; "spider" offers all 7 movie variants', () => {
  const movieOptions = [
    'Thor', 'Thor: The Dark World', 'Thor: Ragnarok', 'Thor: Love and Thunder',
    'Spider-Man (2002)', 'Spider-Man 2 (2004)', 'Spider-Man: Across the Spider-Verse',
    'Spider-Man: Far From Home', 'Spider-Man: Homecoming', 'Spider-Man: Into the Spider-Verse',
    'Spider-Man: No Way Home', 'Black Panther', 'Ant-Man',
  ].map((title) => ({ id: title, label: title, search: title }));
  assert.deepEqual(search.filterAcOptions(movieOptions, 'rag').map((o) => o.id), ['Thor: Ragnarok']);
  assert.equal(search.filterAcOptions(movieOptions, 'spider').length, 7);
  const ant = search.filterAcOptions(movieOptions, 'ant').map((o) => o.id);
  assert.ok(ant.includes('Ant-Man') && !ant.includes('Black Panther'), ant.join(','));
});
test('dropdown placement: iPhone keyboard flips list above input, inside visible region', () => {
  // Michael's screenshot geometry: 390x844 layout, keyboard+accessory leave
  // ~500px visible, Frame input at y 385-435. Old code anchored with
  // bottom=visualH-inputTop+6=121 -> bottom edge at layout y 723, behind
  // the keyboard. New placement must end above the input.
  const p = search.placeDropdown({ inputTop: 385, inputBottom: 435, layoutHeight: 844, visualTop: 0, visualHeight: 500, itemCount: 1 });
  assert.equal(p.openUp, true);
  assert.ok(p.top >= 8 && p.top + p.maxHeight <= 385, JSON.stringify(p));
  assert.ok(p.top + p.maxHeight < 500, 'fully above keyboard top');
  // Scrolled visual viewport (offsetTop) is respected too.
  const q = search.placeDropdown({ inputTop: 600, inputBottom: 650, layoutHeight: 844, visualTop: 200, visualHeight: 500, itemCount: 7 });
  assert.equal(q.openUp, true);
  assert.ok(q.top >= 208 && q.top + q.maxHeight <= 600, JSON.stringify(q));
  // Plenty of room below (desktop / no keyboard): opens downward, capped.
  const d = search.placeDropdown({ inputTop: 200, inputBottom: 250, layoutHeight: 900, visualTop: 0, visualHeight: 900, itemCount: 7 });
  assert.equal(d.openUp, false);
  assert.equal(d.top, 256);
  assert.ok(d.maxHeight <= 300);
});
test('invalid guess has no exact match (Guess stays disabled, no silent fail)', () => {
  assert.equal(search.exactAcMatch(heroOptions, 'not a hero at all'), null);
  assert.equal(search.filterAcOptions(heroOptions, 'zzzzqq').length, 0);
});

// ---------- unit: share score / day counter / gauntlet definition ----------
test('Connections Share Grid counts only solved groups (1/4, not 4/4)', () => {
  const text = storage.buildGameShareText('connections', 4, DATE, { status: 'lost', mistakes: 4, solved: 1 });
  assert.match(text, /1\/4 groups/);
  assert.doesNotMatch(text, /4\/4/);
});
test('Blurry share uses tries + par (unlimited guesses)', () => {
  assert.match(storage.buildGameShareText('blur', 4, DATE, { status: 'won', guesses: 9, max: 6 }), /9 guesses \(par 6\)/);
  assert.match(storage.buildGameShareText('blur', 4, DATE, { status: 'lost', guesses: 6, max: 6 }), /gave up after 6/);
});
test('Day # is consistent from the schedule start', () => {
  assert.equal(storage.dayNumberForDate('2026-12-24'), 1);
  assert.equal(storage.dayNumberForDate('2026-12-27'), 4);
  assert.equal(storage.dayNumberForDate('2028-12-31'), 739);
});
test('Gauntlet win = 4+ of 7, played = all 7 finished', () => {
  const mk = (wins) => Object.fromEntries(storage.GAME_KEYS ?? ['frame','blur','boxoffice','trivia','quote','connections','timeline'].map((k, i) => [k, { status: i < wins ? 'won' : 'lost' }]));
  assert.equal(storage.gauntletWins(mk(4)), 4);
  assert.equal(storage.gauntletComplete(mk(4)), true);
  assert.equal(storage.GAUNTLET_WIN_THRESHOLD, 4);
});

// ---------- API: daily payload shape / image variants ----------
test('daily payload: Day #4, Box Office present, no Zoom, no gross leak', async () => {
  const { status, body } = await call(`/api/daily?date=${DATE}`);
  assert.equal(status, 200);
  assert.equal(body.dayNumber, 4);
  assert.ok(body.boxoffice?.matchups?.length === 5);
  assert.equal(body.zoom, undefined);
  assert.ok(!JSON.stringify(body.boxoffice).match(/gross/i));
  assert.ok(body.frame.stateToken && body.blur.stateToken && body.triviaStateToken && body.quoteStateToken);
  assert.equal(body.blur.teamClue, 'Avengers');
});
test('image variants: blur is pre-blurred, dark Frame 1 is brightness-lifted', async () => {
  const { body } = await call(`/api/daily?date=${DATE}`);
  const variantOf = (url) => db.prepare('SELECT variant FROM image_proxy_tokens WHERE token = ?').get(url.split('/').pop())?.variant;
  assert.equal(variantOf(body.blur.imageUrl), 'blur');
  assert.equal(variantOf(body.frame.frame1Url), 'bright'); // Ant-Man night skyline, brightness 13.9
});
test('catalog: 99 characters with aliases incl. Kang', async () => {
  const { body } = await call('/api/catalog');
  assert.equal(body.characters.length, 99);
  assert.ok(body.characters.some((c) => c.name === 'Kang the Conqueror'));
  assert.ok(body.characters.find((c) => c.name === 'Scarlet Witch').aliases.includes('Wanda'));
});

// ---------- API: server validation ----------
test('trivia: invalid option index and off-day question rejected; repeat rejected', async () => {
  const { body: day } = await call(`/api/daily?date=${DATE}`);
  const q = day.trivia[0];
  let r = await post('/api/daily/guess', { game: 'trivia', date: DATE, questionId: q.id, optionIndex: 99, stateToken: day.triviaStateToken });
  assert.equal(r.status, 400);
  r = await post('/api/daily/guess', { game: 'trivia', date: DATE, questionId: 'trv-001', optionIndex: 0, stateToken: day.triviaStateToken });
  assert.equal(r.status, 400); // not in today's set (or not in round)
  r = await post('/api/daily/guess', { game: 'trivia', date: DATE, questionId: q.id, optionIndex: 0, stateToken: day.triviaStateToken });
  assert.equal(r.status, 200);
  assert.equal(typeof r.body.correctIndex, 'number');
  r = await post('/api/daily/guess', { game: 'trivia', date: DATE, questionId: q.id, optionIndex: 1, stateToken: r.body.stateToken });
  assert.equal(r.status, 409); // already answered
});
test('frame: spoofed wrongCount ignored, duplicate rejected, Frame 2 gated then side-cropped', async () => {
  const { body: day } = await call(`/api/daily?date=${DATE}`);
  let token = day.frame.stateToken;
  // Spoof attempt: claim 99 wrong to unlock Frame 2 early
  let r = await post('/api/daily/guess', { game: 'frame', date: DATE, movieId: 'thor-1', wrongCount: 99, stateToken: token });
  assert.equal(r.status, 200);
  assert.equal(r.body.frame2Url, undefined);
  token = r.body.stateToken;
  r = await post('/api/daily/guess', { game: 'frame', date: DATE, movieId: 'thor-1', stateToken: token });
  assert.equal(r.status, 409); // duplicate
  for (const id of ['hulk-2008', 'iron-man-1', 'cap-1', 'avengers-1']) {
    r = await post('/api/daily/guess', { game: 'frame', date: DATE, movieId: id, stateToken: token });
    assert.equal(r.status, 200, id);
    token = r.body.stateToken;
  }
  // 5 wrong: Frame 2 unlocks as side-crop variant, not clear
  assert.ok(r.body.frame2Url);
  const variant = db.prepare('SELECT variant FROM image_proxy_tokens WHERE token = ?').get(r.body.frame2Url.split('/').pop())?.variant;
  assert.match(variant, /^frame2/);
  // Correct guess finishes and only then issues the clear frame
  r = await post('/api/daily/guess', { game: 'frame', date: DATE, movieId: 'ant-man-1', stateToken: token });
  assert.equal(r.body.correct, true);
  assert.ok(r.body.frame2ClearUrl);
  const clearVariant = db.prepare('SELECT variant FROM image_proxy_tokens WHERE token = ?').get(r.body.frame2ClearUrl.split('/').pop())?.variant;
  assert.equal(clearVariant, 'clear');
  // Finished token cannot be reused
  const reuse = await post('/api/daily/guess', { game: 'frame', date: DATE, movieId: 'thor-2', stateToken: r.body.stateToken });
  assert.equal(reuse.status, 409);
});
test('blur: unlimited guesses, give-up gated to 6 misses, clear image only on finish', async () => {
  const { body: day } = await call(`/api/daily?date=${DATE}`);
  let token = day.blur.stateToken;
  let r = await post('/api/daily/guess', { game: 'blur', date: DATE, giveUp: true, stateToken: token });
  assert.equal(r.status, 400);
  const wrong = ['thor', 'hulk', 'hawkeye', 'loki', 'thanos', 'groot', 'drax'];
  for (const id of wrong) {
    r = await post('/api/daily/guess', { game: 'blur', date: DATE, charId: id, stateToken: token });
    assert.equal(r.status, 200, id);
    assert.equal(r.body.finished, false, `${id} must not end the round (unlimited guesses)`);
    assert.equal(r.body.clearImageUrl, undefined);
    token = r.body.stateToken;
  }
  r = await post('/api/daily/guess', { game: 'blur', date: DATE, charId: 'iron-man', stateToken: token });
  assert.equal(r.body.correct, true);
  assert.equal(r.body.finished, true);
  assert.ok(r.body.clearImageUrl);
});
test('box office: invalid choice rejected, grosses revealed only after pick', async () => {
  const { body: day } = await call(`/api/daily?date=${DATE}`);
  let r = await post('/api/daily/guess', { game: 'boxoffice', date: DATE, choice: 7, stateToken: day.boxoffice.stateToken });
  assert.equal(r.status, 400);
  r = await post('/api/daily/guess', { game: 'boxoffice', date: DATE, choice: 0, stateToken: day.boxoffice.stateToken });
  assert.equal(r.status, 200);
  assert.equal(r.body.grosses.length, 2);
});
test('old Zoom endpoints are gone (410)', async () => {
  assert.equal((await call('/api/unlimited/new?game=zoom')).status, 410);
  assert.equal((await post('/api/daily/guess', { game: 'zoom', date: DATE, stateToken: 'x' })).status, 410);
  assert.equal((await post('/api/unlimited/guess', { game: 'zoom', stateToken: 'x' })).status, 410);
});
test('connections: repeat group costs no mistake; double-submit cannot burn two', async () => {
  const { body: day } = await call(`/api/daily?date=${DATE}`);
  const tiles = day.connections.tiles.slice(0, 4);
  let r = await post('/api/daily/guess', { game: 'connections', date: DATE, items: tiles, stateToken: day.connections.stateToken });
  assert.equal(r.status, 200);
  const mistakesAfterFirst = r.body.match ? 0 : r.body.mistakes;
  // Rapid double-submit with the SAME (stale) token and same tiles
  const dup = await post('/api/daily/guess', { game: 'connections', date: DATE, items: tiles, stateToken: day.connections.stateToken });
  assert.ok(dup.body.match || dup.body.mistakes <= Math.max(1, mistakesAfterFirst), 'second submit must not add a second mistake');
  // Repeat with the fresh token: alreadyTried, no mistake
  if (!r.body.match) {
    const again = await post('/api/daily/guess', { game: 'connections', date: DATE, items: tiles, stateToken: r.body.stateToken });
    assert.equal(again.body.alreadyTried, true);
  }
  // Invalid tiles rejected
  const bad = await post('/api/daily/guess', { game: 'connections', date: DATE, items: ['Nope', 'Nada', 'Zip', 'Zilch'], stateToken: r.body.stateToken });
  assert.equal(bad.status, 400);
});
test('timeline: spoofed attempt count ignored, invalid order rejected', async () => {
  const { body: day } = await call(`/api/daily?date=${DATE}`);
  const order = day.timeline.events.map((e) => e.id);
  let r = await post('/api/daily/guess', { game: 'timeline', date: DATE, order: ['x', 'y', 'z', 'a', 'b'], stateToken: day.timeline.stateToken });
  assert.equal(r.status, 400);
  r = await post('/api/daily/guess', { game: 'timeline', date: DATE, order, attempt: 99, stateToken: day.timeline.stateToken });
  assert.equal(r.status, 200);
  assert.equal(r.body.attempt, 1);
});

// ---------- API: unlimited isolation ----------
test('Unlimited Frame shuffles the entire eligible title deck and rotates starting scenes', async () => {
  const dailyId=db.prepare('SELECT frame_movie_id FROM daily_schedule WHERE puzzle_date=?').get(DATE).frame_movie_id;
  const movies=db.prepare('SELECT * FROM content_movies WHERE active=1 AND id != ?').all(dailyId);
  const extras=db.prepare('SELECT * FROM content_frame_scenes WHERE active=1').all();
  assert.ok(extras.length>=40,'expanded pool should contain dozens of extra vetted scenes');
  const broken='https://www.doblu.com/wp-content/uploads/2017/02/doctorstrange11903.jpg';
  const options=movie=>{
    const keys=new Set();
    return [{url:movie.frame1_url,hint:movie.frame1_hint,crop:!!movie.frame1_contains_title_character},{url:movie.frame2_url,hint:movie.frame2_hint,crop:movie.frame2_contains_title_character!==0},...extras.filter(e=>e.movie_id===movie.id).map(e=>({url:e.image_url,hint:e.hint,crop:false}))]
      .filter(e=>e.url&&e.url!==broken&&!sceneAudit.UNLIMITED_FRAME_QUARANTINE.has(e.url)&&!keys.has(e.url)&&(keys.add(e.url),true));
  };
  const eligible=movies.map(m=>({row:m,scenes:options(m)})).filter(e=>e.scenes.length>=2&&e.scenes.some(s=>!s.crop));
  const proxy=url=>db.prepare('SELECT source_url,variant FROM image_proxy_tokens WHERE token=?').get(url.split('/').pop());
  assert.ok(eligible.length>=50);
  assert.ok(sceneAudit.UNLIMITED_FRAME_QUARANTINE.size>=10);
  assert.ok(eligible.every(e=>e.scenes.every(s=>!sceneAudit.UNLIMITED_FRAME_QUARANTINE.has(s.url))));
  let previous='', lastTitle='', fourScenes=false, twoScenes=false;const firstCycle=new Map();
  for(let cycle=0;cycle<2;cycle++){
    const seen=new Set();
    for(let i=0;i<eligible.length;i++){
      const {status,body}=await call(`/api/unlimited/new?game=frame&date=${DATE}&exclude=${encodeURIComponent(previous)}`);
      assert.equal(status,200);
      assert.equal(body.framePoolSize,eligible.length);
      assert.equal(body.framePoolPosition,i+1);
      assert.equal(body.bonusAfterWrong,2);
      assert.ok(body.stateToken.length<1800,'deck and scene IDs remain compact');
      assert.equal(body.answer,undefined);
      const source=proxy(body.frame1Url).source_url;
      const entry=eligible.find(e=>e.scenes.some(scene=>scene.url===source));
      assert.ok(entry,'each frame belongs to a curated title');
      const {row,scenes}=entry;
      const first= scenes.find(scene=>scene.url===source);
      assert.equal(first.crop,false,'do not start with a hero giveaway');
      assert.equal(body.frameCount,Math.min(4,scenes.length));
      assert.notEqual(row.id,dailyId);assert.notEqual(row.id,lastTitle);
      assert.ok(!seen.has(row.id),`${row.id} repeated before deck exhausted`);
      seen.add(row.id);lastTitle=row.id;previous=body.stateToken;
      if(cycle===0)firstCycle.set(row.id,source);
      else if(scenes.filter(s=>!s.crop).length>1)assert.notEqual(source,firstCycle.get(row.id),'rotate starting scene next cycle');
      if((body.frameCount===4&&!fourScenes)||(body.frameCount===2&&!twoScenes)){
        const displayed=new Set([source]);let token=body.stateToken,guess;
        const wrongs=eligible.filter(m=>m.row.id!==row.id).slice(0,7);
        for(let n=1;n<=7;n++){
          guess=await post('/api/unlimited/guess',{game:'frame',movieId:wrongs[n-1].row.id,stateToken:token,wrongCount:99});
          assert.equal(guess.status,200);
          token=guess.body.stateToken;
          const expected=Math.min(body.frameCount-1,Math.floor(n/2));
          assert.equal(guess.body.frameClues.length,expected);
          for(const clue of guess.body.frameClues){
            const p=proxy(clue.url),match=scenes.find(s=>s.url===p.source_url);
            assert.ok(match);assert.notEqual(p.source_url,source);
            if(n>=3)assert.equal(clue.hint,match.hint);
            if(match.crop&&n<7)assert.match(p.variant,/^frame2/);
            displayed.add(p.source_url);
          }
          assert.equal(displayed.size,1+expected);
          assert.equal(guess.body.frame1Hint,n>=3?first.hint:undefined);
          assert.equal(guess.body.finished,n===7);
          if(n<7)assert.equal(guess.body.answer,undefined);
          else assert.equal(guess.body.answer.id,row.id);
        }
        previous=guess.body.stateToken;
        if(body.frameCount===4)fourScenes=true;else twoScenes=true;
      }
    }
    assert.equal(seen.size,eligible.length);
  }
  assert.ok(fourScenes&&twoScenes,'verify both multi-clue and two-scene titles');
});
test('unlimited never serves today\'s Daily trivia/quotes/box-office pairs', async () => {
  const { body: day } = await call(`/api/daily?date=${DATE}`);
  const dailyTrivia = new Set(day.trivia.map((q) => q.id));
  const dailyQuotes = new Set(day.quotes.map((q) => q.id));
  const dailyPairs = new Set(day.boxoffice.matchups.map((m) => [m.a.id, m.b.id].sort().join('|')));
  for (let i = 0; i < 3; i++) {
    const t = await call(`/api/unlimited/new?game=trivia&date=${DATE}`);
    assert.ok(t.body.questions.every((q) => !dailyTrivia.has(q.id)));
    const q = await call(`/api/unlimited/new?game=quote&date=${DATE}`);
    assert.ok(q.body.quotes.every((x) => !dailyQuotes.has(x.id)));
    const b = await call(`/api/unlimited/new?game=boxoffice&date=${DATE}`);
    assert.ok(b.body.matchups.every((m) => !dailyPairs.has([m.a.id, m.b.id].sort().join('|'))));
    assert.equal(new Set(b.body.matchups.flatMap((m) => [m.a.id, m.b.id])).size, 10, 'no film repeated in a duel set');
  }
});
test('bonus games: new + guess validation', async () => {
  for (const game of ['whosaid', 'emoji', 'casting']) {
    const { status, body } = await call(`/api/bonus/new?game=${game}`);
    assert.equal(status, 200, game);
    assert.equal(body.items.length, 5);
    assert.ok(body.items.every((it) => it.options.length === 4 && new Set(it.options).size === 4));
    const bad = await post('/api/bonus/guess', { game, itemId: body.items[0].id, optionIndex: 9, stateToken: body.stateToken });
    assert.equal(bad.status, 400);
    const ok = await post('/api/bonus/guess', { game, itemId: body.items[0].id, optionIndex: 0, stateToken: body.stateToken });
    assert.equal(ok.status, 200);
    assert.ok(ok.body.detail.length > 0);
  }
});

// ---------- API: routes / sitemap / archive / auth ----------
test('sitemap.xml is XML, robots points to it, unknown routes 404', async () => {
  const sm = await call('/sitemap.xml');
  assert.equal(sm.status, 200);
  assert.match(sm.headers.get('content-type'), /xml/);
  assert.match(sm.body, /<urlset/);
  assert.match(sm.body, /\/daily\/boxoffice/);
  assert.match(sm.body, /\/archive\/2026-12-27/);
  const robots = await call('/robots.txt');
  assert.match(robots.body, /Sitemap: .*\/sitemap\.xml/);
  assert.equal((await call('/past')).status, 404);
  assert.equal((await call('/history')).status, 404);
  assert.equal((await call('/nope.xml')).status, 404);
});
test('archive day loads; future day locked', async () => {
  assert.equal((await call('/api/daily?date=2026-12-24')).body.dayNumber, 1);
  assert.equal((await call('/api/daily?date=2999-01-01')).status, 403);
});
test('auth: empty signup error, wrong password error, signup+login work', async () => {
  assert.equal((await post('/api/auth/signup', { username: '', password: '' })).status, 400);
  const su = await post('/api/auth/signup', { username: 'TestHero', password: 'password123' });
  assert.equal(su.status, 201);
  const cookie = su.headers.get('set-cookie');
  assert.ok(cookie);
  assert.equal((await post('/api/auth/login', { username: 'TestHero', password: 'wrong-password' })).status, 401);
  assert.equal((await post('/api/auth/login', { username: 'TestHero', password: 'password123' })).status, 200);
  // Archive completion records progress but does not move streaks
  const done = await post('/api/daily/complete',
    { date: '2026-12-24', game: 'frame', status: 'won', score: 3, maxScore: 7, state: { guesses: [] } },
    { Cookie: cookie.split(';')[0] });
  assert.equal(done.status, 200);
  assert.deepEqual(done.body.streaks, {});
});
test('health counts include box office films', async () => {
  const { body } = await call('/api/health');
  assert.equal(body.ok, true);
  assert.ok(body.counts.boxOfficeFilms >= 40);
  assert.equal(body.counts.scheduleDays, 739);
});
