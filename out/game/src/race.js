// race.js — race state machine: countdown, laps, positions, finish, plus the three
// modes (championship / time trial / elimination), credits and saved records.
import { TRACKS, CARS, DRIVERS, POINTS_TABLE, carById, trackById, mulberry32, clamp, fmtTime } from './data.js';
import { Track } from './track.js';
import { makeCar, applyUpgrades, placeOnGrid, updateCarPhysics, collideCars, resetCarToTrack } from './physics.js';
import { makeAiState, aiInput, autopilotInput } from './ai.js';
import { Fx } from './render.js';

export const SINGLE_RACE_CREDITS = [300, 230, 180, 140, 110, 90, 70, 50];

export function loadSave() {
  try {
    const raw = localStorage.getItem('senjagp_save_v1');
    if (raw) return JSON.parse(raw);
  } catch (e) { /* storage unavailable: play with a fresh profile */ }
  return { credits: 0, upgrades: {}, bestLaps: {}, bestChamp: null, racesWon: 0 };
}

export function storeSave(save) {
  try { localStorage.setItem('senjagp_save_v1', JSON.stringify(save)); } catch (e) { /* ignore */ }
}

export class Race {
  constructor(config) {
    this.mode = config.mode;                    // 'championship' | 'timetrial' | 'elimination'
    this.trackDef = config.trackDef;
    this.track = new Track(config.trackDef, config.seed || 20261203);
    this.carDef = config.carDef;
    this.upgrades = config.upgrades || {};
    this.save = config.save;
    this.rng = mulberry32(config.seed || 20261203);
    this.totalLaps = config.mode === 'elimination' ? 7 : config.trackDef.laps;
    this.fx = new Fx();
    this.state = 'countdown';
    this.time = 0;
    this.countdownT = 3.0;
    this.lastBeep = 4;
    this.messages = [];
    this.results = null;
    this.wrongWayT = 0;
    this.wrongWay = false;
    this.autopilot = !!config.autopilot;
    this.pack = !!config.pack; // tight field for screenshots: rivals stay in frame
    this.onEvent = config.onEvent || (() => {});
    this.rain = config.trackDef.weather === 'rain';
    this.fog = config.trackDef.id === 'gunung';
    this.fastestLap = null;
    this.fastestLapDriver = null;

    // --- build the grid: player + 7 AI drivers ---
    this.cars = [];
    const playerCar = makeCar(this.carDef, { isPlayer: true, name: 'Kamu', number: 7 });
    applyUpgrades(playerCar, this.upgrades);
    this.player = playerCar;
    this.cars.push(playerCar);
    const aiCars = this.mode === 'timetrial' ? [] : DRIVERS.map((d, i) => {
      const def = carById(d.car);
      const c = makeCar(def, { name: d.name, number: i + 1, color: def.color, accent: def.accent });
      // pack mode (screenshots): tighten the field so rivals stay in frame
      const drv = config.pack ? { ...d, skill: 0.962 + this.rng() * 0.028 } : d;
      c.ai = makeAiState(drv, this.rng);
      return c;
    });
    for (const c of aiCars) this.cars.push(c);
    // grid order: player last, AI shuffled by seeded rng
    const grid = [this.player, ...aiCars];
    for (let i = grid.length - 1; i > 0; i--) {
      const j = Math.floor(this.rng() * (i + 1));
      if (i !== 0 && j !== 0) { const t = grid[i]; grid[i] = grid[j]; grid[j] = t; }
    }
    grid.forEach((car, i) => placeOnGrid(car, this.track, i, grid.length));
    this.cars.forEach((c) => { c.crossings = 0; c.lapStart = 0; });
    this.updatePositions();
  }

  toast(text, kind = 'info') {
    this.messages.push({ text, kind, t: this.time });
    if (this.messages.length > 5) this.messages.shift();
    this.onEvent('toast', { text, kind });
  }

  physicsCtx() {
    const fx = this.fx;
    return {
      rain: this.rain,
      spawnSmoke: (c) => fx.spawnSmoke(c),
      spawnDust: (c) => fx.spawnDust(c),
      spawnSparks: (c) => fx.spawnSparks(c),
      spawnNitroFlame: (c) => fx.spawnNitroFlame(c),
      spawnSkid: (c) => fx.spawnSkid(c),
      shake: (m) => this.onEvent('shake', m),
    };
  }

  playerInput(keys) {
    return {
      throttle: keys.up ? 1 : 0,
      brake: keys.down ? 1 : 0,
      steer: (keys.left ? -1 : 0) + (keys.right ? 1 : 0),
      drift: !!keys.drift,
      nitro: !!keys.nitro,
    };
  }

