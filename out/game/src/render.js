// render.js — canvas drawing: themed ground, track, kerbs, start line, cars with
// distinct silhouettes, skid marks, particles, weather (rain/night/dusk), minimap.
import { clamp, lerp } from './data.js';

// ---- particle + skid-mark effects, owned by the race loop ----
export class Fx {
  constructor() {
    this.particles = [];
    this.skids = [];
  }
  spawnSmoke(car) {
    const back = -1.9;
    const fx = Math.cos(car.angle), fy = Math.sin(car.angle);
    const rx = -fy, ry = fx;
    for (const side of [-1, 1]) {
      this.particles.push({
        kind: 'smoke', x: car.x + fx * back + rx * side * 0.9, y: car.y + fy * back + ry * side * 0.9,
        vx: -fx * car.speed * 0.25 + (Math.random() - 0.5) * 3, vy: -fy * car.speed * 0.25 + (Math.random() - 0.5) * 3,
        life: 0, max: 0.7 + Math.random() * 0.5, size: 1.6 + Math.random() * 1.4, color: '200,200,205',
      });
    }
  }
  spawnDust(car) {
    const fx = Math.cos(car.angle), fy = Math.sin(car.angle);
    this.particles.push({
      kind: 'dust', x: car.x - fx * 2 + (Math.random() - 0.5) * 2, y: car.y - fy * 2 + (Math.random() - 0.5) * 2,
      vx: (Math.random() - 0.5) * 4, vy: (Math.random() - 0.5) * 4,
      life: 0, max: 0.5 + Math.random() * 0.4, size: 1.2 + Math.random(), color: '190,170,120',
    });
  }
  spawnSparks(car) {
    const fx = Math.cos(car.angle), fy = Math.sin(car.angle);
    for (let i = 0; i < 6; i++) {
      this.particles.push({
        kind: 'spark', x: car.x - fx * 2, y: car.y - fy * 2,
        vx: (Math.random() - 0.5) * 22, vy: (Math.random() - 0.5) * 22,
        life: 0, max: 0.25 + Math.random() * 0.25, size: 0.35, color: '255,200,60',
      });
    }
  }
  spawnNitroFlame(car) {
    const fx = Math.cos(car.angle), fy = Math.sin(car.angle);
    this.particles.push({
      kind: 'flame', x: car.x - fx * 2.4, y: car.y - fy * 2.4,
      vx: -fx * 14 + (Math.random() - 0.5) * 3, vy: -fy * 14 + (Math.random() - 0.5) * 3,
      life: 0, max: 0.22, size: 0.9, color: '80,180,255',
    });
  }
  spawnSpray(car) {
    const fx = Math.cos(car.angle), fy = Math.sin(car.angle);
    this.particles.push({
      kind: 'spray', x: car.x - fx * 2.2, y: car.y - fy * 2.2,
      vx: -fx * 8 + (Math.random() - 0.5) * 6, vy: -fy * 8 + (Math.random() - 0.5) * 6,
      life: 0, max: 0.5, size: 1.1, color: '200,210,225',
    });
  }
  spawnConfetti(x, y, n = 90) {
    const colors = ['255,80,80', '255,210,60', '80,220,120', '80,160,255', '255,120,220'];
    for (let i = 0; i < n; i++) {
      this.particles.push({
        kind: 'confetti', x, y,
        vx: (Math.random() - 0.5) * 26, vy: -8 - Math.random() * 16,
        life: 0, max: 1.4 + Math.random(), size: 0.5 + Math.random() * 0.5,
        color: colors[i % colors.length],
      });
    }
  }
  spawnSkid(car) {
    const fx = Math.cos(car.angle), fy = Math.sin(car.angle);
    const rx = -fy, ry = fx;
    for (const side of [-1, 1]) {
      const wx = car.x - fx * 1.7 + rx * side * 0.85;
      const wy = car.y - fy * 1.7 + ry * side * 0.85;
      const key = side < 0 ? '_skidL' : '_skidR';
      const prev = car[key];
      if (prev) {
        this.skids.push({ x1: prev[0], y1: prev[1], x2: wx, y2: wy, life: 1 });
        if (this.skids.length > 500) this.skids.splice(0, this.skids.length - 500);
      }
      car[key] = [wx, wy];
    }
  }
  update(dt) {
    for (const p of this.particles) {
      p.life += dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      if (p.kind === 'confetti') p.vy += 26 * dt;
      if (p.kind === 'smoke') { p.size += dt * 3; p.vx *= 0.98; p.vy *= 0.98; }
    }
    this.particles = this.particles.filter((p) => p.life < p.max);
    for (const s of this.skids) s.life -= dt * 0.06;
    this.skids = this.skids.filter((s) => s.life > 0);
  }
}

