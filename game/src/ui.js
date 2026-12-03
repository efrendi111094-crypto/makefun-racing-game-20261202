// ui.js — all DOM screens (title, track/car select, garage, results, standings,
// pause, help) and the in-race HUD. The canvas draws the world; this draws the chrome.
import { TRACKS, CARS, MODES, UPGRADES, fmtTime, carById, trackById } from './data.js';
import { Track } from './track.js';

const $ = (id) => document.getElementById(id);
const SCREENS = ['screen-title', 'screen-tracks', 'screen-cars', 'screen-garage', 'screen-results', 'screen-standings', 'screen-pause', 'screen-help'];

export class UI {
  constructor(hooks) {
    this.hooks = hooks; // {onMode, onTrack, onCar, onBuy, onNext, onRetry, onQuit, onResume, onRestart, onGarage, onHelp, onTitle, onMute}
    this.save = hooks.save;
    this.selectedMode = 'championship';
    this.selectedTrack = TRACKS[0];
    this.selectedCar = CARS[0];
    this.champ = null;
  }

  show(id) {
    for (const s of SCREENS) $(s).classList.toggle('hidden', s !== id);
    $('hud').classList.toggle('hidden', id !== null);
    if (id) $('hud').classList.add('hidden');
  }

  showHud() {
    for (const s of SCREENS) $(s).classList.add('hidden');
    $('hud').classList.remove('hidden');
  }

  // ---- title ----
  buildTitle() {
    $('title-credits').textContent = `${this.save.credits || 0} kredit`;
    const best = this.save.bestChamp;
    $('title-best').textContent = best
      ? `Kejuaraan terbaik: P${best.place} (${best.points} poin)`
      : 'Belum pernah menjuarai kejuaraan';
    const records = Object.entries(this.save.bestLaps || {});
    $('title-records').innerHTML = records.length === 0
      ? '<div class="muted">Belum ada rekor putaran — mainkan Time Trial!</div>'
      : records.map(([tid, t]) => `<div class="record-row"><span>${trackById(tid).name}</span><b>${fmtTime(t)}</b></div>`).join('');
    this.show('screen-title');
  }

  // ---- mode is chosen on the title screen; then track select ----
  buildTracks() {
    const grid = $('track-grid');
    grid.innerHTML = '';
    for (const t of TRACKS) {
      const len = Math.round(new Track(t).length);
      const best = this.save.bestLaps?.[t.id];
      const card = document.createElement('button');
      card.className = 'card track-card';
      card.innerHTML = `
        <div class="card-title">${t.name}</div>
        <div class="card-sub">${t.place} · ${(len / 1000).toFixed(2)} km · ${t.laps} putaran</div>
        <div class="card-desc">${t.desc}</div>
        <div class="chips">
          <span class="chip">${t.weather === 'rain' ? '🌧 Hujan' : '☀️ Cerah'}</span>
          <span class="chip">${t.time === 'night' ? '🌙 Malam' : t.time === 'dusk' ? '🌇 Senja' : '☀️ Siang'}</span>
          <span class="chip">${t.walls ? '🧱 Tembok' : '🌿 Rumput'}</span>
          ${best ? `<span class="chip best">Rekor ${fmtTime(best)}</span>` : ''}
        </div>`;
      card.onclick = () => { this.hooks.onTrack(t); };
      grid.appendChild(card);
    }
    $('tracks-heading').textContent = this.modeName() + ' — Pilih Trek';
    this.show('screen-tracks');
  }

  modeName() {
    return (MODES.find((m) => m.id === this.selectedMode) || MODES[0]).name;
  }

  // ---- car select ----
  buildCars() {
    const grid = $('car-grid');
    grid.innerHTML = '';
    for (const c of CARS) {
      const card = document.createElement('button');
      card.className = 'card car-card';
      const bar = (v, max) => `<div class="stat"><span>${''}</span><div class="bar"><i style="width:${Math.round((v / max) * 100)}%"></i></div></div>`;
      card.innerHTML = `
        <div class="car-swatch" style="background:${c.color};border-color:${c.accent}"></div>
        <div class="card-title">${c.name}</div>
        <div class="card-desc">${c.desc}</div>
        <div class="stats">
          <div class="stat-row"><label>Top speed</label>${bar(c.top, 70)}</div>
          <div class="stat-row"><label>Akselerasi</label>${bar(c.accel, 36)}</div>
          <div class="stat-row"><label>Cengkeraman</label>${bar(c.grip, 1.35)}</div>
          <div class="stat-row"><label>Drift</label>${bar(c.drift, 1.7)}</div>
          <div class="stat-row"><label>Nitro</label>${bar(c.nitro, 160)}</div>
        </div>`;
      card.onclick = () => { this.hooks.onCar(c); };
      grid.appendChild(card);
    }
    this.show('screen-cars');
  }

  // ---- garage ----
  buildGarage() {
    const list = $('upgrade-list');
    list.innerHTML = '';
    $('garage-credits').textContent = `${this.save.credits || 0} kredit`;
    for (const u of UPGRADES) {
      const lv = this.save.upgrades?.[u.id] || 0;
      const maxed = lv >= 3;
      const cost = maxed ? null : u.costs[lv];
      const afford = cost != null && (this.save.credits || 0) >= cost;
      const row = document.createElement('div');
      row.className = 'upgrade-row';
      row.innerHTML = `
        <div class="up-left"><div class="card-title">${u.name}</div><div class="card-desc">${u.desc}</div></div>
        <div class="pips">${[1, 2, 3].map((i) => `<span class="pip${i <= lv ? ' on' : ''}"></span>`).join('')}</div>
        <button class="btn small" ${maxed || !afford ? 'disabled' : ''}>${maxed ? 'MAX' : `Beli · ${cost} kr`}</button>`;
      row.querySelector('button').onclick = () => { this.hooks.onBuy(u, cost); };
      list.appendChild(row);
    }
    this.show('screen-garage');
  }

