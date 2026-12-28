# Handover, 28 December 2026

## Start here on a new computer
1. Install [Node.js](https://nodejs.org) 22 or newer and [Git](https://git-scm.com).
2. Open Claude Code in an empty folder and paste:

   > Clone https://github.com/eastworld-group/what-if-roads, read CLAUDE.md and HANDOVER.md, run the tests, open the site for me, then continue with "Next steps".

Python is only needed to rebuild map files (`scripts/requirements.txt`; `build_tiles.py` also needs tippecanoe, which is easiest through WSL on Windows).

## Two sessions work on this project
- **Cloud:** the site's code, on `main`.
- **The owner's PC (RTX 3070):** 3D models and renders only (owner's decision, 28 December 2026). The cloud session does everything else. It works on the branch `pc-art`. Its lists are `docs/PC-TASKS.md` and `docs/PC-PHASES.md`, and its results are in `docs/PC-RESULTS.md`. The cloud session merges `pc-art` into `main`.

## What works now
- The site is published: https://eastworld-group.github.io/what-if-roads/
- Nine maps: all Metro Manila (main roads only), Makati, McKinley, Balintawak and QC Circle, Ortigas, C-5 North, BGC and C5, Circuit Makati, Nuvali.
- **Every street in Metro Manila** (271,090 roads): stored in 248 small squares in `public/streets/` (`scripts/build_streets.py`). `src/region.ts` joins the squares around a point into a full map about 5 km across. People get there with the search box (26,939 street names), the city list, or "Open every street" when they zoom in. The whole-Metro map still tests main roads only.
- **Live traffic:** cars move as soon as a map opens. Three workers follow every change. Each round is shown as a day in which drivers adapt, so a first number appears within seconds. The final verdict is the same as a normal test.
- **Building:** roads, bridges, tunnels, skyways, ramps, walk or bike bridges, U-turn slots and traffic lights by dragging or clicking. Close roads, one-way, lanes, vehicle limits, ban single turns or every left or right turn, remove or move mapped U-turns, undo and reset.
- **Saving** (`src/saves.ts`): Save keeps an idea in the browser under "My ideas", its WIR- code opens it on any computer, and New idea starts clean (Undo brings the last one back).
- **Traffic on the map** (the owner dislikes many small moving arrows): smooth green, amber and red bands on each side of the road, thicker where it is worse, with the speed written on slow roads. A few long white arrows, centred on the bands, show direction; keep them few and calm. Cars appear only up close. Our own colours, not copied from any map app.
- **Lanes:** real counts from OpenStreetMap, put into the finished files by `scripts/apply_lanes.py` without changing any road. 80 to 100% of main roads in the detailed maps have one. "Our estimate" shows in the road menu elsewhere.
- **Speeds:** cars slow down as a road fills (`CROWD`), and streets are slower than their limit (`STREET_PACE`). The evening rush was set against the published 15 to 19 km/h average for Manila in 2025; check with `npm run pace -- makati evening`. The Metro Manila map has main roads only, so it gets more trips (`MAIN_ONLY`). Its streets average about 21 km/h, and it does not settle.
- **Time of day:** morning rush, midday, evening rush, late evening, midnight (`TIMES` in `src/sim/assumptions.ts`). Only the evening rush was set against a published number.
- **Queues:** `gather` in `src/ui/mapview.ts` draws cars driving up to a queue, stopping behind the one ahead and moving up. The number drawn follows the test, up to 16 for each recorded vehicle on High.
- **More tools:** roundabout (a real one-way ring, `size` in metres), bus lane (one lane each way for buses and jeepneys), and three shortcuts: Avenue, Underpass and Wider road (`AS` in `src/main.ts`). A wider road does not count the land it needs.
- **View:** Map (plain), Top (white blocks from above, the owner's choice) and 3D, always in sight. The brown colours seen from the air are under the eye button, only in Top.
- **Edge of the map:** drivers can turn back beyond it (`TURN_BEYOND`), so closing one U-turn no longer traps half the map. Trips that can no longer be made are left out of both times, and the live card says so.
- **One side only:** a road, bridge, tunnel or skyway drawn along one side of a divided road stays on that side and runs one-way with its traffic (`sameSide` in `src/turns.ts`).
- **Road check:** `npm run check -- makati evening` compares roads with counts printed in the news (`tools/known.json`). First result: EDSA, C-5, Quezon and Commonwealth Avenues carry only about a third to a half of the published vehicles, although speeds are about right. The likely cause is that jams form too easily at some junctions. This is the next accuracy job.
- **Report:** "Report to print" after a test gives a page for meetings, with a spreadsheet file of road numbers. "Save a picture" saves the view. Clicking a road shows its vehicles an hour and speed in the test.
- **People within reach:** a new walking bridge shows how many more people live within 15 minutes on foot or 10 by bike (`People` in `src/sim/active.ts`). It counts homes, not customers.
- **Buildings over roads,** such as EDSA stations, stand on pillars (`spans_` in `src/ui/mapview.ts`).
- **Delete:** click any marker or new road of your own to delete it.
- **What changed:** a switch on the live card shows roads that gain cars (solid purple) and lose cars (dashed green) after a change. Differences under 90 cars or 15% are left out as chance.
- **Speed of time:** real time, 10 times faster, or 1 minute per second.
- **Click a road** with no tool chosen and a menu opens there: one-way, lanes, speed, vehicles, close.
- **Cars:** each vehicle in the test stands for several real ones. Up close they are all drawn, so roads look as full as the test says. 30 vehicle looks from the PC (`LOOKS` in `src/ui/deck.ts`; the mix is our own guess and only changes looks, not results). Light `_far` files load first and are used far away and on Low; detailed ones follow. The bicycle and train files are not used yet.
- **Old tabs:** `version.json` lets an open tab notice a newer build and offer "Update now".
- **Typed requests**, such as "no right turn from Ayala Avenue into Makati Avenue" or "no U-turns on EDSA", and text to copy into any AI.
- **3D:** existing bridges and flyovers are raised (`src/ui/lift.ts` works out believable heights), and cars drive on them. 30,668 buildings have their real height from OpenStreetMap (`scripts/build_heights.py`); the rest are drawn low. Day, sunset, night and rain, shadows, park trees, street lights, headlights and lit windows. The Metro Manila map reads its buildings from the background map.
- **Roads:** zoomed in, streets are drawn at their real width in metres (`pave` in `src/ui/mapview.ts`). Roads side by side share the room between them, and new raised roads are cut to the edge of the road they join. Moving arrows show which way traffic flows.
- **Drawing:** click the start and the end, then drag the road to bend it. A guide on the map shows Build it (Enter) and Cancel (Esc).
- **Detail:** Low, Medium and High. Medium is the default, weak computers start on Low, and a slow replay steps down by itself unless the visitor chose a level. Trees, street lights, shadows and names can be switched off under the eye button.
- **Top view:** the Top button looks straight down in colours seen from the air. It is drawn from our own 3D city.
- **Satellite photo** (`public/sat/`, made by `scripts/build_satellite.py`): real Sentinel-2 pictures blended from clear days, 10 metres to a dot, under the roads in Flat, 3D or Top. Sharper photos would need an account and a key (Esri).
- **Style:** an architect's model: white buildings with their real outlines, flat roofs, quiet map colours. The owner does not want a cute look.
- **Look:** a first screen over live 3D Makati, a floating panel, a tool dock along the bottom, and Overpass lettering.
- **Results:** Before and After replay, a verdict from three test days, share links, a short video made in the browser, and sounds (off until turned on).
- 60 automatic checks pass.

## Results so far
All from 28 December 2026, late, evening rush, one test day. Earlier numbers no longer apply, because a false second red light inside big junctions was removed.

| Idea | Trips | Settled (0.05 or less) |
|---|---|---|
| All Makati one-way | 33.8% longer | no, 0.080 |
| McKinley one-way to Ayala | 7.0% longer (6.8% to 8.6% over three days) | yes |
| McKinley one-way to BGC | 8.0% longer | yes |
| Lawton to C-5 bridge | 0.7% longer, no real difference | yes |
| Second Ortigas bridge | 1.6% shorter, no real difference | yes |
| Bypass behind QualiMed | 3.3% longer | yes |
| Bridge to UST Santa Rosa | 2.5% longer, no real difference | yes |
| Bike and foot bridge to Circuit | -4.2%, 1.3% and 2.9% on three days: no real difference for cars. People within 15 minutes on foot of the mall: about 32,100 before, 46,300 after | no, 0.17 |
| Tunnel from Balintawak to QC Circle | 10.7% shorter | no, 0.088 |
| Close both EDSA U-turns | 4.4% longer | no, 0.103 |
| Move the EDSA U-turns | 14.3% longer | no, 0.151 |
| Finish NLEX Segment 8.2 | not run again yet: over 110 seconds a day | |

**C-5 at R. Lanuza Avenue** (`npm run junction`), three days each: no lights +9% to +27%, large roundabout +29% to +35%, no left turn +3% to +13%, two underpasses +1% to +7%, one more lane -1.5% to -3.5% (close to chance), bus lane unclear. Its mapped lights are doing their job.

**How much is chance:** changes that should do nothing move one test day by about 1%. So under 3% is not called better or worse (`REAL_CHANGE`).

One test day is not enough for a verdict. The site always runs three.

[UXsim](https://github.com/toruseo/UXsim), a separate open-source simulator, agreed on the direction for McKinley in an earlier version.

## Known problems
- The C-5 North example (NLEX Segment 8.2) clears about 2,236 buildings. One test day: 1.8% shorter, not settled (gap 0.056), with 6% of trips still stuck.
- Some areas are hard to settle. San Juan has a gap of 0.13 before any change, so its numbers are rough, and the site says so.
- High detail has not been seen on a real graphics card. Everything was checked with software graphics only. The PC session does this check.
- Sounds were wired in but nobody has listened to them inside the site.
- On phones the site works, but it was only looked at in one size.
- The Metro Manila map is slow to test and not confirmed to settle. McKinley one-way to Ayala does not fully settle (gap 0.08).
- Bridge heights are worked out, not measured. Tree and street light positions are only for looks.
- Undecided: where the second Ortigas bridge should land. The Circuit Makati test needs another run.
- Confirm the licence of the Meta/CIESIN population data (believed to be CC BY 4.0).
- This project has no code licence yet. The owner needs to choose one. The map data stays under ODbL either way.

- No file on the site may end in `.bin`, `.mp3`, `.ogg`, `.zip` or `.mp4`: download managers on visitors' computers grab those and open a window for each.

## Audit, 28 December 2026
1. **Accuracy:** only the average speed was set against a published number. No single road is checked. Use openly published counts only, and never ask MMDA or an LGU.
2. **Settling:** 5 of the 12 ideas do not fully settle at rush hour, nor does the Metro Manila map.
3. **Waiting:** large maps can take most of a minute to settle on a slow computer. An early "about N min so far" now shows first.
4. **Weak computers:** without a graphics card 3D is too slow (about 6 frames a second). Start those in Flat.
5. **From the PC's look check:** street names lie across towers, stations block EDSA like walls, and night is too evenly lit.
6. **Code licence:** still to be chosen by the owner.
7. **Phones, last:** the owner wants the desktop website first. Basic layout is fixed; drawing roads by touch still needs a real test.

## Next steps
1. **Realism (Phase 3):** real lane counts from open data (no requests to MMDA or any LGU), all of EDSA one-way with U-turn slots, jeepney and bus routes if an open licence allows, a faster Metro Manila map.
2. **More fun:** the PC's building kit, stations and trains, construction vehicles while a road is built, water that moves.
3. **Coverage (Phase 5):** full street detail is done. Next: phones, then decide on Rizal, Cavite, Laguna and Bulacan.

## Open-source things to try (check each licence first)
- Used now: MapLibre, PMTiles, three.js, Lucide icons, Overture and OpenStreetMap data.
- [osm2streets](https://github.com/a-b-street/osm2streets): real lane and junction shapes.
- [SUMO](https://github.com/eclipse-sumo/sumo): a respected traffic simulator, for checking our results.
- [Kenney](https://kenney.nl/assets) and [Poly Haven](https://polyhaven.com): free models, textures and skies.
- Not usable: Sakay's transport data is not open.
