// physics.js — arcade car physics: throttle, braking, steering, drift, nitro,
// off-road slowdown, wall bounces and car-to-car collisions.
import { clamp, angleDiff } from './data.js';

export function makeCar(carDef, opts = {}) {
  return {
    def: carDef,
    name: opts.name || carDef.name,
    number: opts.number || 1,
    isPlayer: !!opts.isPlayer,
    color: opts.color || carDef.color,
    accent: opts.accent || carDef.accent,
    // dynamic state
    x: 0, y: 0, angle: 0,
    speed: 0, slip: 0,
    steerVis: 0,
    throttle: 0, brake: 0, steer: 0,
    drifting: false, driftTime: 0,
    nitro: 0, nitroMax: carDef.nitro, nitroActive: false,
    offroad: false, scraping: false,
    // race state
    s: 0, hint: -1, lat: 0, dist: 0,
    lap: 0, totalProgress: 0, lastS: 0,
    lapStart: 0, lapTimes: [], bestLap: null, lastLap: null,
    finished: false, finishTime: null, position: 8,
    eliminated: false, retired: false,
    // upgrades (player only)
    upTop: 1, upGrip: 1, upAccel: 1, upNitro: 1, upOffroad: 1,
    // fx hooks filled by the race loop
    events: [],
  };
}

export function applyUpgrades(car, levels) {
  const lv = (id) => (levels && levels[id]) || 0;
  car.upTop = 1 + 0.04 * lv('engine') + 0.02 * lv('aero');
  car.upGrip = 1 + 0.06 * lv('tires');
  car.upAccel = 1 + 0.05 * lv('aero');
  car.upNitro = 1 + 0.40 * lv('nitro');
  car.upOffroad = 1 + 0.15 * lv('tires');
  car.nitroMax = car.def.nitro * car.upNitro;
  car.nitro = car.nitroMax;
}

export function placeOnGrid(car, track, gridIndex, totalCars) {
  // Grid slots behind the start line, two columns, player at the back.
  const row = Math.floor(gridIndex / 2);
  const col = gridIndex % 2 === 0 ? -1 : 1;
  const s = track.length - 14 - row * 11;
  const [px, py] = track.pointAt(s);
  const tan = track.tangentAt(s);
  const lat = col * track.halfWidth * 0.42;
  car.x = px + (-tan[1]) * lat;
  car.y = py + tan[0] * lat;
  car.angle = track.angleAt(s);
  car.speed = 0; car.slip = 0;
  car.s = s; car.lastS = s; car.hint = -1;
  car.lap = 0; car.totalProgress = 0;
  car.nitro = car.nitroMax;
  car.finished = false; car.finishTime = null;
  car.lapTimes = []; car.bestLap = null; car.lastLap = null;
  car.eliminated = false; car.retired = false;
}

