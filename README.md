# Paper Lift

A paper airplane party game for a TV or laptop, with phones as the controllers. Throw a paper plane, ride updrafts for more air, pop balloons for puffs, and spend the scraps you earn on better planes, higher launch spots and upgrades so every flight goes a little farther. Up to 4 players fly together.

Working name, not yet checked for conflicts.

## Play
- Big screen: open `index.html` (GitHub Pages). Phones scan the QR code or open `phone.html` and type the 4 letters.
- Phone: point it at the screen like a paper plane. Tip the nose up to climb, down to dive. Hold the big button to wind up, let go to throw, tap it in the air to puff. Recenter whenever level flight feels off.
- Keyboard: hold Space to wind up and let go to throw, W/S or arrows to climb and dive, Space in the air to puff, Enter to fly, H for the hangar, P to pause. Mouse and gamepads work too.

## Game Night (one remote for every game)
- Big screen: open `night.html`. Phones scan its code once and get `remote.html`, the Game Night remote, which stays connected all night.
- Point the phone at the screen and tap Center. The pointer moves a colored cursor (each player has their own color and shape). A clicks, Back is Escape in the game, the house button brings everyone back to the shelf.
- Games open inside the hub page (`?night=1`), so the phones never pair again. Each game's `net.js` hands its pad messages over to `night/bridge.js` there; a press on a menu button clicks it, a press anywhere else is the game's own button.
- Tuning (`night/aim.js`): about 36 degrees of turn crosses the screen at speed 1; pointing past an edge slides the center along so the cursor never gets lost; a one-euro filter on the big screen (Steadiness 1 to 5 on the phone); the spot you pressed on is held for 120 ms so the tap's jolt doesn't move it; presses snap to the nearest button within 36 px.
- Adding a game: call `nightRoom(onMsg, onState, adapt)` from its `joinRoom` when `inNight()`, with `adapt` turning `{ id, x, y, a, n }` into the game's pad message, and add a card with `data-game` to `night.html`.
- Party playlist (`night/party.js`): Start the party plays every `data-game` card once, in shelf order, with `?party=1` (Flapjack plays one round). When a match ends the game calls `nightResult(ranks)` from `night/bridge.js` with `[{ id: phone id, place }]`; the hub gives n points for 1st, n-1 for 2nd and so on, shows the scoreboard with a crown on the leader, then opens the next game. The house button ends the party. A game that never reports holds the party until the house button.
- Tests: `node night/tests/party.test.mjs`, `node night/tests/aim.test.mjs`, `DEV=/path/package.json node night/tests/night.test.mjs`, `DEV=... node night/tests/remote.test.mjs`.

## The loop
- **Updrafts** rise from grills, warm fields, silos, chimneys, steam vents and whale spouts. Fly into one and the air carries you up. Slow down with the nose a little up to stay in it longer. Catch the next one within 4 seconds to build a chain.
- **Balloons** give a burst of speed, lift your nose and give back a puff. In co-op, everyone in the air gets the puff.
- **Slipstream** (co-op): fly just behind a friend and you slip through the air more easily.
- **Scraps** come from distance, updrafts, chains, balloons and a perfect throw. Co-op flights add a bonus for each friend.
- **Hangar**: 5 planes (Notebook Dart, Wide Glider, Swift Fold, Kite Wing, Foil Comet), 5 launch spots (Backyard Fence 3 m, Barn Loft 9 m, Water Tower 20 m, City Rooftop 42 m, Lighthouse Cliff 70 m) and 5 upgrades (Rubber Band Launcher, Crisper Folds, Updraft Fins, Extra Puff, Paperclip Nose).