  step(dt, keys) {
    this.fx.update(dt);
    if (this.state === 'countdown') {
      const n = Math.ceil(this.countdownT);
      if (n !== this.lastBeep && n >= 1 && n <= 3) {
        this.lastBeep = n;
        this.onEvent('beep', n);
      }
      this.countdownT -= dt;
      if (this.countdownT <= 0) {
        this.state = 'racing';
        this.time = 0;
        this.cars.forEach((c) => { c.lapStart = 0; });
        this.onEvent('beep', 0);
        this.onEvent('go');
      }
      return;
    }
    if (this.state !== 'racing') return;
    this.time += dt;
    const ctx = this.physicsCtx();
    const raceView = { track: this.track, cars: this.cars, player: this.player, pack: this.pack };

    for (const car of this.cars) {
      if (car.retired || car.finished) continue;
      let input;
      if (car.isPlayer) {
        input = this.autopilot ? autopilotInput(car, raceView, dt) : this.playerInput(keys);
      } else {
        input = aiInput(car, car.ai, raceView, dt);
      }
      updateCarPhysics(car, input, dt, this.track, ctx);
      if (this.rain && Math.abs(car.speed) > 20 && Math.random() < dt * 6) this.fx.spawnSpray(car);
      this.checkCrossing(car);
    }
    collideCars(this.cars);
    this.updatePositions();
    this.checkWrongWay(dt);
    this.checkElimination();
    this.checkFinish();
  }

  checkCrossing(car) {
    const L = this.track.length;
    const prev = car.lastS;
    const now = car.s;
    car.lastS = now;
    if (prev > L * 0.75 && now < L * 0.25) {
      car.crossings++;
      const lapTime = this.time - car.lapStart;
      car.lapStart = this.time;
      // A lap under 20 s is a start-line artifact (cars jostling back and forth
      // over the line), never a real lap: ignore it for records.
      if (car.crossings >= 2 && lapTime > 20) {
        car.lastLap = lapTime;
        car.lapTimes.push(lapTime);
        if (!car.bestLap || lapTime < car.bestLap) car.bestLap = lapTime;
        if (!this.fastestLap || lapTime < this.fastestLap) {
          this.fastestLap = lapTime;
          this.fastestLapDriver = car.name;
        }
        if (car.isPlayer) {
          if (car.crossings === this.totalLaps) this.toast('PUTARAN TERAKHIR!', 'warn');
          else this.toast(`Putaran ${fmtTime(lapTime)}`, 'info');
        }
      }
    } else if (prev < L * 0.25 && now > L * 0.75) {
      car.crossings--;
      car.lapStart = this.time;
    }
    car.totalProgress = (car.crossings - 1) * L + car.s;
    if (car.crossings <= 0) car.totalProgress = car.s - L;
  }

  updatePositions() {
    const active = this.cars.filter((c) => !c.retired);
    const finished = active.filter((c) => c.finished).sort((a, b) => a.finishTime - b.finishTime);
    const racing = active.filter((c) => !c.finished).sort((a, b) => b.totalProgress - a.totalProgress);
    const ordered = [...finished, ...racing];
    const prevPos = this.player.position;
    ordered.forEach((c, i) => { c.position = i + 1; });
    if (this.state === 'racing' && this.player.position < prevPos) {
      this.toast(`Naik ke P${this.player.position}!`, 'good');
      this.onEvent('overtake');
    }
    // gap to the car ahead of the player
    const ahead = ordered[this.player.position - 2];
    this.gapAhead = ahead && !ahead.finished ? Math.max(0, ahead.totalProgress - this.player.totalProgress) / 62 : null;
    const behind = ordered[this.player.position];
    this.gapBehind = behind && !behind.finished ? Math.max(0, this.player.totalProgress - behind.totalProgress) / 62 : null;
  }

  checkWrongWay(dt) {
    const p = this.player;
    if (p.finished || p.retired) { this.wrongWay = false; return; }
    // moving backwards along the track while driving forward
    if (p.speed > 6 && p.totalProgress < (this._lastProgress ?? p.totalProgress) - 0.01) {
      this.wrongWayT += dt;
    } else {
      this.wrongWayT = Math.max(0, this.wrongWayT - dt * 2);
    }
    this._lastProgress = p.totalProgress;
    const ww = this.wrongWayT > 1.0;
    if (ww && !this.wrongWay) this.toast('SALAH ARAH! Putar balik!', 'warn');
    this.wrongWay = ww;
  }

  checkElimination() {
    if (this.mode !== 'elimination' || this.state !== 'racing') return;
    // after each completed lap by the leader, drop the last active car
    const leader = this.cars.filter((c) => !c.retired).sort((a, b) => b.totalProgress - a.totalProgress)[0];
    if (!leader) return;
    // leader crossings: 1 = start line, 2 = lap 1 done, ... 8 = lap 7 done
    const lapNow = leader.crossings;
    if (lapNow >= 2 && lapNow <= this.totalLaps + 1 && lapNow > (this._elimLap || 1)) {
      this._elimLap = lapNow;
      const active = this.cars.filter((c) => !c.retired && !c.finished);
      if (active.length > 1) {
        active.sort((a, b) => b.totalProgress - a.totalProgress);
        const last = active[active.length - 1];
        last.retired = true;
        last.eliminated = true;
        last.elimLap = lapNow;
        if (last.isPlayer) {
          this.toast('KAMU TERELIMINASI!', 'bad');
          this.finishRace();
        } else {
          this.toast(`${last.name} tereliminasi!`, 'info');
        }
        this.updatePositions();
      }
    }
  }

