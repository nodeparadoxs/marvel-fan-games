
import fs from 'node:fs/promises';

const BAD_PATTERNS = [
  /watermark/i, /gettyimages/i, /getty-H/i, /shutterstock/i, /alamy/i, /istockphoto/i,
  /dreamstime/i, /123rf/i, /depositphotos/i, /stock/i, /image\.php/i,
  /\.gif(\?|$)/i, /\.svg(\?|$)/i, /poster/i, /boxart/i, /cover/i,
  /bluray-cover/i, /steelbook/i, /4ksteel/i, /logo/i, /merch/i, /funko/i, /toy/i,
  /lego/i, /cosplay/i, /fan-art/i, /fanart/i, /ebay/i, /etsy/i,
  /pinterest/i, /deviantart/i, /redbubble/i, /i\.ytimg\.com/i,
  /avforums\.com\/image\.php/i, /blu-ray\.com.*front/i, /thumb/i,
  /star-wars-guardians/i, /Josh-Brolin\.jpg/i, /scarlettjohan\.webp/i, /denim-deadpool/i,
  /Avengers-doomsday-doom/i, /avengers-doomsday-ant-man/i, /doomsday-resolves/i,
  /marvel-studios-just-doubled-down/i, /screenshot-2026-12/i, /321whv_ons_mas_mob/i
];

const PREFERRED_HOSTS = [
  'movie-screencaps.com', 'doblu.com', 'highdefdiscnews.com', 'highdefdigest.com',
  'slashfilm.com', 'colliderimages.com', 'srcdn.com', 'cbrimages.com',
  'moviewebimages.com', 'ign.com', 'ignimgs.com', 'engadget.com',
  'futurecdn.net', 'hearstapps.com', 'hollywoodreporter.com', 'variety.com',
  'indiewire.com', 'ew.com', 'empireonline.com', 'joblo.com', 'denofgeek.com',
  'polygon.com', 'vox-cdn.com', 'wikimedia.org', 'image.tmdb.org',
  'media-amazon.com', 'yimg.com', 'thedirect.com', 'gizmodo.com', 'syfy.com',
  'nerdist.com', 'looper.com', 'comicbook.com', 'cnet.com', 'screenrant.com',
  'cdn.marvel.com', 'screen-connections.com', 'superherohype.com', 'forbes.com',
  'deadline.com', 'brightspotcdn.com', 'flickdirect.com', 'b-cdn.net'
];

function getImageDims(buf) {
  if (buf.length > 24 && buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4E && buf[3] === 0x47) {
    return { fmt: 'png', w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) };
  }
  if (buf.length > 4 && buf[0] === 0xFF && buf[1] === 0xD8) {
    let i = 2;
    while (i < buf.length - 8) {
      if (buf[i] !== 0xFF) { i++; continue; }
      const marker = buf[i + 1];
      if (marker === 0xD8 || marker === 0xD9 || marker === 0x01 || (marker >= 0xD0 && marker <= 0xD7)) { i += 2; continue; }
      if (marker === 0xC0 || marker === 0xC1 || marker === 0xC2) {
        return { fmt: 'jpeg', h: buf.readUInt16BE(i + 5), w: buf.readUInt16BE(i + 7) };
      }
      const len = buf.readUInt16BE(i + 2);
      if (len < 2) break;
      i += 2 + len;
    }
    return { fmt: 'jpeg', w: 0, h: 0 };
  }
  if (buf.length > 30 && buf.toString('ascii', 0, 4) === 'RIFF' && buf.toString('ascii', 8, 12) === 'WEBP') {
    const chunk = buf.toString('ascii', 12, 16);
    if (chunk === 'VP8X') return { fmt: 'webp', w: 1 + buf.readUIntLE(24, 3), h: 1 + buf.readUIntLE(27, 3) };
    if (chunk === 'VP8 ') return { fmt: 'webp', w: buf.readUInt16LE(26) & 0x3fff, h: buf.readUInt16LE(28) & 0x3fff };
    if (chunk === 'VP8L') { const b = buf.readUInt32LE(21); return { fmt: 'webp', w: (b & 0x3fff) + 1, h: ((b >> 14) & 0x3fff) + 1 }; }
    return { fmt: 'webp', w: 0, h: 0 };
  }
  return null;
}

function scoreUrl(item, idx) {
  const url = item.url;
  let score = Math.max(0, 12 - idx); // favor newly prepended clean results
  if (BAD_PATTERNS.some(r => r.test(url))) return -999;
  if (/poster|cover|steelbook|box art|banner|logo|toy|funko|getty/i.test(item.title || '')) score -= 50;
  try {
    const host = new URL(url).hostname;
    if (PREFERRED_HOSTS.some(h => host.endsWith(h))) score += 20;
    if (host.includes('doblu.com') || host.includes('movie-screencaps.com') || host.includes('highdefdiscnews.com')) score += 20;
    if (host.includes('cdn.marvel.com')) score += 15;
  } catch { return -999; }
  return score;
}

