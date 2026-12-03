// data.js — all content data for Senja GP: tracks, cars, drivers, upgrades, modes.
// Every name, track shape and stat here is original work for this game.

export const GAME_NAME = 'Senja GP';
export const GAME_TAGLINE = 'Balap senja di Nusantara — 6 trek, 8 mobil, 3 mode.';
export const SAVE_KEY = 'senjagp_save_v1';
export const POINTS_TABLE = [25, 18, 15, 12, 10, 8, 6, 4];

// ---- Tracks: closed loops of control points (world units, ~1 unit = 1 m) ----
// weather: clear | rain ; time: day | dusk | night ; walls: street circuits bounce
export const TRACKS = [
  {
    id: 'pantai',
    name: 'Pantai Senja',
    place: 'Pesisir Selatan',
    desc: 'Sirkuit pantai saat matahari terbenam. Lurusan panjang, chicane cepat, dan tikungan terakhir yang menguji rem.',
    points: [[120, 420], [320, 380], [520, 300], [700, 260], [880, 300], [1020, 380], [1080, 520], [1020, 660], [860, 720], [640, 700], [480, 760], [300, 720], [160, 640], [100, 520]],
    width: 17, laps: 3, weather: 'clear', time: 'dusk', walls: false,
    theme: 'beach', par: 48,
  },
  {
    id: 'kotatua',
    name: 'Kota Tua',
    place: 'Kota Tua, Jakarta',
    desc: 'Sirkuit jalanan di antara gedung kolonial. Tikungan 90 derajat beruntun — rem telat berarti menabrak tembok.',
    points: [[150, 200], [900, 200], [900, 700], [650, 700], [650, 500], [400, 500], [400, 700], [150, 700]],
    width: 15, laps: 3, weather: 'clear', time: 'night', walls: true,
    theme: 'city', par: 58,
  },
  {
    id: 'gunung',
    name: 'Gunung Kabut',
    place: 'Dataran Tinggi Dieng',
    desc: 'Hairpin demi hairpin menanjak di kabut. Hujan membuat aspal licin — ban bagus sangat terasa di sini.',
    points: [[150, 300], [450, 180], [750, 300], [950, 180], [1050, 420], [850, 550], [950, 750], [600, 700], [350, 780], [150, 600]],
    width: 16, laps: 3, weather: 'rain', time: 'day', walls: false,
    theme: 'mountain', par: 56,
  },
  {
    id: 'sawah',
    name: 'Sawah Sprint',
    place: 'Ubud, Bali',
    desc: 'Tikungan-S cepat di tengah hamparan sawah. Aliran yang mulus lebih cepat daripada pengereman keras.',
    points: [[100, 500], [300, 250], [550, 450], [800, 250], [1050, 450], [950, 650], [650, 600], [400, 700], [150, 650]],
    width: 16, laps: 3, weather: 'clear', time: 'day', walls: false,
    theme: 'rural', par: 50,
  },
  {
    id: 'pelabuhan',
    name: 'Pelabuhan Malam',
    place: 'Tanjung Perak',
    desc: 'Balapan malam di antara kontainer dan derek pelabuhan. Sweeper panjang dan lampu sorot di setiap tikungan.',
    points: [[200, 200], [800, 150], [1050, 350], [950, 600], [700, 750], [350, 700], [150, 500]],
    width: 18, laps: 3, weather: 'clear', time: 'night', walls: true,
    theme: 'harbor', par: 48,
  },
  {
    id: 'hutan',
    name: 'Hutan Hujan',
    place: 'Kalimantan',
    desc: 'Sirkuit paling berliku di kalender. Hujan deras, genangan, dan satu tikungan buta di tengah hutan.',
    points: [[200, 250], [500, 150], [800, 250], [950, 450], [750, 600], [850, 750], [500, 700], [250, 750], [150, 550]],
    width: 15, laps: 3, weather: 'rain', time: 'dusk', walls: false,
    theme: 'forest', par: 50,
  },
];

