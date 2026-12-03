// track.js — track geometry: smooths control points into a dense loop, then answers
// "where on the track is this point?" for physics, AI, laps and the minimap.
import { mulberry32 } from './data.js';

const SAMPLES_PER_SEGMENT = 18;

// Catmull-Rom through a closed loop of control points -> dense polyline.
function smoothLoop(points) {
  const n = points.length;
  const out = [];
  for (let i = 0; i < n; i++) {
    const p0 = points[(i - 1 + n) % n];
    const p1 = points[i];
    const p2 = points[(i + 1) % n];
    const p3 = points[(i + 2) % n];
    for (let j = 0; j < SAMPLES_PER_SEGMENT; j++) {
      const t = j / SAMPLES_PER_SEGMENT;
      const t2 = t * t, t3 = t2 * t;
      const x = 0.5 * ((2 * p1[0]) + (-p0[0] + p2[0]) * t + (2 * p0[0] - 5 * p1[0] + 4 * p2[0] - p3[0]) * t2 + (-p0[0] + 3 * p1[0] - 3 * p2[0] + p3[0]) * t3);
      const y = 0.5 * ((2 * p1[1]) + (-p0[1] + p2[1]) * t + (2 * p0[1] - 5 * p1[1] + 4 * p2[1] - p3[1]) * t2 + (-p0[1] + 3 * p1[1] - 3 * p2[1] + p3[1]) * t3);
      out.push([x, y]);
    }
  }
  return out;
}

