// shots.mjs — render Senja GP's 4 screenshots with headless Chrome.
// Serves game/, opens each ?shot= view (a seeded race fast-forwarded into the
// action), waits for the sim to settle, and saves JPEGs to screenshots/.
// Run from the repo root:  node shots.mjs
// Uses playwright-core + chrome-headless-shell in ~/workspace/makefun/shot.
import { createServer } from 'node:http';
import { createReadStream, existsSync, mkdirSync, statSync } from 'node:fs';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const requireShot = createRequire('/home/hatch/workspace/makefun/shot/node_modules/playwright-core/index.js');
const { chromium } = requireShot('playwright-core');

const HERE = fileURLToPath(new URL('.', import.meta.url));
const GAME_DIR = join(HERE, 'game');
const SHOTS_DIR = join(HERE, 'screenshots');
const CHROME = '/home/hatch/workspace/makefun/shot/chrome/chrome-headless-shell-linux64/chrome-headless-shell';

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
};

// Cover first by name: night harbour fight, then dusk drift, mountain rain, results.
const VIEWS = [
  { file: '1-cover.jpg', path: '/index.html?shot=cover', note: 'Mountain rain hairpins: mid-pack fight, kerbs, HUD' },
  { file: '2-play.jpg', path: '/index.html?shot=play', note: 'Dusk beach: drifting the chicane, spray of smoke' },
  { file: '3-race.jpg', path: '/index.html?shot=race', note: 'Night harbour: headlights, walls, close racing' },
  { file: '4-end.jpg', path: '/index.html?shot=end', note: 'Results table after a full race at Sawah Sprint' },
];

function serveFile(res, filePath) {
  if (!existsSync(filePath) || !statSync(filePath).isFile()) {
    res.writeHead(404, { 'content-type': 'text/plain' });
    res.end('not found');
    return;
  }
  res.writeHead(200, { 'content-type': MIME[extname(filePath)] || 'application/octet-stream' });
  createReadStream(filePath).pipe(res);
}

async function main() {
  mkdirSync(SHOTS_DIR, { recursive: true });
  const server = createServer((req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    const rel = url.pathname === '/' ? '/index.html' : url.pathname;
    serveFile(res, join(GAME_DIR, decodeURIComponent(rel)));
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const port = server.address().port;
  const base = 'http://127.0.0.1:' + port;

  const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox'] });
  try {
    for (const view of VIEWS) {
      const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
      const errors = [];
      page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
      page.on('pageerror', (e) => errors.push(String(e)));
      await page.goto(base + view.path, { waitUntil: 'load' });
      await page.waitForFunction(() => window.__senjaReady === true, null, { timeout: 30000 });
      // let rain, smoke and the HUD settle for a few rendered frames
      await page.waitForTimeout(1800);
      const state = await page.evaluate(() => {
        const r = window.__senja?.race;
        return r ? {
          state: r.state, time: +r.time.toFixed(1),
          pos: r.player.position, lap: r.player.crossings,
          speedKmh: Math.round(Math.abs(r.player.speed) * 3.6),
          track: r.trackDef.name, mode: r.mode,
        } : null;
      });
      await page.screenshot({ path: join(SHOTS_DIR, view.file), type: 'jpeg', quality: 82 });
      const size = statSync(join(SHOTS_DIR, view.file)).size;
      console.log(`${view.file}  ${(size / 1024).toFixed(0)} KiB  ${JSON.stringify(state)}  errors=${errors.length}${errors.length ? ' :: ' + errors.slice(0, 3).join(' | ') : ''}  // ${view.note}`);
      await page.close();
    }
  } finally {
    await browser.close();
    server.close();
  }
}

main().catch((e) => { console.error(e); process.exit(1); });
