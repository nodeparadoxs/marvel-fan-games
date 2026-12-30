// Local dev/test harness: runs the real Worker bundle against an in-memory
// D1 mock (node:sqlite, seeded from migrations/) and serves dist/ as ASSETS.
// Usage: npm run build && npm run dev:local   (http://localhost:8787)
import fs from 'node:fs';
import path from 'node:path';
import http from 'node:http';
import { execFileSync } from 'node:child_process';
import { DatabaseSync } from 'node:sqlite';
import { fileURLToPath } from 'node:url';

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export function bundleWorker(outfile = '/tmp/marvel-worker-bundle.mjs') {
  execFileSync(path.join(root, 'node_modules/.bin/esbuild'), [
    path.join(root, 'worker/index.ts'),
    '--bundle', '--format=esm', '--platform=neutral', `--outfile=${outfile}`,
  ], { stdio: 'inherit' });
  return outfile;
}

export function makeDb() {
  const db = new DatabaseSync(':memory:');
  for (const f of fs.readdirSync(path.join(root, 'migrations')).sort()) {
    db.exec(fs.readFileSync(path.join(root, 'migrations', f), 'utf8'));
  }
  return db;
}

function d1Mock(db) {
  return {
    prepare(sql) {
      let params = [];
      const stmt = {
        bind(...args) { params = args; return stmt; },
        async first() {
          const row = db.prepare(sql).get(...params);
          return row ?? null;
        },
        async all() {
          return { results: db.prepare(sql).all(...params) };
        },
        async run() {
          const info = db.prepare(sql).run(...params);
          return { meta: { changes: Number(info.changes || 0) } };
        },
      };
      return stmt;
    },
  };
}

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.txt': 'text/plain', '.xml': 'application/xml', '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.jpg': 'image/jpeg', '.ico': 'image/x-icon' };

export function makeEnv(db = makeDb()) {
  return {
    DB: d1Mock(db),
    ASSETS: {
      async fetch(request) {
        const url = new URL(request.url);
        let file = path.join(root, 'dist', url.pathname);
        if (!fs.existsSync(file) || fs.statSync(file).isDirectory()) {
          file = path.join(root, 'dist', 'index.html');
        }
        const body = fs.readFileSync(file);
        return new Response(body, { headers: { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' } });
      },
    },
  };
}

export function installCacheStub() {
  const store = new Map();
  globalThis.caches = {
    default: {
      async match(req) { const hit = store.get(req.url); return hit ? hit.clone() : undefined; },
      async put(req, res) { store.set(req.url, res.clone()); },
    },
  };
}

export async function loadWorker() {
  const outfile = bundleWorker(`/tmp/marvel-worker-${process.pid}.mjs`);
  const mod = await import(outfile);
  return mod.default;
}

export async function serve(port = 8787, db = makeDb()) {
  installCacheStub();
  const worker = await loadWorker();
  const env = makeEnv(db);
  const server = http.createServer(async (req, res) => {
    const chunks = [];
    for await (const c of req) chunks.push(c);
    const body = Buffer.concat(chunks);
    const request = new Request(`http://localhost:${port}${req.url}`, {
      method: req.method,
      headers: req.headers,
      body: ['GET', 'HEAD'].includes(req.method) ? undefined : body,
    });
    const response = await worker.fetch(request, env, { waitUntil: (p) => Promise.resolve(p).catch(() => {}) });
    res.writeHead(response.status, Object.fromEntries(response.headers.entries()));
    res.end(Buffer.from(await response.arrayBuffer()));
  });
  await new Promise((resolve) => server.listen(port, resolve));
  console.log(`Assemble Daily local preview: http://localhost:${port}/  (in-memory DB seeded from migrations; Ctrl+C to stop)`);
  return server;
}

if (import.meta.url === `file://${process.argv[1]}`) {
  serve(Number(process.env.PORT || 8787));
}