const SHAPES = {
  gt: { len: 4.6, wid: 2.0, nose: 0.55, tail: 0.8, wing: 'rear', wheels: 'hidden', stripe: true },
  proto: { len: 4.9, wid: 2.1, nose: 0.35, tail: 0.7, wing: 'both', wheels: 'hidden', stripe: true },
  rally: { len: 4.4, wid: 2.0, nose: 0.8, tail: 0.9, wing: 'rear', wheels: 'hidden', stripe: false },
  f1: { len: 5.0, wid: 1.9, nose: 0.25, tail: 0.6, wing: 'both', wheels: 'exposed', stripe: false },
  muscle: { len: 4.8, wid: 2.1, nose: 0.7, tail: 0.85, wing: null, wheels: 'hidden', stripe: true },
  hatch: { len: 3.9, wid: 1.9, nose: 0.85, tail: 0.95, wing: null, wheels: 'hidden', stripe: false },
  touring: { len: 4.7, wid: 2.0, nose: 0.7, tail: 0.8, wing: 'rear', wheels: 'hidden', stripe: true },
};

const THEMES = {
  beach: { ground: '#e6c88c', ground2: '#d9b878', asphalt: '#3d3d46', night: false },
  city: { ground: '#5d5d66', ground2: '#54545d', asphalt: '#33333a', night: true },
  mountain: { ground: '#4d7a42', ground2: '#436e3a', asphalt: '#3a3a42', night: false },
  rural: { ground: '#79b34e', ground2: '#6aa544', asphalt: '#3f3f47', night: false },
  harbor: { ground: '#4a4b54', ground2: '#42434c', asphalt: '#2f2f37', night: true },
  forest: { ground: '#2e6b34', ground2: '#285e2e', asphalt: '#35353d', night: false },
};

export class Renderer {
  constructor(canvas, minimapCanvas) {
    this.canvas = canvas;
    this.ctx = canvas.getContext('2d');
    this.map = minimapCanvas;
    this.mapCtx = minimapCanvas.getContext('2d');
    this.W = canvas.width;
    this.H = canvas.height;
    this.camX = 0; this.camY = 0;
    this.shakeMag = 0;
    this.kerbs = [];
    this.patches = [];
    this.rainDrops = [];
    for (let i = 0; i < 130; i++) {
      this.rainDrops.push({ x: Math.random() * this.W, y: Math.random() * this.H, len: 14 + Math.random() * 14, spd: 520 + Math.random() * 260 });
    }
    this.nightCanvas = document.createElement('canvas');
    this.nightCanvas.width = this.W;
    this.nightCanvas.height = this.H;
    this.track = null;
  }

  prepareTrack(track) {
    this.track = track;
    this.kerbs = [];
    for (let s = 0; s < track.length; s += 7) {
      const c = track.curvatureAt(s);
      if (Math.abs(c) > 0.011) {
        const [px, py] = track.pointAt(s);
        const tan = track.tangentAt(s);
        const nx = -tan[1], ny = tan[0];
        const idx = Math.floor(s / 7);
        for (const side of [-1, 1]) {
          this.kerbs.push({
            x: px + nx * side * (track.halfWidth + 0.4),
            y: py + ny * side * (track.halfWidth + 0.4),
            angle: Math.atan2(tan[1], tan[0]),
            red: idx % 2 === 0,
          });
        }
      }
    }
    // soft ground patches for texture
    this.patches = [];
    this.speckles = [];
    let seed = 77;
    const rnd = () => { seed = (seed * 16807) % 2147483647; return seed / 2147483647; };
    for (let i = 0; i < 46; i++) {
      this.patches.push({
        x: track.minX - 40 + rnd() * (track.maxX - track.minX + 80),
        y: track.minY - 40 + rnd() * (track.maxY - track.minY + 80),
        r: 30 + rnd() * 90,
      });
    }
    // fine speckles so the ground is never a flat block of colour
    for (let i = 0; i < 700; i++) {
      this.speckles.push({
        x: track.minX - 40 + rnd() * (track.maxX - track.minX + 80),
        y: track.minY - 40 + rnd() * (track.maxY - track.minY + 80),
        r: 0.8 + rnd() * 1.6,
        light: rnd() > 0.5,
      });
    }
  }

