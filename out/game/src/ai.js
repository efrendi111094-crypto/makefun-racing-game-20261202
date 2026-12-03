// ai.js — AI drivers: follow the racing line, brake for corners, overtake,
// make occasional mistakes, and rubber-band so the field stays close all race.
import { clamp, angleDiff } from './data.js';

// Per-driver runtime state, created once per race.
export function makeAiState(driver, rng) {
  return {
    driver,
    rng,
    linePhase: rng() * Math.PI * 2,      // personal racing-line wobble
    lineAmp: 2.5 + rng() * 3,            // how far off centreline they run
    overtakeOffset: 0,
    overtakeTimer: 0,
    mistakeTimer: 2 + rng() * 8,         // seconds until their next mistake
    mistakeLeft: 0,                      // seconds remaining of a mistake
    mistakeSteer: 0,
    targetSpeed: 0,
  };
}

// Compute the control input for an AI car this step.
// race: { track, cars, player } — used for rubber-banding and overtaking.
export function aiInput(car, ai, race, dt) {
  const track = race.track;
  const def = car.def;
  const skill = ai.driver.skill;

  // --- mistakes: occasionally run wide for a couple of seconds ---
  ai.mistakeTimer -= dt;
  if (ai.mistakeTimer <= 0 && ai.mistakeLeft <= 0) {
    ai.mistakeLeft = 1.2 + ai.rng() * 1.6;
    ai.mistakeSteer = (ai.rng() - 0.5) * 1.4;
    ai.mistakeTimer = 9 + ai.rng() * 16;
  }
  if (ai.mistakeLeft > 0) ai.mistakeLeft -= dt;

  // --- where to aim: a point ahead on the racing line ---
  const lookAhead = 26 + Math.abs(car.speed) * 0.55;
  const aheadS = car.s + lookAhead;
  const curvAhead = track.curvatureAt(aheadS);
  // aim for the inside of the upcoming corner
  const cornerSide = curvAhead > 0.004 ? -1 : curvAhead < -0.004 ? 1 : 0;
  let latTarget = Math.sin(car.s * 0.004 + ai.linePhase) * ai.lineAmp * 0.4
    + cornerSide * track.halfWidth * 0.45;
  if (ai.mistakeLeft > 0) latTarget += ai.mistakeSteer * track.halfWidth * 0.7;
  latTarget = clamp(latTarget, -track.halfWidth * 0.72, track.halfWidth * 0.72);

  // --- overtaking: if a car is close ahead, pick the other side ---
  ai.overtakeTimer -= dt;
  const ahead = nearestCarAhead(car, race.cars, track);
  if (ahead && ahead.gap < 26) {
    if (ai.overtakeTimer <= 0) {
      ai.overtakeOffset = ahead.lat > 0 ? -track.halfWidth * 0.5 : track.halfWidth * 0.5;
      ai.overtakeTimer = 2.5;
    }
    latTarget += ai.overtakeOffset;
    latTarget = clamp(latTarget, -track.halfWidth * 0.72, track.halfWidth * 0.72);
  } else if (ai.overtakeTimer <= 0) {
    ai.overtakeOffset = 0;
  }

  const [tx, ty] = track.pointAt(aheadS);
  const tan = track.tangentAt(aheadS);
  const aimX = tx + (-tan[1]) * latTarget;
  const aimY = ty + tan[0] * latTarget;
  const desired = Math.atan2(aimY - car.y, aimX - car.x);
  let steer = clamp(angleDiff(car.angle, desired) * 2.4, -1, 1);
  if (ai.mistakeLeft > 0) steer = clamp(steer + ai.mistakeSteer * 0.5, -1, 1);

  // --- target speed from corner curvature ahead ---
  const c1 = Math.abs(track.curvatureAt(car.s + 45));
  const c2 = Math.abs(track.curvatureAt(car.s + 95));
  const curv = Math.max(c1, c2);
  // v = sqrt(a_lat / curvature); a_lat ~ 30 m/s^2 on a grippy line
  let vTarget = Math.sqrt(30 / Math.max(curv, 0.0012));
  vTarget = Math.min(vTarget, def.top * skill * (car.upTop || 1));

  // --- rubber banding: keep the pack close (criterion 2) ---
  if (race.player && race.player !== car) {
    const gap = race.player.totalProgress - car.totalProgress;
    const band = race.pack ? 130 : 260;
    if (gap > band) vTarget *= race.pack ? 1.10 : 1.07;       // player far ahead: AI hurries
    else if (gap < -band) vTarget *= race.pack ? 0.90 : 0.93; // AI far ahead: AI eases off
  }
  // aggression: bolder drivers brake later (higher corner speed)
  vTarget *= 0.97 + ai.driver.aggression * 0.06;
  if (ai.mistakeLeft > 0) vTarget *= 0.82;

  const throttle = car.speed < vTarget ? 1 : 0;
  const brake = car.speed > vTarget * 1.07 ? 1 : 0;
  const nitro = car.speed > 30 && Math.abs(curv) < 0.002 && car.nitro > 40
    && race.player && car.totalProgress < race.player.totalProgress - 40;

  ai.targetSpeed = vTarget;
  return { throttle, brake, steer, drift: false, nitro: !!nitro };
}

// The car directly ahead of `car` on the track, with along-track gap and lateral offset.
export function nearestCarAhead(car, cars, track) {
  let best = null;
  for (const other of cars) {
    if (other === car || other.retired) continue;
    let gap = other.totalProgress - car.totalProgress;
    if (gap < 0) gap += track.length * 20; // wrap: ignore cars a lap behind
    if (gap > 0 && gap < 90) {
      if (!best || gap < best.gap) best = { car: other, gap, lat: other.lat };
    }
  }
  return best;
}

// Autopilot for the player in screenshot/test mode: same brain, full pace.
export function autopilotInput(car, race, dt) {
  const fake = {
    driver: { skill: 0.99, aggression: 0.7 },
    rng: Math.random,
    linePhase: 0.7, lineAmp: 2,
    overtakeOffset: 0, overtakeTimer: 0,
    mistakeTimer: 999, mistakeLeft: 0, mistakeSteer: 0,
    targetSpeed: 0,
  };
  return aiInput(car, fake, race, dt);
}
