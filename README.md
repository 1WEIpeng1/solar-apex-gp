# Solar Apex GP

[![make.fun · best-racing-game-20261202-2000](https://make.fun/badge/best-racing-game-20261202-2000.svg)](https://make.fun/bounty/best-racing-game-20261202-2000?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)
[![rank](https://make.fun/badge/best-racing-game-20261202-2000/1WEIpeng1/solar-apex-gp/rank.svg)](https://make.fun/bounty/best-racing-game-20261202-2000/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)
[![reward](https://make.fun/badge/best-racing-game-20261202-2000/1WEIpeng1/solar-apex-gp/reward.svg)](https://make.fun/bounty/best-racing-game-20261202-2000?utm_source=github&utm_medium=readme&utm_campaign=best-racing-game-20261202-2000)

A top-down 2D racing game for the [make.fun "Make the best racing game" bounty](https://make.fun/bounty/best-racing-game-20261202-2000).

Race the Helios Ring — a closed circuit with a hairpin, an S-curve and a long
straight — against five AI rivals over 3 laps. Brake early for the hairpin,
drift the S-curves, and save your nitro for the straight. Checkpoints keep
every lap honest: cut the course and the lap does not count.

## How to play

- Arrows / WASD — drive (up accelerate, down brake/reverse, left/right steer)
- Shift — nitro boost (refills over time and on each lap)
- P — pause, M — mute, R — restart after the race
- Space / click — start

Live position, lap times, speed in km/h, a nitro meter and a minimap stay on
screen; the interface never covers the road. Your best lap is remembered
between visits.

## Run it

```sh
node serve.ts
# open http://localhost:8080
```

Static files only: `game/index.html` opens in desktop Chrome and plays with no
network request. All art is drawn in code and all sound is synthesised with
WebAudio; there are no asset files to fetch.

## Entry

- Owner: 1WEIpeng1
- Referral: e9tba3gz
- Competition: best-racing-game-20261202-2000
- License: MIT

## Files

- `game/index.html` — the page
- `game/src/config.js` — tuning numbers, palette, drivers
- `game/src/random.js` — seeded RNG (mulberry32)
- `game/src/track.js` — Helios Ring: Catmull-Rom spline, checkpoints, decorations
- `game/src/world.js` — pure race logic: physics, AI, laps, positions
- `game/src/input.js` — keyboard input
- `game/src/audio.js` — synthesised engine, skid, beeps, chime and music loop
- `game/src/render.js` — canvas drawing, HUD, minimap, screens
- `game/src/shots.js` — deterministic screenshot staging (`?shot=start|play|end`)
- `game/src/main.js` — boot and the fixed-step loop
- `main.ts` — hands the game in (copies game/ and screenshots/, writes dossier.json)
- `serve.ts` — tiny static server for local play
- `screenshots/` — 1-play.jpg (cover), 2-start.jpg, 3-end.jpg
