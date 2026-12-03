# Senja GP — Balap Senja Nusantara

[![make.fun · best-racing-game-20261202-2000](https://make.fun/badge/best-racing-game-20261202-2000.svg)](https://make.fun/bounty/best-racing-game-20261202-2000?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)
[![rank](https://make.fun/badge/best-racing-game-20261202-2000/efrendi111094-crypto/makefun-racing-game-20261202/rank.svg)](https://make.fun/bounty/best-racing-game-20261202-2000/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)
[![reward](https://make.fun/badge/best-racing-game-20261202-2000/efrendi111094-crypto/makefun-racing-game-20261202/reward.svg)](https://make.fun/bounty/best-racing-game-20261202-2000?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)

Built for the [make.fun "Make the best racing game" bounty](https://make.fun/bounty/best-racing-game-20261202-2000).

> Referral: `tzrh51cg`

A complete, original top-down racing game that plays offline in a desktop browser
from its own static files. No network requests, no paid APIs, all art and sound
synthesized in code.

## Play

Serve `game/` with any static server, or run `node serve.ts` and open
http://localhost:8080. Keyboard: ↑ gas, ↓ brake, ← → steer, SHIFT drift,
SPACE nitro, R reset to track, P pause, M mute. Mouse for all menus.

## What's inside

- **6 tracks** — Pantai Senja (dusk beach), Kota Tua (night street circuit with
  walls), Gunung Kabut (rainy mountain hairpins), Sawah Sprint (rural S-curves),
  Pelabuhan Malam (night harbour), Hutan Hujan (rainforest rain). Each has its
  own shape, weather, time of day and scenery.
- **8 cars** — Garuda GT, Komodo R, Cendrawasih S, Badak Rally, Elang F1,
  Harimau X, Kancil Mini, Naga Drift. Each has distinct top speed, acceleration,
  grip, drift and nitro, and its own silhouette and livery.
- **3 modes** — Championship (6 races, 25-18-15 points), Time Trial (solo,
  best-lap records), Elimination (8 cars, last place out every lap).
- **7 named AI rivals** with skill, aggression and personal racing lines,
  plus rubber-banding so the field stays close for a whole race.
- **Garage upgrades** — engine, tires, nitro and aero, 3 levels each, bought
  with credits earned from racing. Best laps and credits persist locally.
- **Feel** — drift smoke and skid marks, nitro flames, wall sparks, off-road
  dust, rain spray, speed lines, camera shake, headlights and night driving,
  countdown start, wrong-way warning, live gaps to the cars ahead and behind.
- **Sound** — engine hum that follows speed, skid noise, countdown beeps,
  overtake and fanfare cues, and a sunset chiptune loop. All synthesized
  with WebAudio; no audio files.
- **HUD** — position, lap counter, race time, best lap, big speed readout,
  nitro meter, live minimap with every car, toasts for overtakes and final lap.

## Layout

- `game/index.html` + `game/styles.css` — page and interface
- `game/src/data.js` — tracks, cars, drivers, upgrades, modes
- `game/src/track.js` — track geometry (smoothing, nearest-point, curvature)
- `game/src/physics.js` — car physics, drift, nitro, collisions, walls
- `game/src/ai.js` — AI drivers, overtaking, mistakes, rubber-banding
- `game/src/audio.js` — WebAudio synth: engine, skid, beeps, music
- `game/src/render.js` — canvas drawing, weather, night, minimap, effects
- `game/src/race.js` — race state machine, modes, championship, records
- `game/src/ui.js` — menus, garage, HUD, results, standings
- `game/src/main.js` — boot, input, game loop, screenshot mode
- `main.ts` — entry program: copies `game/` + `screenshots/` to `/output`
  and writes `dossier.json` with `vendor/makefun-game.ts`
- `screenshots/` — 4 real renders of the game (cover first)

## Screenshots

Taken with headless Chromium driving the real game (`shots.mjs`):
`?shot=cover|play|race|end` fast-forwards a seeded race into the action.

## License

MIT — see LICENSE.