// ---- Cars: 8 original machines, each with a distinct handling personality ----
// top: top speed (m/s) ~ 56-68 ; accel: m/s^2 ; grip: steering authority ; drift: slide factor
export const CARS = [
  { id: 'garuda', name: 'Garuda GT', color: '#e5322d', accent: '#ffd23e', top: 62, accel: 27, grip: 1.00, drift: 1.0, nitro: 100, shape: 'gt', desc: 'Seimbang di semua hal. Pilihan aman untuk juara.' },
  { id: 'komodo', name: 'Komodo R', color: '#ff7a1a', accent: '#1a1a22', top: 68, accel: 22, grip: 0.90, drift: 0.9, nitro: 90, shape: 'proto', desc: 'Raja lurusan. Tercepat di trek lurus, butuh ruang untuk berbelok.' },
  { id: 'cendrawasih', name: 'Cendrawasih S', color: '#12b5a5', accent: '#ffffff', top: 60, accel: 33, grip: 1.05, drift: 1.0, nitro: 100, shape: 'gt', desc: 'Akselerasi kilat keluar tikungan. Kuat di sirkuit teknis.' },
  { id: 'badak', name: 'Badak Rally', color: '#3f9e3f', accent: '#ffe14d', top: 58, accel: 28, grip: 1.15, drift: 1.1, nitro: 110, shape: 'rally', desc: 'Cengkeraman super dan tidak takut rumput. Off-road hampir tidak melambat.' },
  { id: 'elang', name: 'Elang F1', color: '#e8e8f0', accent: '#e5322d', top: 66, accel: 24, grip: 1.28, drift: 0.8, nitro: 85, shape: 'f1', desc: 'Open-wheel presisi. Belok seperti di rel — kalau berani ngebut.' },
  { id: 'harimau', name: 'Harimau X', color: '#ffd23e', accent: '#111118', top: 64, accel: 26, grip: 0.95, drift: 1.2, nitro: 150, shape: 'muscle', desc: 'Tangki nitro terbesar. Boost panjang di setiap lurusan.' },
  { id: 'kancil', name: 'Kancil Mini', color: '#8b5cf6', accent: '#ffffff', top: 56, accel: 35, grip: 1.32, drift: 1.0, nitro: 100, shape: 'hatch', desc: 'Kecil, lincah, dan gesit. Raja tikungan sempit Kota Tua.' },
  { id: 'naga', name: 'Naga Drift', color: '#ff4d8d', accent: '#7df9ff', top: 61, accel: 25, grip: 0.92, drift: 1.6, nitro: 110, shape: 'touring', desc: 'Dibangun untuk meluncur. Drift lebih lama, lebih cepat, lebih gaya.' },
];

// ---- AI drivers: names, skill (pace factor), aggression, favourite line ----
export const DRIVERS = [
  { name: 'Raka', skill: 0.985, aggression: 0.85, car: 'komodo' },
  { name: 'Dewi', skill: 0.975, aggression: 0.7, car: 'elang' },
  { name: 'Bimo', skill: 0.965, aggression: 0.9, car: 'harimau' },
  { name: 'Sinta', skill: 0.955, aggression: 0.6, car: 'cendrawasih' },
  { name: 'Agus', skill: 0.945, aggression: 0.75, car: 'garuda' },
  { name: 'Maya', skill: 0.93, aggression: 0.5, car: 'badak' },
  { name: 'Joko', skill: 0.915, aggression: 0.65, car: 'naga' },
];

// ---- Upgrades: 4 lines x 3 levels, bought with race credits ----
export const UPGRADES = [
  { id: 'engine', name: 'Mesin', desc: '+4% kecepatan puncak / level', costs: [150, 300, 600] },
  { id: 'tires', name: 'Ban', desc: '+6% cengkeraman, lebih stabil off-road / level', costs: [150, 300, 600] },
  { id: 'nitro', name: 'Nitro', desc: '+40% kapasitas tangki nitro / level', costs: [150, 300, 600] },
  { id: 'aero', name: 'Aero', desc: '+5% akselerasi, +2% kecepatan puncak / level', costs: [150, 300, 600] },
];

export const MODES = [
  { id: 'championship', name: 'Kejuaraan', desc: '6 balapan, poin 25-18-15. Siapa juara Senja GP?' },
  { id: 'timetrial', name: 'Time Trial', desc: 'Sendirian, 3 putaran. Kejar rekor putaran terbaik.' },
  { id: 'elimination', name: 'Eliminasi', desc: '8 mobil. Tiap putaran, posisi terakhir gugur.' },
];

export function carById(id) {
  return CARS.find((c) => c.id === id) || CARS[0];
}
export function trackById(id) {
  return TRACKS.find((t) => t.id === id) || TRACKS[0];
}

// Seeded RNG (mulberry32) — deterministic race setups for screenshots and replays.
export function mulberry32(seed) {
  let a = seed >>> 0;
  return function () {
    a |= 0; a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function clamp(v, lo, hi) { return v < lo ? lo : v > hi ? hi : v; }
export function lerp(a, b, t) { return a + (b - a) * t; }
export function angleDiff(a, b) {
  let d = (b - a) % (Math.PI * 2);
  if (d > Math.PI) d -= Math.PI * 2;
  if (d < -Math.PI) d += Math.PI * 2;
  return d;
}
export function fmtTime(sec) {
  if (sec == null || !isFinite(sec)) return '--:--.---';
  const m = Math.floor(sec / 60);
  const s = sec - m * 60;
  return `${m}:${s.toFixed(3).padStart(6, '0')}`;
}
export function fmtGap(sec) {
  if (sec == null || !isFinite(sec)) return '';
  return `+${sec.toFixed(1)}`;
}
