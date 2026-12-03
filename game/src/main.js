// main.js — boot, input, game loop, screen wiring, championship flow,
// and the deterministic ?shot= mode used for the entry screenshots.
import { TRACKS, CARS, MODES, carById, trackById, clamp } from './data.js';
import { Renderer } from './render.js';
import { Race, Championship, loadSave, storeSave } from './race.js';
import { UI } from './ui.js';
import { AudioEngine } from './audio.js';

const canvas = document.getElementById('game');
const minimap = document.getElementById('minimap');
const renderer = new Renderer(canvas, minimap);
const audio = new AudioEngine();
const save = loadSave();

let race = null;
let champ = null;
let paused = false;
let resultsShown = false;
let lastT = performance.now();
let clock = 0;

const keys = { up: false, down: false, left: false, right: false, drift: false, nitro: false };

const ui = new UI({
  save,
  onMode: (modeId) => {
    ui.selectedMode = modeId;
    audio.ensure(); audio.click();
    if (modeId === 'championship') {
      champ = new Championship(save, ui.selectedCar, save.upgrades);
      ui.champ = champ;
      ui.buildCars();
    } else {
      champ = null;
      ui.champ = null;
      ui.buildTracks();
    }
  },
  onTrack: (track) => {
    ui.selectedTrack = track;
    audio.click();
    ui.buildCars();
  },
  onCar: (car) => {
    ui.selectedCar = car;
    audio.click();
    if (ui.selectedMode === 'championship') {
      startRace('championship', champ.currentTrack(), car);
    } else {
      startRace(ui.selectedMode, ui.selectedTrack, car);
    }
  },
  onBuy: (upgrade, cost) => {
    save.credits -= cost;
    save.upgrades[upgrade.id] = (save.upgrades[upgrade.id] || 0) + 1;
    storeSave(save);
    audio.click();
    ui.buildGarage();
  },
  onNext: () => {},
  onRetry: () => {},
  onQuit: () => {},
  onResume: () => {},
  onRestart: () => {},
  onGarage: () => {},
  onHelp: () => {},
  onTitle: () => {},
  onMute: () => {},
});

function startRace(mode, trackDef, carDef, opts = {}) {
  const seed = opts.seed || (1000 + Math.floor(Math.random() * 9000));
  race = new Race({
    mode,
    trackDef,
    carDef,
    upgrades: save.upgrades,
    save,
    seed,
    autopilot: !!opts.autopilot,
    pack: !!opts.pack,
    onEvent: (kind, data) => {
      if (kind === 'beep') audio.countdownTick(data === 0);
      else if (kind === 'go') audio.startMusic();
      else if (kind === 'finish') audio.fanfare();
      else if (kind === 'overtake') audio.overtake();
      else if (kind === 'shake') renderer.shake(data);
    },
  });
  resultsShown = false;
  paused = false;
  renderer.prepareTrack(race.track);
  renderer.camX = race.player.x;
  renderer.camY = race.player.y;
  audio.ensure();
  ui.showHud();
  window.__senja = { race, mode, track: trackDef.id, car: carDef.id };
}

// ---- wire static buttons ----
document.querySelectorAll('.mode-btn').forEach((b) => {
  b.addEventListener('click', () => ui.hooks.onMode(b.dataset.mode));
});
document.querySelectorAll('[data-back]').forEach((b) => {
  b.addEventListener('click', () => {
    audio.click();
    if (b.dataset.back === 'title') ui.buildTitle();
    else if (b.dataset.back === 'tracks') ui.buildTracks();
  });
});
document.getElementById('btn-garage').addEventListener('click', () => { audio.ensure(); audio.click(); ui.buildGarage(); });
document.getElementById('btn-help').addEventListener('click', () => { audio.click(); ui.show('screen-help'); });
document.getElementById('btn-mute').addEventListener('click', () => {
  audio.ensure();
  audio.setMuted(!audio.muted);
  ui.setMuted(audio.muted);
});
document.getElementById('btn-next').addEventListener('click', () => {
  audio.click();
  if (champ && champ.isDone()) { ui.showStandings(champ, true); return; }
  if (champ) { ui.champ = champ; startRace('championship', champ.currentTrack(), ui.selectedCar); }
});
document.getElementById('btn-standings').addEventListener('click', () => { audio.click(); ui.showStandings(champ, false); });
document.getElementById('btn-standings-next').addEventListener('click', () => {
  audio.click();
  if (!champ || champ.isDone()) { champ = null; ui.champ = null; ui.buildTitle(); return; }
  startRace('championship', champ.currentTrack(), ui.selectedCar);
});
document.getElementById('btn-retry').addEventListener('click', () => {
  audio.click();
  const mode = race ? race.mode : 'championship';
  const track = race ? race.trackDef : ui.selectedTrack;
  startRace(mode, track, ui.selectedCar);
});
document.getElementById('btn-title').addEventListener('click', () => { audio.click(); race = null; champ = null; ui.buildTitle(); });
document.getElementById('btn-resume').addEventListener('click', () => { audio.click(); togglePause(false); });
document.getElementById('btn-restart').addEventListener('click', () => {
  audio.click();
  togglePause(false);
  startRace(race.mode, race.trackDef, ui.selectedCar);
});
document.getElementById('btn-quit-pause').addEventListener('click', () => {
  audio.click();
  race = null; champ = null; paused = false; ui.buildTitle();
});