## Code
- `js/sim.js`: flight model, updrafts, balloons, world generation. Pure logic, runs in tests.
- `js/data.js`: planes, spots, upgrades, scraps.
- `js/scene.js`: the 3D world with three.js (vendor/three.module.min.js r170, MIT): sky, ground, scenery, updraft columns, balloons, planes, chase cameras and split screen. All shapes and small canvas textures, no art files.
- `js/point.js`: point-the-phone-like-a-remote steering and the phone's screen lock. `js/planeicon.js`: the flat plane picture used in the hangar and on the phone.
- `js/sound.js`: Web Audio synth sounds (no audio files).
- `js/main.js`: big-screen game, hangar, pairing. `phone.html`: the controller.
- `js/net.js`: phone pairing, shared with Octopi in the Neighborhood (same relay, topic `planes/v1`).
- Vendor: `vendor/qrcode.js` (MIT).

## Tests
Need `jsdom` and `canvas` from npm somewhere; point `DEV` / `CANVAS_FROM` at that folder's package.json.
```
node tests/balance.test.mjs
node tests/town.test.mjs
DEV=/path/package.json node tests/smoke.test.mjs
DEV=/path/package.json node tests/phone.test.mjs

```

## Real towns
Type a town or address on the title screen. The game looks it up with OpenStreetMap's Nominatim, loads the buildings, streets, parks, water and parking lots within 700 m from the Overpass API, and builds them around the launch spot. Buildings are solid. Updrafts rise off parking lots, big roofs and parks. A loaded town is remembered in the browser. Map data © OpenStreetMap contributors (ODbL), credited on screen whenever a town is loaded. This needs the GitHub Pages version (the claude.ai preview can't reach the map servers).
- Release: run sh tools/bump.sh before pushing code changes.

## Free fly
No scores and no crashes: bounce off walls, skim the ground, and use an endless rubber band propeller to explore your town.

## Road trips
Pick a destination on the title screen and the plane flies itself there along the highways, over real towns and buildings, day into night, with changing weather (rain on the window, storms with thunder), birds and the odd hot air balloon. Steer or climb any time and it finds the road again. `C` changes the view, `[` and `]` change the speed, and phones get the same buttons. Continue trip picks up where you left off.

- Ground and buildings: OpenMapTiles vector tiles from [OpenFreeMap](https://openfreemap.org) (free, no key, no request limits; attribution shown on screen), decoded in a worker (`js/vtworker.js`) with the vendored `pbf`, `@mapbox/vector-tile`, `@mapbox/point-geometry` and `earcut` (licenses in `vendor/vt/LICENSES.txt`).
- Route: one driving route per trip from the FOSSGIS OSRM server (`routing.openstreetmap.de`, light use, one request), with a straight great-circle course if it can't load.
- Autopilot, route following and tile math: `js/journey.js`, tested in `tests/journey.test.mjs`.

Map data © OpenStreetMap contributors · © OpenMapTiles · OpenFreeMap.

## Offline
Open the game once with internet and it keeps a copy of all its files on that device (`sw.js`, written by `tools/bump.sh`), so after that it loads and plays with no internet: the made-up world, free fly, the hangar and every town you've flown before (the home town and the last 8 towns stay saved, with the stretches you flew past). Things that still need internet: loading a new town, road trips (map tiles and the route) and pairing phones (they meet on the pairing server). Keyboard, mouse and gamepads work offline.

## Privacy
No analytics, no tracking, no accounts. Progress stays in the browser. The font ships with the game, so no font request goes out. The only outside requests are the ones a feature needs: map servers when you load a new town or start a road trip, and the pairing server when phones join.

## Game Night and Flapjack Stack
- `night.html`: the Game Night page, a Play button for each party game.
- `games/flapjack/`: Flapjack Stack, a 1 to 4 player one-button party game. A pancake slides over your plate; drop it. Whatever hangs over is sliced off, a miss topples the stack and you start again on a fresh plate, three perfect drops in a row butter it wider, and your tallest stack in 60 seconds is your score for the round. Three rounds make a match. Join with a phone (scan the QR), the keys A, F, J and L, a gamepad button or a click; bots fill empty seats. Phones use the same pairing server with the topic `flapjack/v1`. Tests: `node games/flapjack/tests/sim.test.mjs` and `DEV=/path/package.json node games/flapjack/tests/smoke.test.mjs [folder for pictures]`.