export class Track {
  constructor(def, seed = 1234) {
    this.def = def;
    this.id = def.id;
    this.width = def.width;
    this.halfWidth = def.width / 2;
    this.points = smoothLoop(def.points);
    this.count = this.points.length;
    // cumulative distance along the loop
    this.cum = new Float64Array(this.count + 1);
    for (let i = 0; i < this.count; i++) {
      const a = this.points[i];
      const b = this.points[(i + 1) % this.count];
      this.cum[i + 1] = this.cum[i] + Math.hypot(b[0] - a[0], b[1] - a[1]);
    }
    this.length = this.cum[this.count];
    // bounds for the minimap and decoration scatter
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const [x, y] of this.points) {
      if (x < minX) minX = x; if (x > maxX) maxX = x;
      if (y < minY) minY = y; if (y > maxY) maxY = y;
    }
    this.minX = minX; this.minY = minY; this.maxX = maxX; this.maxY = maxY;
    this.decor = this.buildDecor(seed);
  }

  // Position on the centreline at distance s (wraps around the loop).
  pointAt(s) {
    s = ((s % this.length) + this.length) % this.length;
    let lo = 0, hi = this.count;
    while (lo < hi - 1) {
      const mid = (lo + hi) >> 1;
      if (this.cum[mid] <= s) lo = mid; else hi = mid;
    }
    const a = this.points[lo];
    const b = this.points[(lo + 1) % this.count];
    const segLen = this.cum[lo + 1] - this.cum[lo] || 1;
    const t = (s - this.cum[lo]) / segLen;
    return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
  }

  tangentAt(s) {
    const p1 = this.pointAt(s);
    const p2 = this.pointAt(s + 2);
    const dx = p2[0] - p1[0], dy = p2[1] - p1[1];
    const len = Math.hypot(dx, dy) || 1;
    return [dx / len, dy / len];
  }

  angleAt(s) {
    const t = this.tangentAt(s);
    return Math.atan2(t[1], t[0]);
  }

  // Signed curvature (1/m) near s: positive = turning left.
  curvatureAt(s) {
    const a1 = this.angleAt(s - 6);
    const a2 = this.angleAt(s + 6);
    let d = a2 - a1;
    while (d > Math.PI) d -= Math.PI * 2;
    while (d < -Math.PI) d += Math.PI * 2;
    return d / 12;
  }

  // Nearest centreline point to (x, y). hint = last known sample index for a fast local search.
  nearest(x, y, hint = -1) {
    let best = -1, bestD2 = Infinity;
    const consider = (i) => {
      const p = this.points[i];
      const dx = p[0] - x, dy = p[1] - y;
      const d2 = dx * dx + dy * dy;
      if (d2 < bestD2) { bestD2 = d2; best = i; }
    };
    if (hint >= 0) {
      for (let k = -14; k <= 14; k++) consider((hint + k + this.count) % this.count);
      // If the local best is far away, the car may have teleported: fall back to a full scan.
      if (bestD2 > 60 * 60) { best = -1; bestD2 = Infinity; }
    }
    if (best < 0) {
      for (let i = 0; i < this.count; i += 2) consider(i);
      for (let k = -2; k <= 2; k++) consider((best + k + this.count) % this.count);
    }
    // refine: project onto the two neighbouring segments for a smooth s value
    const i = best;
    const p = this.points[i];
    const pn = this.points[(i + 1) % this.count];
    const pp = this.points[(i - 1 + this.count) % this.count];
    const segF = [pn[0] - p[0], pn[1] - p[1]];
    const segB = [p[0] - pp[0], p[1] - pp[1]];
    const toP = [x - p[0], y - p[1]];
    const tF = Math.max(0, Math.min(1, (toP[0] * segF[0] + toP[1] * segF[1]) / ((segF[0] * segF[0] + segF[1] * segF[1]) || 1)));
    const tB = Math.max(0, Math.min(1, (toP[0] * segB[0] + toP[1] * segB[1]) / ((segB[0] * segB[0] + segB[1] * segB[1]) || 1)));
    const dF = Math.hypot(toP[0] - segF[0] * tF, toP[1] - segF[1] * tF);
    const dB = Math.hypot(toP[0] - segB[0] * tB, toP[1] - segB[1] * tB);
    let s, dist;
    if (dF <= dB) {
      s = this.cum[i] + tF * (this.cum[i + 1] - this.cum[i]);
      dist = dF;
    } else {
      // previous segment: from point i-1 to point i
      const prevLen = i === 0 ? this.length - this.cum[this.count - 1] : this.cum[i] - this.cum[i - 1];
      s = this.cum[i] - (1 - tB) * prevLen;
      dist = dB;
    }
    s = ((s % this.length) + this.length) % this.length;
    // signed lateral offset: positive = left of travel direction
    const tan = this.tangentAt(s);
    const px = this.pointAt(s);
    const lat = (x - px[0]) * (-tan[1]) + (y - px[1]) * tan[0];
    return { s, dist, lat, index: i };
  }

  // Deterministic scenery: trees, palms, buildings, containers, rocks, water edge,
  // plus grandstands by the start line and tyre stacks outside the corners.
  // Placed by distance along the track so the scenery hugs the road.
  buildDecor(seed) {
    const rng = mulberry32(seed);
    const items = [];
    const theme = this.def.theme;
    const kinds = theme === 'beach' ? ['palm', 'palm', 'palm', 'rock']
      : theme === 'city' ? ['building', 'building', 'tree', 'lamp']
      : theme === 'mountain' ? ['pine', 'pine', 'rock', 'rock']
      : theme === 'rural' ? ['tree', 'tree', 'hut', 'pine']
      : theme === 'harbor' ? ['container', 'container', 'crane', 'lamp']
      : ['pine', 'pine', 'tree', 'rock'];
    const placeAt = (s, dist, kind, size) => {
      const [px, py] = this.pointAt(s);
      const tan = this.tangentAt(s);
      const side = rng() > 0.5 ? 1 : -1;
      const x = px + (-tan[1]) * side * dist;
      const y = py + tan[0] * side * dist;
      // the track can curve back toward the spot: verify it is really off-road
      if (this.nearest(x, y).dist < this.halfWidth + size * 0.5 + 2) return;
      items.push({ kind, size, x, y, rot: rng() * Math.PI * 2, hue: rng() });
    };
    // scenery hugging the track: most of it close in, some further out
    for (let i = 0; i < 230; i++) {
      const s = rng() * this.length;
      const near = rng() < 0.62;
      const dist = near ? this.halfWidth + 13 + rng() * 26 : this.halfWidth + 38 + rng() * 110;
      const kind = kinds[Math.floor(rng() * kinds.length)];
      const size = kind === 'building' ? 13 + rng() * 9
        : kind === 'crane' ? 11
        : kind === 'container' ? 9 + rng() * 5
        : kind === 'hut' ? 9 + rng() * 3
        : kind === 'rock' ? 3.5 + rng() * 4 : 6 + rng() * 8;
      placeAt(s, dist, kind, size);
    }
    // tyre stacks outside corners
    for (let s = 0; s < this.length; s += 6) {
      const c = this.curvatureAt(s);
      if (Math.abs(c) > 0.014 && rng() < 0.5) {
        const [px, py] = this.pointAt(s);
        const tan = this.tangentAt(s);
        const side = c > 0 ? 1 : -1; // outside of the corner
        const tx = px + (-tan[1]) * side * (this.halfWidth + 3.5);
        const ty = py + tan[0] * side * (this.halfWidth + 3.5);
        if (this.nearest(tx, ty).dist > this.halfWidth + 1) {
          items.push({ kind: 'tire', size: 2.2, x: tx, y: ty, rot: 0, hue: rng() });
        }
      }
    }
    // grandstands flanking the start/finish straight
    for (const [sOff, side] of [[-26, 1], [18, -1], [44, 1]]) {
      const s = (sOff + this.length) % this.length;
      const [px, py] = this.pointAt(s);
      const tan = this.tangentAt(s);
      const gx = px + (-tan[1]) * side * (this.halfWidth + 16);
      const gy = py + tan[0] * side * (this.halfWidth + 16);
      if (this.nearest(gx, gy).dist > this.halfWidth + 12) {
        items.push({
          kind: 'stand', size: 26, x: gx, y: gy,
          rot: Math.atan2(tan[1], tan[0]), hue: rng(),
        });
      }
    }
    // beach water: a big band on the outer side of the track's west edge
    if (theme === 'beach') items.push({ kind: 'water', x: this.minX - 130, y: (this.minY + this.maxY) / 2, size: 260, rot: 0, hue: 0 });
    return items;
  }
}