  shake(m) { this.shakeMag = Math.max(this.shakeMag, m); }

  worldToScreen(x, y, cam) {
    return [(x - cam.x) * cam.zoom + this.W / 2, (y - cam.y) * cam.zoom + this.H / 2];
  }

  render(race, dt, time) {
    const ctx = this.ctx;
    const track = race.track;
    const player = race.player;
    const theme = THEMES[track.def.theme];
    const isNight = track.def.time === 'night';
    const isDusk = track.def.time === 'dusk';
    const isRain = track.def.weather === 'rain';

    // --- camera ---
    const speedNorm = clamp(Math.abs(player.speed) / 68, 0, 1);
    const zoom = 16.5 - speedNorm * 3.4;
    const lead = 0.32 * player.speed;
    const tx = player.x + Math.cos(player.angle) * lead;
    const ty = player.y + Math.sin(player.angle) * lead;
    this.camX = lerp(this.camX, tx, Math.min(1, dt * 5));
    this.camY = lerp(this.camY, ty, Math.min(1, dt * 5));
    this.shakeMag = Math.max(0, this.shakeMag - dt * 22);
    const shX = (Math.random() - 0.5) * this.shakeMag;
    const shY = (Math.random() - 0.5) * this.shakeMag;
    const cam = { x: this.camX, y: this.camY, zoom };

    // --- ground ---
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = theme.ground;
    ctx.fillRect(0, 0, this.W, this.H);
    ctx.setTransform(zoom, 0, 0, zoom, this.W / 2 - cam.x * zoom + shX, this.H / 2 - cam.y * zoom + shY);
    const vis = { x0: cam.x - this.W / 2 / zoom - 30, x1: cam.x + this.W / 2 / zoom + 30, y0: cam.y - this.H / 2 / zoom - 30, y1: cam.y + this.H / 2 / zoom + 30 };
    const inView = (x, y, m = 0) => x > vis.x0 - m && x < vis.x1 + m && y > vis.y0 - m && y < vis.y1 + m;

    // ground patches
    ctx.fillStyle = theme.ground2;
    ctx.globalAlpha = 0.5;
    for (const p of this.patches) {
      if (!inView(p.x, p.y, p.r)) continue;
      ctx.beginPath(); ctx.arc(p.x, p.y, p.r, 0, Math.PI * 2); ctx.fill();
    }
    ctx.globalAlpha = 1;
    for (const sp of this.speckles) {
      if (!inView(sp.x, sp.y, 3)) continue;
      ctx.fillStyle = sp.light ? 'rgba(255,255,255,0.07)' : 'rgba(0,0,0,0.08)';
      ctx.beginPath(); ctx.arc(sp.x, sp.y, sp.r, 0, Math.PI * 2); ctx.fill();
    }

    this.drawDecor(ctx, track, vis, inView, time);
    this.drawTrack(ctx, track, theme, vis, inView);
    this.drawSkids(ctx, race.fx);
    this.drawCars(ctx, race, cam);
    this.drawParticles(ctx, race.fx, vis);

    // --- weather / light overlays (screen space) ---
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    if (isDusk) {
      const g = ctx.createLinearGradient(0, 0, 0, this.H);
      g.addColorStop(0, 'rgba(255,120,40,0.14)');
      g.addColorStop(0.55, 'rgba(255,90,60,0.05)');
      g.addColorStop(1, 'rgba(120,40,120,0.10)');
      ctx.fillStyle = g;
      ctx.fillRect(0, 0, this.W, this.H);
    }
    if (isRain) this.drawRain(ctx, dt, speedNorm);
    if (isNight) this.drawNight(ctx, race, cam);
    if (race.fog) {
      ctx.fillStyle = 'rgba(220,230,240,0.10)';
      ctx.fillRect(0, 0, this.W, this.H);
    }
    // speed lines + vignette
    const vg = ctx.createRadialGradient(this.W / 2, this.H / 2, this.H * 0.42, this.W / 2, this.H / 2, this.H * 0.95);
    vg.addColorStop(0, 'rgba(0,0,0,0)');
    vg.addColorStop(1, 'rgba(0,0,0,0.28)');
    ctx.fillStyle = vg;
    ctx.fillRect(0, 0, this.W, this.H);

    this.drawMinimap(race, isNight);
  }