  // ---- results ----
  showResults(race, champ) {
    const r = race.results;
    $('results-title').textContent = r.playerPos === 1 ? '🏆 MENANG!' : `Finis P${r.playerPos}`;
    $('results-sub').textContent = `${race.trackDef.name} · ${this.modeName()}${r.newRecord ? ' · 🎉 REKOR BARU!' : ''}`;
    const rows = r.order.map((o) => `
      <tr class="${o.isPlayer ? 'me' : ''}${o.retired ? ' retired' : ''}">
        <td>P${o.position}</td><td><span class="dot" style="background:${o.color}"></span>${o.name}${o.isPlayer ? ' (Kamu)' : ''}</td>
        <td>${o.bestLap ? fmtTime(o.bestLap) : '—'}</td>
        <td>${o.retired ? 'Gugur' : o.finishTime != null ? fmtTime(o.finishTime) : '—'}</td>
      </tr>`).join('');
    $('results-table').innerHTML = `<table>
      <tr><th>Pos</th><th>Pembalap</th><th>Putaran terbaik</th><th>Waktu</th></tr>${rows}</table>`;
    $('results-credits').textContent = `+${r.credits} kredit · Total: ${this.save.credits} kredit`;
    if (r.fastestLap) $('results-fastest').textContent = `Putaran tercepat: ${fmtTime(r.fastestLap)} (${r.fastestLapDriver})`;
    else $('results-fastest').textContent = '';
    // next button label depends on championship progress
    const nextBtn = $('btn-next');
    if (champ && !champ.isDone()) {
      nextBtn.textContent = `Lanjut: ${champ.currentTrack().name} (${champ.round + 1}/6)`;
      nextBtn.classList.remove('hidden');
      $('btn-standings').classList.remove('hidden');
    } else if (champ && champ.isDone()) {
      nextBtn.textContent = 'Lihat Klasemen Akhir';
      nextBtn.classList.remove('hidden');
      $('btn-standings').classList.add('hidden');
    } else {
      nextBtn.classList.add('hidden');
      $('btn-standings').classList.add('hidden');
    }
    this.show('screen-results');
  }

  showStandings(champ, final) {
    const table = champ.table();
    $('standings-title').textContent = final ? '🏆 Klasemen Akhir Kejuaraan' : `Klasemen Kejuaraan (Ronde ${champ.round}/6)`;
    $('standings-table').innerHTML = `<table>
      <tr><th>#</th><th>Pembalap</th><th>Poin</th></tr>
      ${table.map(([name, pts], i) => `<tr class="${name === 'Kamu' ? 'me' : ''}"><td>${i + 1}</td><td>${name}${name === 'Kamu' ? ' (Kamu)' : ''}</td><td><b>${pts}</b></td></tr>`).join('')}
    </table>`;
    $('btn-standings-next').textContent = champ.isDone() ? 'Kembali ke Menu' : `Lanjut: ${champ.currentTrack().name}`;
    this.show('screen-standings');
  }

  showPause() { this.show('screen-pause'); }

  // ---- HUD (called every frame during a race) ----
  updateHud(race) {
    const p = race.player;
    const total = race.totalLaps;
    const lapShown = Math.max(1, Math.min(total, p.crossings || 1));
    $('hud-pos').textContent = `P${p.position}`;
    $('hud-pos-total').textContent = `/ ${race.cars.length}`;
    $('hud-gap').textContent = race.gapAhead != null ? `+${race.gapAhead.toFixed(1)} dtk di depan` : '';
    $('hud-lap').textContent = `LAP ${lapShown}/${total}`;
    $('hud-time').textContent = fmtTime(race.time);
    $('hud-best').textContent = p.bestLap ? `Terbaik ${fmtTime(p.bestLap)}` : '—';
    const kmh = Math.round(Math.abs(p.speed) * 3.6);
    $('hud-speed').textContent = String(kmh);
    $('hud-nitro-fill').style.width = `${Math.round((p.nitro / p.nitroMax) * 100)}%`;
    $('hud-nitro').classList.toggle('active', p.nitroActive);
    $('hud-track').textContent = `${race.trackDef.name} · ${this.modeName()}`;
    $('hud-wrongway').classList.toggle('hidden', !race.wrongWay);
    $('hud-drift').classList.toggle('hidden', !p.drifting);
    // countdown
    const cd = $('hud-count');
    if (race.state === 'countdown') {
      const n = Math.ceil(race.countdownT);
      cd.textContent = n >= 1 && n <= 3 ? String(n) : '';
      cd.classList.remove('hidden');
    } else if (race.state === 'racing' && race.time < 0.9) {
      cd.textContent = 'GO!';
      cd.classList.remove('hidden');
    } else {
      cd.classList.add('hidden');
    }
    // toasts: show the newest message for 2.5 s
    const toast = $('hud-toast');
    const msg = race.messages[race.messages.length - 1];
    if (msg && race.time - msg.t < 2.6) {
      toast.textContent = msg.text;
      toast.className = `toast ${msg.kind}`;
      toast.classList.remove('hidden');
    } else {
      toast.classList.add('hidden');
    }
    // finish banner
    $('hud-finish').classList.toggle('hidden', race.state !== 'finished');
  }

  setMuted(m) {
    $('btn-mute').textContent = m ? '🔇 Suara: Mati' : '🔊 Suara: Hidup';
  }
}
