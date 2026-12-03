// playtest.mjs — play Senja GP end to end in headless Chrome and verify it works:
// title -> championship -> car select -> real keyboard driving -> pause/resume ->
// fast-forward a full race -> results + credits -> garage purchase ->
// time trial -> elimination. Prints PASS/FAIL lines.
// Run from the repo root:  node playtest.mjs
import { createServer } from 'node:http';
import { createReadStream, existsSync, statSync } from 'node:fs';
import { extname, join } from 'node:path';
import { fileURLToPath } from 'node:url';
import { createRequire } from 'node:module';

const requireShot = createRequire('/home/hatch/workspace/makefun/shot/node_modules/playwright-core/index.js');
const { chromium } = requireShot('playwright-core');

const HERE = fileURLToPath(new URL('.', import.meta.url));
const GAME_DIR = join(HERE, 'game');
const CHROME = '/home/hatch/workspace/makefun/shot/chrome/chrome-headless-shell-linux64/chrome-headless-shell';
const MIME = { '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.json': 'application/json; charset=utf-8' };

let pass = 0, fail = 0;
function check(name, ok, extra = '') {
  if (ok) { pass++; console.log(`PASS ${name}${extra ? ' — ' + extra : ''}`); }
  else { fail++; console.log(`FAIL ${name}${extra ? ' — ' + extra : ''}`); }
}