  checkFinish() {
    if (this.state !== 'racing') return;
    for (const car of this.cars) {
      if (!car.finished && !car.retired && car.crossings >= this.totalLaps + 1) {
        car.finished = true;
        car.finishTime = this.time;
        if (car.isPlayer) {
          this.toast('FINISH!', 'good');
          this.onEvent('finish');
        }
      }
    }
    const active = this.cars.filter((c) => !c.retired);
    if (this.mode === 'elimination') {
      if (active.length === 1 && !active[0].finished) {
        active[0].finished = true;
        active[0].finishTime = this.time;
      }
    }
    if (this.mode === 'timetrial') {
      if (this.player.finished) this.finishRace();
    } else if (active.every((c) => c.finished)) {
      this.finishRace();
    } else if (this.player.finished) {
      // player done: let the field finish, but cap the wait at 25 s
      if (this._playerFinishT == null) this._playerFinishT = this.time;
      if (this.time - this._playerFinishT > 25) {
        for (const c of active) if (!c.finished) { c.finished = true; c.finishTime = this.time + 30 + c.position; }
        this.finishRace();
      }
    }
  }

  finishRace() {
    if (this.state === 'finished') return;
    this.state = 'finished';
    this.updatePositions();
    const order = [...this.cars].sort((a, b) => {
      if (a.retired && !b.retired) return 1;
      if (!a.retired && b.retired) return -1;
      return a.position - b.position;
    });
    const pPos = this.player.position;
    let credits = 0;
    if (this.mode === 'timetrial') {
      const beatPar = this.player.bestLap && this.player.bestLap < this.trackDef.par;
      credits = beatPar ? 200 : 60;
      if (this.player.bestLap) {
        const prev = this.save.bestLaps[this.trackDef.id];
        if (!prev || this.player.bestLap < prev) {
          this.save.bestLaps[this.trackDef.id] = this.player.bestLap;
          credits += 100;
          this._newRecord = true;
        }
      }
    } else if (this.mode === 'elimination') {
      credits = pPos === 1 ? 400 : 80 + (8 - pPos) * 30;
    } else {
      credits = SINGLE_RACE_CREDITS[pPos - 1] || 50;
      if (this.fastestLapDriver === 'Kamu') credits += 30;
    }
    if (pPos === 1) this.save.racesWon = (this.save.racesWon || 0) + 1;
    this.save.credits = (this.save.credits || 0) + credits;
    storeSave(this.save);
    this.results = {
      order: order.map((c) => ({
        name: c.name, number: c.number, color: c.color,
        position: c.position, bestLap: c.bestLap, finishTime: c.finishTime,
        retired: c.retired, isPlayer: c.isPlayer, eliminated: c.eliminated,
      })),
      playerPos: pPos,
      credits,
      fastestLap: this.fastestLap,
      fastestLapDriver: this.fastestLapDriver,
      newRecord: !!this._newRecord,
    };
    this.onEvent('results', this.results);
    if (pPos === 1) {
      const [sx, sy] = this.track.pointAt(0);
      this.fx.spawnConfetti(this.player.x, this.player.y, 120);
    }
  }

  resetPlayer() {
    resetCarToTrack(this.player, this.track);
    this.player.lastS = this.player.s;
  }
}

// ---- Championship: 6 rounds, points table, standings ----
export class Championship {
  constructor(save, carDef, upgrades) {
    this.save = save;
    this.carDef = carDef;
    this.upgrades = upgrades;
    this.rounds = TRACKS;
    this.round = 0;
    this.standings = new Map();
    for (const d of DRIVERS) this.standings.set(d.name, 0);
    this.standings.set('Kamu', 0);
    this.roundResults = [];
  }

  currentTrack() { return this.rounds[this.round]; }
  isDone() { return this.round >= this.rounds.length; }

  applyRaceResult(race) {
    const pts = {};
    for (const r of race.results.order) {
      if (r.retired) continue;
      const p = POINTS_TABLE[r.position - 1] || 0;
      this.standings.set(r.name, (this.standings.get(r.name) || 0) + p);
      pts[r.name] = p;
    }
    this.roundResults.push({ track: race.trackDef.name, points: pts, playerPos: race.results.playerPos });
    this.round++;
    const table = [...this.standings.entries()].sort((a, b) => b[1] - a[1]);
    if (this.isDone()) {
      const champ = table[0][0];
      if (champ === 'Kamu') {
        this.save.credits = (this.save.credits || 0) + 500;
        storeSave(this.save);
      }
      const prev = this.save.bestChamp;
      const myPts = this.standings.get('Kamu');
      if (!prev || myPts > prev.points) {
        this.save.bestChamp = { points: myPts, place: table.findIndex(([n]) => n === 'Kamu') + 1 };
        storeSave(this.save);
      }
    }
    return table;
  }

  table() {
    return [...this.standings.entries()].sort((a, b) => b[1] - a[1]);
  }
}