// One physics step for one car. input: {throttle 0..1, brake 0..1, steer -1..1, drift, nitro}
export function updateCarPhysics(car, input, dt, track, ctx) {
  const def = car.def;
  const rain = ctx.rain ? 0.9 : 1;
  const topSpeed = def.top * car.upTop * (car.nitroActive ? 1.32 : 1);
  const grip = def.grip * car.upGrip * rain;

  // --- steering ---
  const speedAbs = Math.abs(car.speed);
  const steerAuthority = clamp(speedAbs / 22, 0, 1) * (1 - clamp(speedAbs / 110, 0, 0.42));
  const wantDrift = input.drift && speedAbs > 24 && input.steer !== 0;
  car.drifting = wantDrift;
  if (wantDrift) car.driftTime += dt; else car.driftTime = 0;
  const turnRate = 2.55 * grip * (wantDrift ? 1.55 : 1);
  car.angle += input.steer * turnRate * steerAuthority * dt * (car.speed >= 0 ? 1 : -1);
  car.steerVis += ((input.steer || 0) - car.steerVis) * Math.min(1, dt * 10);

  // --- longitudinal ---
  if (input.throttle > 0) {
    const offroadFactor = car.offroad ? 0.55 : 1;
    car.speed += def.accel * car.upAccel * input.throttle * offroadFactor * dt;
  }
  if (input.brake > 0) {
    if (car.speed > 0.5) car.speed -= 52 * input.brake * dt;
    else car.speed -= 16 * input.brake * dt; // reverse
    if (car.speed < -13) car.speed = -13;
  }
  // drag + rolling resistance
  car.speed -= car.speed * 0.22 * dt + Math.sign(car.speed) * 1.6 * dt;
  if (Math.abs(car.speed) < 0.4 && input.throttle === 0 && input.brake === 0) car.speed = 0;

  // --- nitro ---
  car.nitroActive = !!(input.nitro && car.nitro > 1 && car.speed > 8);
  if (car.nitroActive) {
    car.nitro = Math.max(0, car.nitro - 34 * dt);
    if (Math.random() < dt * 30) ctx.spawnNitroFlame(car);
  } else if (car.speed > 1) {
    car.nitro = Math.min(car.nitroMax, car.nitro + 2.2 * dt);
  }

  // --- drift slide ---
  if (wantDrift) {
    car.slip += input.steer * 26 * dt * def.drift;
    car.speed -= car.speed * 0.10 * dt;
    if (Math.random() < dt * 40) ctx.spawnSmoke(car);
  }
  car.slip -= car.slip * (wantDrift ? 1.6 : 5.5) * grip * dt;
  car.slip = clamp(car.slip, -16, 16);

  // --- integrate ---
  const fx = Math.cos(car.angle), fy = Math.sin(car.angle);
  const rx = -fy, ry = fx;
  car.x += (fx * car.speed + rx * car.slip) * dt;
  car.y += (fy * car.speed + ry * car.slip) * dt;

  // --- track position / off-road / walls ---
  const near = track.nearest(car.x, car.y, car.hint);
  car.s = near.s; car.hint = near.index; car.lat = near.lat; car.dist = near.dist;
  car.offroad = near.dist > track.halfWidth;
  if (car.offroad) {
    const over = near.dist - track.halfWidth;
    const slow = clamp(over / 30, 0, 1);
    const cap = topSpeed * (0.62 - 0.25 * slow) * car.upOffroad;
    if (car.speed > cap) car.speed = Math.max(cap, car.speed - 40 * dt);
    if (speedAbs > 12 && Math.random() < dt * 12) ctx.spawnDust(car);
  }
  car.scraping = false;
  if (track.def.walls && near.dist > track.halfWidth + 5) {
    // bounce off the wall: push back inside and bleed speed
    const [px, py] = track.pointAt(near.s);
    const tan = track.tangentAt(near.s);
    const nx = -tan[1], ny = tan[0];
    const side = near.lat >= 0 ? 1 : -1;
    car.x = px + nx * side * (track.halfWidth + 5);
    car.y = py + ny * side * (track.halfWidth + 5);
    car.speed *= 0.55;
    car.slip *= 0.4;
    car.scraping = true;
    ctx.spawnSparks(car);
    ctx.shake(Math.min(6, Math.abs(car.speed) * 0.08));
  }
  // hard speed cap
  const hardCap = car.offroad ? topSpeed * 0.66 * car.upOffroad : topSpeed;
  if (car.speed > hardCap) car.speed = hardCap;

  // skid marks while drifting or hard cornering
  if ((car.drifting && speedAbs > 20) || (Math.abs(input.steer) > 0.85 && speedAbs > 34)) {
    ctx.spawnSkid(car);
  }
  // brake lights state for rendering
  car.brake = input.brake > 0;
  car.throttle = input.throttle;
  car.steer = input.steer;
}

// Resolve circle collisions between cars (push apart, swap a little speed).
export function collideCars(cars) {
  for (let i = 0; i < cars.length; i++) {
    const a = cars[i];
    if (a.retired) continue;
    for (let j = i + 1; j < cars.length; j++) {
      const b = cars[j];
      if (b.retired) continue;
      const dx = b.x - a.x, dy = b.y - a.y;
      const d2 = dx * dx + dy * dy;
      const minD = 9.5;
      if (d2 < minD * minD && d2 > 0.01) {
        const d = Math.sqrt(d2);
        const nx = dx / d, ny = dy / d;
        const push = (minD - d) / 2;
        a.x -= nx * push; a.y -= ny * push;
        b.x += nx * push; b.y += ny * push;
        // exchange a bit of forward speed along the impact normal
        const rel = (b.speed - a.speed) * 0.12;
        a.speed += rel; b.speed -= rel;
        a.events.push('bump'); b.events.push('bump');
      }
    }
  }
}

// Respawn a stuck car back on the centreline.
export function resetCarToTrack(car, track) {
  const [px, py] = track.pointAt(car.s);
  const tan = track.tangentAt(car.s);
  car.x = px; car.y = py;
  car.angle = track.angleAt(car.s);
  car.speed = 0; car.slip = 0;
}