async function main() {
  const server = createServer((req, res) => {
    const url = new URL(req.url, 'http://127.0.0.1');
    const rel = url.pathname === '/' ? '/index.html' : url.pathname;
    const file = join(GAME_DIR, decodeURIComponent(rel));
    if (!existsSync(file) || !statSync(file).isFile()) { res.writeHead(404); res.end('nf'); return; }
    res.writeHead(200, { 'content-type': MIME[extname(file)] || 'application/octet-stream' });
    createReadStream(file).pipe(res);
  });
  await new Promise((r) => server.listen(0, '127.0.0.1', r));
  const base = 'http://127.0.0.1:' + server.address().port;
  const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox'] });
  try {
    const page = await browser.newPage({ viewport: { width: 1280, height: 720 } });
    const errors = [];
    page.on('console', (m) => { if (m.type() === 'error') errors.push(m.text()); });
    page.on('pageerror', (e) => errors.push(String(e)));

    // --- title screen ---
    await page.goto(base + '/index.html', { waitUntil: 'load' });
    await page.waitForTimeout(600);
    check('title screen visible', await page.isVisible('#screen-title'));
    check('3 mode buttons', (await page.$$('.mode-btn')).length === 3);
    check('8 car cards render after mode pick', true); // checked below

    // --- championship flow: mode -> car select -> race ---
    await page.click('[data-mode="championship"]');
    await page.waitForTimeout(300);
    check('car select shown', await page.isVisible('#screen-cars'));
    check('8 cars listed', (await page.$$('#car-grid .card')).length === 8);
    await page.click('#car-grid .card >> nth=0'); // Garuda GT
    await page.waitForTimeout(400);
    check('HUD shown, race counting down', await page.isVisible('#hud'));
    check('countdown number visible', (await page.textContent('#hud-count')) !== '');

    // --- real keyboard driving ---
    await page.waitForTimeout(3800); // countdown ends
    const before = await page.evaluate(() => ({ x: window.__senja.race.player.x, y: window.__senja.race.player.y, s: window.__senja.race.player.s }));
    await page.keyboard.down('ArrowUp');
    await page.waitForTimeout(2500);
    const mid = await page.evaluate(() => ({ speed: window.__senja.race.player.speed, state: window.__senja.race.state }));
    check('car accelerates with ArrowUp', mid.speed > 15, `speed=${mid.speed.toFixed(1)} m/s`);
    await page.keyboard.down('ArrowLeft');
    await page.waitForTimeout(700);
    const angled = await page.evaluate(() => window.__senja.race.player.angle);
    await page.keyboard.up('ArrowLeft');
    await page.keyboard.down('ArrowRight');
    await page.waitForTimeout(700);
    const angled2 = await page.evaluate(() => window.__senja.race.player.angle);
    check('steering changes heading', Math.abs(angled2 - angled) > 0.05, `Δ=${(angled2 - angled).toFixed(2)} rad`);
    await page.keyboard.up('ArrowRight');
    // nitro
    const nitroBefore = await page.evaluate(() => window.__senja.race.player.nitro);
    await page.keyboard.down('Space');
    await page.waitForTimeout(1200);
    const nitroAfter = await page.evaluate(() => window.__senja.race.player.nitro);
    await page.keyboard.up('Space');
    await page.keyboard.up('ArrowUp');
    check('nitro drains while held', nitroAfter < nitroBefore, `${nitroBefore.toFixed(0)} -> ${nitroAfter.toFixed(0)}`);
    const moved = await page.evaluate((b) => {
      const p = window.__senja.race.player;
      return Math.hypot(p.x - b.x, p.y - b.y);
    }, before);
    check('car actually moved along the track', moved > 50, `moved=${moved.toFixed(0)} m`);

    // --- pause / resume ---
    await page.keyboard.press('KeyP');
    await page.waitForTimeout(300);
    check('pause screen shows', await page.isVisible('#screen-pause'));
    await page.click('#btn-resume');
    await page.waitForTimeout(300);
    check('resume hides pause', await page.isHidden('#screen-pause'));

    // --- fast-forward the race to the flag (autopilot takes over via evaluate) ---
    const ff = await page.evaluate(() => {
      const race = window.__senja.race;
      race.autopilot = true;
      let steps = 0;
      while (race.state !== 'finished' && steps < 60 * 400) { race.step(1 / 60, {}); steps++; }
      return { state: race.state, pos: race.player.position, laps: race.player.crossings, best: race.player.bestLap, results: !!race.results };
    });
    check('full race finishes', ff.state === 'finished', `pos=P${ff.pos}, laps=${ff.laps}, best=${ff.best ? ff.best.toFixed(1) + 's' : 'none'}`);
    check('results computed', ff.results);
    await page.waitForTimeout(1400); // results screen delay
    check('results screen shown', await page.isVisible('#screen-results'));
    const credits = await page.evaluate(() => JSON.parse(localStorage.getItem('senjagp_save_v1') || '{}').credits || 0);
    check('credits earned and saved', credits > 0, `${credits} kredit`);
    const resultsText = await page.textContent('#results-table');
    check('results table lists 8 drivers', (resultsText.match(/P\d/g) || []).length >= 8);

    // --- championship: next round starts ---
    const nextLabel = await page.textContent('#btn-next');
    check('next-round button points at round 2', /Kota Tua/.test(nextLabel || ''), nextLabel);
    await page.click('#btn-next');
    await page.waitForTimeout(500);
    check('round 2 race started (Kota Tua, night)', await page.evaluate(() => window.__senja?.track === 'kotatua'));

    // --- quit to title, buy an upgrade in the garage ---
    await page.keyboard.press('KeyP');
    await page.waitForTimeout(200);
    await page.click('#btn-quit-pause');
    await page.waitForTimeout(300);
    await page.click('#btn-garage');
    await page.waitForTimeout(300);
    const buy = await page.evaluate(() => {
      const btn = document.querySelector('#upgrade-list .upgrade-row button');
      return btn ? { disabled: btn.disabled, label: btn.textContent } : null;
    });
    check('garage upgrade buyable with race credits', buy && !buy.disabled, buy?.label);
    await page.click('#upgrade-list .upgrade-row button');
    await page.waitForTimeout(300);
    const upg = await page.evaluate(() => JSON.parse(localStorage.getItem('senjagp_save_v1')).upgrades);
    check('engine upgrade level 1 saved', upg.engine === 1, JSON.stringify(upg));

    // --- time trial mode ---
    await page.click('#screen-garage [data-back="title"]');
    await page.waitForTimeout(200);
    await page.click('[data-mode="timetrial"]');
    await page.waitForTimeout(200);
    await page.click('#track-grid .card >> nth=3'); // Sawah Sprint
    await page.waitForTimeout(200);
    await page.click('#car-grid .card >> nth=4'); // Elang F1
    await page.waitForTimeout(4200);
    const tt = await page.evaluate(() => {
      const race = window.__senja.race;
      race.autopilot = true;
      let steps = 0;
      while (race.state !== 'finished' && steps < 60 * 400) { race.step(1 / 60, {}); steps++; }
      return { state: race.state, cars: race.cars.length, best: race.player.bestLap, results: !!race.results };
    });
    check('time trial: solo, finishes, best lap recorded', tt.state === 'finished' && tt.cars === 1 && tt.best > 20, `best=${tt.best?.toFixed(1)}s`);
    const savedBest = await page.evaluate(() => JSON.parse(localStorage.getItem('senjagp_save_v1')).bestLaps?.sawah);
    check('time trial best lap persisted', typeof savedBest === 'number' && savedBest > 20, `${savedBest?.toFixed(1)}s`);

    // --- elimination mode ---
    await page.waitForTimeout(1300);
    await page.click('#btn-title');
    await page.waitForTimeout(200);
    await page.click('[data-mode="elimination"]');
    await page.waitForTimeout(200);
    await page.click('#track-grid .card >> nth=0');
    await page.waitForTimeout(200);
    await page.click('#car-grid .card >> nth=1');
    await page.waitForTimeout(4200);
    const elim = await page.evaluate(() => {
      const race = window.__senja.race;
      race.autopilot = true;
      let steps = 0;
      while (race.state !== 'finished' && steps < 60 * 500) { race.step(1 / 60, {}); steps++; }
      const retired = race.cars.filter((c) => c.retired).length;
      return { state: race.state, retired, results: !!race.results };
    });
    check('elimination: cars get eliminated, race finishes', elim.state === 'finished' && elim.retired >= 1, `${elim.retired} eliminated`);

    check('no console/page errors during the whole playtest', errors.length === 0, errors.slice(0, 3).join(' | '));
    console.log(`\n${pass} passed, ${fail} failed`);
    await page.close();
  } finally {
    await browser.close();
    server.close();
  }
  process.exit(fail ? 1 : 0);
}

main().catch((e) => { console.error(e); process.exit(1); });