async function checkImage(url, mode) {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 8000);
  try {
    const res = await fetch(url, {
      redirect: 'follow',
      signal: ctrl.signal,
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
        'Accept': 'image/avif,image/webp,image/apng,image/jpeg,image/png,image/*,*/*;q=0.8',
        'Referer': 'https://marvel-fan-games.stuff4rad.workers.dev/'
      }
    });
    if (!res.ok) return { ok: false, reason: 'http ' + res.status };
    const ct = res.headers.get('content-type') || '';
    if (!ct.startsWith('image/')) return { ok: false, reason: 'ct ' + ct };
    const buf = Buffer.from(await res.arrayBuffer());
    if (buf.length < (mode === 'movie' ? 14000 : 10000)) return { ok: false, reason: 'small ' + buf.length };
    if (buf.length > 5_000_000) return { ok: false, reason: 'huge ' + buf.length };
    const dims = getImageDims(buf);
    if (!dims) return { ok: false, reason: 'bad magic' };
    if (dims.w > 0 && dims.h > 0) {
      const ar = dims.w / dims.h;
      if (mode === 'movie' && (dims.w < 500 || ar < 1.25 || ar > 2.8)) return { ok: false, reason: 'dims' };
      if (mode === 'char' && (dims.w < 300 || dims.h < 250 || ar < 0.5 || ar > 2.2)) return { ok: false, reason: 'dims' };
    }
    return { ok: true, url, bytes: buf.length, ...dims };
  } catch (e) {
    return { ok: false, reason: String(e.name || e.message) };
  } finally {
    clearTimeout(timer);
  }
}

async function runPool(items, limit, fn) {
  let idx = 0;
  await Promise.all(Array.from({ length: limit }, async () => {
    while (idx < items.length) {
      const i = idx++;
      await fn(items[i], i);
    }
  }));
}

const movieCands = JSON.parse(await fs.readFile('/workspace/marvel-fan-games/data-build/movie-candidates.json', 'utf8'));
const charCands = JSON.parse(await fs.readFile('/workspace/marvel-fan-games/data-build/char-candidates.json', 'utf8'));

const globalUsed = new Set();
const movieVerified = {};
await runPool(Object.entries(movieCands), 8, async ([id, list]) => {
  const ranked = list.map((item, i) => ({ ...item, score: scoreUrl(item, i) })).filter(x => x.score > -100).sort((a, b) => b.score - a.score);
  const good = [];
  for (const item of ranked) {
    if (good.length >= 2) break;
    if (globalUsed.has(item.url)) continue;
    const r = await checkImage(item.url, 'movie');
    if (r.ok && !globalUsed.has(r.url)) {
      globalUsed.add(r.url);
      good.push({ url: r.url, w: r.w, h: r.h, fmt: r.fmt, bytes: r.bytes });
    }
  }
  movieVerified[id] = good;
});

const charVerified = {};
await runPool(Object.entries(charCands), 8, async ([id, list]) => {
  const ranked = list.map((item, i) => ({ ...item, score: scoreUrl(item, i) })).filter(x => x.score > -100).sort((a, b) => b.score - a.score);
  const good = [];
  for (const item of ranked) {
    if (good.length >= 1) break;
    if (globalUsed.has(item.url)) continue;
    const r = await checkImage(item.url, 'char');
    if (r.ok && !globalUsed.has(r.url)) {
      globalUsed.add(r.url);
      good.push({ url: r.url, w: r.w, h: r.h, fmt: r.fmt, bytes: r.bytes });
    }
  }
  charVerified[id] = good;
});

await fs.writeFile('/workspace/marvel-fan-games/data-build/movie-verified.json', JSON.stringify(movieVerified, null, 2));
await fs.writeFile('/workspace/marvel-fan-games/data-build/char-verified.json', JSON.stringify(charVerified, null, 2));

const mBad = Object.entries(movieVerified).filter(([,v]) => v.length < 2).map(([k,v]) => `${k}(${v.length})`);
const cBad = Object.entries(charVerified).filter(([,v]) => v.length < 1).map(([k]) => k);
console.log(`FINAL: ${Object.keys(movieVerified).length - mBad.length}/${Object.keys(movieVerified).length} movies with 2 unique verified frames. Incomplete: ${mBad.join(', ')}`);
console.log(`FINAL: ${Object.keys(charVerified).length - cBad.length}/${Object.keys(charVerified).length} chars with unique verified image. Missing: ${cBad.join(', ')}`);
console.log('Total unique verified URLs:', globalUsed.size);