function togglePause(force) {
  if (!race || race.state === 'finished') return;
  paused = force !== undefined ? force : !paused;
  if (paused) ui.showPause();
  else ui.showHud();
}

// ---- keyboard ----
const KEYMAP = {
  ArrowUp: 'up', KeyW: 'up',
  ArrowDown: 'down', KeyS: 'down',
  ArrowLeft: 'left', KeyA: 'left',
  ArrowRight: 'right', KeyD: 'right',
  ShiftLeft: 'drift', ShiftRight: 'drift',
  Space: 'nitro',
};
window.addEventListener('keydown', (e) => {
  audio.ensure();
  const k = KEYMAP[e.code];
  if (k) { keys[k] = true; e.preventDefault(); }
  if (e.code === 'KeyR' && race && race.state === 'racing') race.resetPlayer();
  if ((e.code === 'KeyP' || e.code === 'Escape') && race) togglePause();
  if (e.code === 'KeyM') {
    audio.setMuted(!audio.muted);
    ui.setMuted(audio.muted);
  }
});
window.addEventListener('keyup', (e) => {
  const k = KEYMAP[e.code];
  if (k) keys[k] = false;
});
window.addEventListener('pointerdown', () => audio.ensure(), { once: true });
window.addEventListener('blur', () => { if (race && race.state === 'racing' && !paused) togglePause(true); });

// ---- main loop ----
function frame(now) {
  requestAnimationFrame(frame);
  const dt = clamp((now - lastT) / 1000, 0, 1 / 20);
  lastT = now;
  clock += dt;
  if (race && !paused) {
    race.step(dt, keys);
    const p = race.player;
    audio.update(clamp(Math.abs(p.speed) / 68, 0, 1), p.drifting, race.state === 'racing');
    renderer.render(race, dt, clock);
    ui.updateHud(race);
    if (race.state === 'finished' && !resultsShown) {
      resultsShown = true;
      const r = race;
      const c = champ;
      setTimeout(() => {
        if (c && r.mode === 'championship') {
          c.applyRaceResult(r);
          ui.showResults(r, c);
        } else {
          ui.showResults(r, null);
        }
      }, 900);
    }
  }
}

// ---- deterministic screenshot mode: ?shot=cover|play|race|end ----
const params = new URLSearchParams(location.search);
const shot = params.get('shot');
// ---- attract mode: ?attract=1 auto-plays a demo race (arcade attract screen) ----
const attract = params.get('attract');
if (attract) {
  startRace('championship', trackById('pantai'), carById('garuda'), { seed: 42, autopilot: true });
  window.__senjaReady = true;
} else if (shot) {
  const SHOTS = {
    // cover: mountain rain, mid-pack fight through the hairpins
    cover: { mode: 'championship', track: 'gunung', car: 'badak', seed: 5, ff: 55 },
    // dusk beach, drifting through the chicane
    play: { mode: 'championship', track: 'pantai', car: 'garuda', seed: 11, ff: 30 },
    // night harbour, headlights + walls
    race: { mode: 'championship', track: 'pelabuhan', car: 'elang', seed: 7, ff: 42 },
    // full race to the flag, then the results table
    end: { mode: 'championship', track: 'sawah', car: 'komodo', seed: 3, ff: 9999 },
  };
  const cfg = SHOTS[shot];
  if (cfg) {
    champ = null;
    startRace(cfg.mode, trackById(cfg.track), carById(cfg.car), { seed: cfg.seed, autopilot: true, pack: true });
    // fast-forward the simulation in fixed steps (no rendering) into mid-race
    let sim = 0;
    const stepDt = 1 / 60;
    while (sim < cfg.ff && race.state !== 'finished') {
      race.step(stepDt, keys);
      sim += stepDt;
      if (sim > 400) break;
    }
    // race shots: keep simulating until the player is entering a corner, so the
    // frame shows a curve with kerbs and rivals instead of an empty straight
    if (shot !== 'end' && race.state === 'racing') {
      let extra = 0;
      while (extra < 18 && Math.abs(race.track.curvatureAt(race.player.s + 42)) < 0.012) {
        race.step(stepDt, keys);
        extra += stepDt;
        sim += stepDt;
      }
    }
    if (shot === 'end' && race.state !== 'finished') race.finishRace();
    if (shot === 'end') {
      ui.showResults(race, null);
    }
    window.__senjaReady = true;
    window.__senja.shot = shot;
    window.__senja.simSeconds = sim;
  }
} else {
  ui.buildTitle();
}
requestAnimationFrame(frame);