  drawDecor(ctx, track, vis, inView, time) {
    for (const d of track.decor) {
      if (!inView(d.x, d.y, d.size + 10)) continue;
      ctx.save();
      ctx.translate(d.x, d.y);
      if (d.kind === 'water') {
        ctx.fillStyle = '#2f7fb8';
        ctx.fillRect(-260, -260, 520, 520);
        ctx.strokeStyle = 'rgba(255,255,255,0.35)';
        ctx.lineWidth = 1.5;
        for (let i = 0; i < 5; i++) {
          const wy = -180 + i * 80 + Math.sin(time * 0.8 + i) * 6;
          ctx.beginPath();
          ctx.moveTo(-240, wy);
          ctx.quadraticCurveTo(-120, wy + 8, 0, wy);
          ctx.quadraticCurveTo(120, wy - 8, 240, wy);
          ctx.stroke();
        }
        ctx.restore();
        continue;
      }
      ctx.rotate(d.rot);
      if (d.kind === 'palm' || d.kind === 'pine' || d.kind === 'tree') {
        const c = d.kind === 'pine' ? '#1f5c2e' : d.kind === 'palm' ? '#3f8f3a' : '#4d8a35';
        ctx.fillStyle = 'rgba(0,0,0,0.25)';
        ctx.beginPath(); ctx.arc(1.5, 1.5, d.size * 0.9, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = c;
        ctx.beginPath(); ctx.arc(0, 0, d.size, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.18)';
        ctx.beginPath(); ctx.arc(-d.size * 0.3, -d.size * 0.3, d.size * 0.45, 0, Math.PI * 2); ctx.fill();
        if (d.kind === 'palm') {
          ctx.strokeStyle = '#2c6b28'; ctx.lineWidth = 1.6;
          for (let i = 0; i < 5; i++) {
            const a = (i / 5) * Math.PI * 2;
            ctx.beginPath(); ctx.moveTo(0, 0);
            ctx.lineTo(Math.cos(a) * d.size * 1.3, Math.sin(a) * d.size * 1.3); ctx.stroke();
          }
        }
      } else if (d.kind === 'building') {
        ctx.fillStyle = d.hue > 0.5 ? '#8a6f5c' : '#7a6a72';
        ctx.fillRect(-d.size / 2, -d.size / 2, d.size, d.size);
        ctx.fillStyle = '#5d4f45';
        ctx.fillRect(-d.size / 2, -d.size / 2, d.size, d.size * 0.18);
        ctx.fillStyle = 'rgba(255,220,120,0.75)';
        for (let i = 0; i < 3; i++) {
          ctx.fillRect(-d.size / 2 + 4 + i * (d.size / 3.4), -d.size / 4, d.size * 0.14, d.size * 0.14);
        }
      } else if (d.kind === 'container') {
        ctx.fillStyle = d.hue > 0.66 ? '#c65a2e' : d.hue > 0.33 ? '#2e7fc6' : '#3f9e3f';
        ctx.fillRect(-d.size / 2, -d.size / 4, d.size, d.size / 2);
        ctx.strokeStyle = 'rgba(0,0,0,0.35)'; ctx.lineWidth = 1;
        for (let i = 0; i < 4; i++) {
          ctx.beginPath(); ctx.moveTo(-d.size / 2 + i * d.size / 4, -d.size / 4); ctx.lineTo(-d.size / 2 + i * d.size / 4, d.size / 4); ctx.stroke();
        }
      } else if (d.kind === 'crane') {
        // top-down: a long jib arm with a cab block and a hook cable
        ctx.fillStyle = '#c8a028';
        ctx.fillRect(-d.size * 0.9, -1.6, d.size * 1.8, 3.2);
        ctx.fillStyle = '#8a6d1f';
        ctx.fillRect(-2, -2.6, 4, 5.2);
        ctx.strokeStyle = '#5d4a14'; ctx.lineWidth = 0.8;
        ctx.beginPath(); ctx.moveTo(d.size * 0.55, 0); ctx.lineTo(d.size * 0.55, d.size * 0.5); ctx.stroke();
        ctx.fillStyle = '#5d4a14';
        ctx.fillRect(d.size * 0.55 - 1, d.size * 0.5 - 1, 2, 2);
      } else if (d.kind === 'rock') {
        ctx.fillStyle = '#8d8d94';
        ctx.beginPath(); ctx.arc(0, 0, d.size * 0.7, 0, Math.PI * 2); ctx.fill();
        ctx.fillStyle = '#a9a9b0';
        ctx.beginPath(); ctx.arc(-d.size * 0.2, -d.size * 0.2, d.size * 0.35, 0, Math.PI * 2); ctx.fill();
      } else if (d.kind === 'hut') {
        ctx.fillStyle = '#a9804e'; ctx.fillRect(-d.size / 2, -d.size / 3, d.size, d.size * 0.66);
        ctx.fillStyle = '#7a4a22';
        ctx.beginPath(); ctx.moveTo(-d.size / 2 - 2, -d.size / 3); ctx.lineTo(0, -d.size * 0.85); ctx.lineTo(d.size / 2 + 2, -d.size / 3); ctx.closePath(); ctx.fill();
      } else if (d.kind === 'tire') {
        ctx.fillStyle = '#15151a';
        ctx.beginPath(); ctx.arc(0, 0, d.size, 0, Math.PI * 2); ctx.fill();
        ctx.strokeStyle = '#55555e'; ctx.lineWidth = 0.7;
        ctx.beginPath(); ctx.arc(0, 0, d.size * 0.55, 0, Math.PI * 2); ctx.stroke();
        ctx.fillStyle = 'rgba(255,255,255,0.14)';
        ctx.beginPath(); ctx.arc(-d.size * 0.3, -d.size * 0.3, d.size * 0.25, 0, Math.PI * 2); ctx.fill();
      } else if (d.kind === 'stand') {
        ctx.fillStyle = '#3a3f4d';
        ctx.fillRect(-d.size / 2, -5, d.size, 10);
        const cols = ['#e5322d', '#ffd23e', '#2e9bff', '#f5f5f0'];
        for (let i = 0; i < 4; i++) {
          ctx.fillStyle = cols[(i + Math.floor(d.hue * 4)) % 4];
          ctx.fillRect(-d.size / 2 + 2 + i * (d.size - 4) / 4, -3.5, (d.size - 4) / 4 - 1.5, 7);
        }
        ctx.fillStyle = 'rgba(255,255,255,0.85)';
        ctx.font = 'bold 3px sans-serif';
        ctx.textAlign = 'center';
        ctx.fillText('SENJA GP', 0, -6.5);
      } else if (d.kind === 'lamp') {
        if (track.def.time === 'night') {
          const g = ctx.createRadialGradient(0, -d.size, 1, 0, -d.size, 16);
          g.addColorStop(0, 'rgba(255,220,130,0.5)');
          g.addColorStop(1, 'rgba(255,220,130,0)');
          ctx.fillStyle = g;
          ctx.beginPath(); ctx.arc(0, -d.size, 16, 0, Math.PI * 2); ctx.fill();
        }
        ctx.strokeStyle = '#333'; ctx.lineWidth = 1.6;
        ctx.beginPath(); ctx.moveTo(0, 0); ctx.lineTo(0, -d.size); ctx.stroke();
        ctx.fillStyle = '#ffe9a8';
        ctx.beginPath(); ctx.arc(0, -d.size, 2.2, 0, Math.PI * 2); ctx.fill();
      }
      ctx.restore();
    }
  }

  drawTrack(ctx, track, theme, vis, inView) {
    const pts = track.points;
    const path = () => {
      ctx.beginPath();
      ctx.moveTo(pts[0][0], pts[0][1]);
      for (let i = 1; i < pts.length; i++) ctx.lineTo(pts[i][0], pts[i][1]);
      ctx.closePath();
    };
    // kerbs (red/white blocks on corner edges)
    for (const k of this.kerbs) {
      if (!inView(k.x, k.y, 6)) continue;
      ctx.save();
      ctx.translate(k.x, k.y);
      ctx.rotate(k.angle);
      ctx.fillStyle = k.red ? '#e5322d' : '#f5f5f0';
      ctx.fillRect(-1.7, -2.4, 3.4, 4.8);
      ctx.restore();
    }
    // edge lines + asphalt
    ctx.lineJoin = 'round';
    ctx.lineCap = 'round';
    path();
    ctx.strokeStyle = '#f2ede0';
    ctx.lineWidth = track.width + 3;
    ctx.stroke();
    path();
    ctx.strokeStyle = theme.asphalt;
    ctx.lineWidth = track.width;
    ctx.stroke();
    // centre dashes
    path();
    ctx.strokeStyle = 'rgba(255,255,255,0.55)';
    ctx.lineWidth = 0.7;
    ctx.setLineDash([5, 9]);
    ctx.stroke();
    ctx.setLineDash([]);
    // rubbered-in racing line down the middle of the road
    path();
    ctx.strokeStyle = 'rgba(0,0,0,0.16)';
    ctx.lineWidth = track.width * 0.45;
    ctx.stroke();
    // start / finish line: checkered band across the track
    const [sx, sy] = track.pointAt(0);
    const tan = track.tangentAt(0);
    const nx = -tan[1], ny = tan[0];
    const rows = 2, cols = 8;
    const cellW = track.width / cols;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const along = (r - 1) * 1.6;
        const lat = -track.halfWidth + c * cellW;
        const x = sx + tan[0] * along + nx * lat;
        const y = sy + tan[1] * along + ny * lat;
        ctx.fillStyle = (r + c) % 2 === 0 ? '#111' : '#fff';
        ctx.save();
        ctx.translate(x, y);
        ctx.rotate(Math.atan2(tan[1], tan[0]));
        ctx.fillRect(0, 0, 1.6, cellW + 0.4);
        ctx.restore();
      }
    }
  }

  drawSkids(ctx, fx) {
    if (fx.skids.length === 0) return;
    ctx.strokeStyle = 'rgba(15,15,18,0.55)';
    ctx.lineWidth = 1.6;
    ctx.lineCap = 'round';
    ctx.beginPath();
    for (const s of fx.skids) {
      ctx.globalAlpha = Math.max(0, s.life) * 0.55;
      ctx.moveTo(s.x1, s.y1);
      ctx.lineTo(s.x2, s.y2);
    }
    ctx.stroke();
    ctx.globalAlpha = 1;
  }

  drawCars(ctx, race, cam) {
    // draw back-to-front by race position so the leader reads on top at overlaps
    const cars = [...race.cars].sort((a, b) => a.position - b.position);
    for (const car of cars) {
      if (car.retired) continue;
      const [sx, sy] = this.worldToScreen(car.x, car.y, cam);
      if (sx < -80 || sx > this.W + 80 || sy < -80 || sy > this.H + 80) continue;
      this.drawCar(ctx, car, race);
    }
    // player marker chevron
    const p = race.player;
    ctx.save();
    ctx.translate(p.x, p.y - 5.2);
    ctx.rotate(Math.sin(race.time * 5) * 0.15);
    ctx.fillStyle = '#ffd23e';
    ctx.strokeStyle = '#111';
    ctx.lineWidth = 0.4;
    ctx.beginPath();
    ctx.moveTo(0, 1.4); ctx.lineTo(-1.1, -0.6); ctx.lineTo(1.1, -0.6); ctx.closePath();
    ctx.fill(); ctx.stroke();
    ctx.restore();
  }

  drawCar(ctx, car, race) {
    const shape = SHAPES[car.def.shape] || SHAPES.gt;
    const isNight = race.track.def.time === 'night';
    ctx.save();
    ctx.translate(car.x, car.y);
    ctx.rotate(car.angle + car.slip * 0.028);
    // shadow
    ctx.fillStyle = 'rgba(0,0,0,0.35)';
    ctx.beginPath();
    ctx.ellipse(0.2, 0.5, shape.len / 2 + 0.3, shape.wid / 2 + 0.5, 0, 0, Math.PI * 2);
    ctx.fill();
    const L = shape.len / 2, W = shape.wid / 2;
    // exposed wheels (F1)
    if (shape.wheels === 'exposed') {
      ctx.fillStyle = '#14141a';
      for (const [wx, wy] of [[1.5, 1.05], [1.5, -1.05], [-1.4, 1.05], [-1.4, -1.05]]) {
        ctx.beginPath(); ctx.ellipse(wx, wy, 0.75, 0.42, 0, 0, Math.PI * 2); ctx.fill();
      }
      ctx.fillStyle = car.accent;
      ctx.fillRect(2.15, -1.15, 0.35, 2.3); // front wing
      ctx.fillRect(-2.5, -1.3, 0.35, 2.6); // rear wing
    } else {
      // hidden wheels peeking out
      ctx.fillStyle = '#14141a';
      for (const [wx, wy] of [[1.35, W], [1.35, -W], [-1.35, W], [-1.35, -W]]) {
        ctx.beginPath(); ctx.ellipse(wx, wy, 0.62, 0.3, 0, 0, Math.PI * 2); ctx.fill();
      }
    }
    // body
    ctx.beginPath();
    ctx.moveTo(L, 0);
    ctx.quadraticCurveTo(L * 0.92, -W * shape.nose, L * 0.45, -W);
    ctx.lineTo(-L * 0.55, -W);
    ctx.quadraticCurveTo(-L * 0.95, -W * shape.tail, -L, -W * 0.82);
    ctx.lineTo(-L, W * 0.82);
    ctx.quadraticCurveTo(-L * 0.95, W * shape.tail, -L * 0.55, W);
    ctx.lineTo(L * 0.45, W);
    ctx.quadraticCurveTo(L * 0.92, W * shape.nose, L, 0);
    ctx.closePath();
    ctx.fillStyle = car.color;
    ctx.fill();
    ctx.strokeStyle = 'rgba(0,0,0,0.5)';
    ctx.lineWidth = 0.28;
    ctx.stroke();
    // stripe
    if (shape.stripe) {
      ctx.fillStyle = car.accent;
      ctx.fillRect(-L * 0.7, -0.28, L * 1.55, 0.56);
    }
    // windshield + roof + number
    ctx.fillStyle = 'rgba(12,18,28,0.92)';
    ctx.beginPath();
    ctx.moveTo(L * 0.42, -W * 0.62); ctx.lineTo(L * 0.05, -W * 0.66);
    ctx.lineTo(L * 0.05, W * 0.66); ctx.lineTo(L * 0.42, W * 0.62);
    ctx.closePath(); ctx.fill();
    ctx.fillStyle = 'rgba(255,255,255,0.16)';
    ctx.fillRect(-L * 0.5, -W * 0.6, L * 0.42, W * 1.2);
    ctx.fillStyle = '#fff';
    ctx.font = `bold ${1.15}px sans-serif`;
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(String(car.number), -L * 0.28, 0);
    // rear wing
    if (shape.wing) {
      ctx.fillStyle = car.accent;
      ctx.fillRect(-L - 0.15, -W * 0.95, 0.4, W * 1.9);
    }
    // headlights at night + brake lights
    if (isNight) {
      ctx.fillStyle = '#fff6c8';
      ctx.beginPath(); ctx.arc(L - 0.1, -W * 0.55, 0.28, 0, Math.PI * 2); ctx.fill();
      ctx.beginPath(); ctx.arc(L - 0.1, W * 0.55, 0.28, 0, Math.PI * 2); ctx.fill();
    }
    if (car.brake) {
      ctx.fillStyle = '#ff2a1a';
      ctx.fillRect(-L - 0.05, -W * 0.7, 0.22, 0.5);
      ctx.fillRect(-L - 0.05, W * 0.2, 0.22, 0.5);
    }
    // nitro flame
    if (car.nitroActive) {
      ctx.fillStyle = 'rgba(90,180,255,0.9)';
      ctx.beginPath();
      ctx.moveTo(-L, -0.5); ctx.lineTo(-L - 1.6 - Math.random(), 0); ctx.lineTo(-L, 0.5);
      ctx.closePath(); ctx.fill();
    }
    ctx.restore();
  }

  drawParticles(ctx, fx, vis) {
    for (const p of fx.particles) {
      const t = 1 - p.life / p.max;
      if (p.kind === 'smoke' || p.kind === 'dust' || p.kind === 'spray') {
        ctx.fillStyle = `rgba(${p.color},${(t * 0.45).toFixed(3)})`;
        ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2); ctx.fill();
      } else if (p.kind === 'spark' || p.kind === 'flame') {
        ctx.fillStyle = `rgba(${p.color},${t.toFixed(3)})`;
        ctx.beginPath(); ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2); ctx.fill();
      } else if (p.kind === 'confetti') {
        ctx.fillStyle = `rgba(${p.color},${t.toFixed(3)})`;
        ctx.fillRect(p.x - p.size / 2, p.y - p.size / 2, p.size, p.size * 1.6);
      }
    }
  }

  drawRain(ctx, dt, speedNorm) {
    ctx.strokeStyle = 'rgba(200,215,235,0.4)';
    ctx.lineWidth = 1.2;
    ctx.beginPath();
    for (const d of this.rainDrops) {
      d.y += d.spd * dt * (1 + speedNorm);
      d.x -= d.spd * dt * 0.18;
      if (d.y > this.H + 20) { d.y = -20; d.x = Math.random() * (this.W + 100); }
      if (d.x < -20) d.x = this.W + 10;
      ctx.moveTo(d.x, d.y);
      ctx.lineTo(d.x - 3, d.y + d.len);
    }
    ctx.stroke();
  }

  drawNight(ctx, race, cam) {
    const nctx = this.nightCanvas.getContext('2d');
    nctx.setTransform(1, 0, 0, 1, 0, 0);
    nctx.globalCompositeOperation = 'source-over';
    nctx.clearRect(0, 0, this.W, this.H);
    nctx.fillStyle = 'rgba(4,7,26,0.55)';
    nctx.fillRect(0, 0, this.W, this.H);
    nctx.globalCompositeOperation = 'destination-out';
    for (const car of race.cars) {
      if (car.retired) continue;
      const [sx, sy] = this.worldToScreen(car.x, car.y, cam);
      if (sx < -260 || sx > this.W + 260 || sy < -260 || sy > this.H + 260) continue;
      const r = car.isPlayer ? 240 : 110;
      const g = nctx.createRadialGradient(sx, sy, 10, sx, sy, r);
      g.addColorStop(0, 'rgba(0,0,0,0.95)');
      g.addColorStop(1, 'rgba(0,0,0,0)');
      nctx.fillStyle = g;
      nctx.beginPath(); nctx.arc(sx, sy, r, 0, Math.PI * 2); nctx.fill();
      // headlight beam ahead of the car
      const fx = Math.cos(car.angle), fy = Math.sin(car.angle);
      const bx = sx + fx * 90, by = sy + fy * 90;
      const bg = nctx.createRadialGradient(bx, by, 5, bx, by, 130);
      bg.addColorStop(0, 'rgba(0,0,0,0.8)');
      bg.addColorStop(1, 'rgba(0,0,0,0)');
      nctx.fillStyle = bg;
      nctx.beginPath(); nctx.arc(bx, by, 130, 0, Math.PI * 2); nctx.fill();
    }
    ctx.drawImage(this.nightCanvas, 0, 0);
    // warm headlight glow on the road ahead of the player
    const p = race.player;
    const [px, py] = this.worldToScreen(p.x, p.y, cam);
    const fx = Math.cos(p.angle), fy = Math.sin(p.angle);
    ctx.save();
    ctx.globalCompositeOperation = 'lighter';
    const gg = ctx.createRadialGradient(px + fx * 60, py + fy * 60, 4, px + fx * 60, py + fy * 60, 90);
    gg.addColorStop(0, 'rgba(255,240,170,0.20)');
    gg.addColorStop(1, 'rgba(255,240,170,0)');
    ctx.fillStyle = gg;
    ctx.beginPath(); ctx.arc(px + fx * 60, py + fy * 60, 90, 0, Math.PI * 2); ctx.fill();
    ctx.restore();
  }

  drawMinimap(race) {
    const mctx = this.mapCtx;
    const mw = this.map.width, mh = this.map.height;
    const track = race.track;
    mctx.clearRect(0, 0, mw, mh);
    mctx.fillStyle = 'rgba(8,10,18,0.72)';
    mctx.fillRect(0, 0, mw, mh);
    const pad = 10;
    const sx = (mw - pad * 2) / (track.maxX - track.minX);
    const sy = (mh - pad * 2) / (track.maxY - track.minY);
    const sc = Math.min(sx, sy);
    const ox = (mw - (track.maxX - track.minX) * sc) / 2;
    const oy = (mh - (track.maxY - track.minY) * sc) / 2;
    const X = (x) => ox + (x - track.minX) * sc;
    const Y = (y) => oy + (y - track.minY) * sc;
    mctx.strokeStyle = 'rgba(255,255,255,0.9)';
    mctx.lineWidth = 2;
    mctx.beginPath();
    track.points.forEach(([x, y], i) => {
      if (i === 0) mctx.moveTo(X(x), Y(y)); else mctx.lineTo(X(x), Y(y));
    });
    mctx.closePath();
    mctx.stroke();
    // start line tick
    const [fx0, fy0] = track.pointAt(0);
    mctx.fillStyle = '#fff';
    mctx.fillRect(X(fx0) - 2, Y(fy0) - 2, 4, 4);
    for (const car of race.cars) {
      if (car.retired) continue;
      mctx.fillStyle = car.isPlayer ? '#ffd23e' : car.color;
      mctx.beginPath();
      mctx.arc(X(car.x), Y(car.y), car.isPlayer ? 4 : 3, 0, Math.PI * 2);
      mctx.fill();
      if (car.isPlayer) {
        mctx.strokeStyle = '#fff';
        mctx.lineWidth = 1.5;
        mctx.beginPath(); mctx.arc(X(car.x), Y(car.y), 6, 0, Math.PI * 2); mctx.stroke();
      }
    }
  }
}
