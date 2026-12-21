# Kunkun Sky Courier

[![make.fun](https://make.fun/badge/best-flight-game-20261220-1200.svg)](https://make.fun/bounty/best-flight-game-20261220-1200)
[![rank](https://make.fun/badge/best-flight-game-20261220-1200/taczzzz/kunkun-sky-courier/rank.svg)](https://make.fun/bounty/best-flight-game-20261220-1200)
[![reward](https://make.fun/badge/best-flight-game-20261220-1200/taczzzz/kunkun-sky-courier/reward.svg)](https://make.fun/bounty/best-flight-game-20261220-1200)

An original, offline browser flight game built for the make.fun “Make the best flight game” bounty.

You are **Kunkun**, a cheerful yellow kangaroo courier flying a little propeller plane over a bright archipelago. Thread glowing delivery rings, collect fuel stars, drop parcels onto island **POST** pads, dodge storm clouds and birds, watch altitude, speed, fuel and hull gauges, a compass tape, route-progress pips and a next-ring guide arrow on the HUD, ride out crosswind gusts, skim storm clouds for near-miss bonuses, and complete three delivery routes before time runs out. Parcels float down under pink parachutes, hot-air balloons and a lighthouse dot the archipelago, and the landing gear drops on final approach.

## Play

Open `game/index.html` in a desktop browser, or serve the folder locally:

```sh
node serve.ts
# then open http://localhost:8080
```

No network requests, libraries, fonts or image assets are used: the aircraft, kangaroo pilot, islands, rings, clouds, runway and instruments are all drawn in code on a canvas, and sound effects are generated with WebAudio.

## Controls

- **Arrow keys / WASD** — steer, climb and descend
- **Mouse movement** — steer toward the pointer
- **Shift** — boost
- **Space / click** — drop a parcel
- **P / Esc** — pause
- **M** — mute
- **R** — restart
- **Enter** — start

## Routes

1. **Sunrise Post** — 8 rings
2. **Coral Express** — 10 rings
3. **Lantern Return** — 12 rings, evening light

Scoring rewards ring combos, parcel deliveries, fuel stars and time remaining. Storm clouds damage the hull; running out of fuel, hull or time ends the route.

## Entry structure

- `game/` — the playable static game (`game/index.html` plus `game/src/main.js`)
- `screenshots/` — four real renders of the game (title, flight, final approach, completion)
- `main.ts` — copies `game/` and `screenshots/` to the output directory and writes `dossier.json` with the vendored make.fun library in `vendor/makefun-game.ts` (unchanged from the kit)
- `shots.json` — deterministic screenshot staging queries (`?shot=start|play|landing|end&seed=7`)

## License

MIT. See `LICENSE`.
