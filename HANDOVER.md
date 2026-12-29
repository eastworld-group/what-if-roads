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
- **Road check:** `npm run check -- makati evening` compares roads with numbers printed in the news (`tools/known.json`). Busy parts, vehicles an hour each way (29 December 2026, 10 to 30 rounds), with the published low end in brackets: EDSA in Makati 5,889 (6,000), EDSA at Balintawak 6,659, EDSA on the BGC map 5,669, C-5 4,910 (5,013), Commonwealth 7,764 and 9,705 on two maps (8,568). Low: Quezon Avenue 4,544 (6,562), EDSA on the C-5 North map 4,893, Taft 1,534 (2,821).
- **Checked against OpenStreetMap** (`scripts/apply_osm.py`, data of 28 December 2026): about 10,000 main road pieces carried the number of a highway route instead of their own, so real routes and turn bans never reached them. They now have their real number in `scripts/ways.json` (saved ideas keep the old ones). This also added about 440 turn bans on the ready-made maps and 414 on the street maps, and made about 180 and 197 two-way pieces one-way. Running it again changes nothing. About 1,300 pieces at the edges of the Metro Manila map are still unknown. Google Maps is not used for data: its terms forbid it and it does not mix with OpenStreetMap's licence.
- **Great roads** (`GREAT`, `GREAT_USE`, `STAY` in `src/sim/assumptions.ts`): the map files C-5, Commonwealth and Quezon Avenue under an ordinary class, so they used to enter a map less than half full. They now come in nearly full, and part of the passing traffic stays on its road to the other side. Expressways keep the usual share. The two numbers were chosen against the published counts above.
- **What fixed the big roads:** junction pieces a few metres long used to hold only a few cars and froze everything behind them (`LEAST_ROOM`). Drivers avoid small streets more (`SMALL_STREET`), roads enter the map fuller (`EDGE_USE`), and arrivals cannot be far above what the same road carries further on (`ahead` in `src/sim/demand.ts`). Average speeds are now 13 to 24 km/h by map, a bit faster than the published 15 to 19. More rush-hour cars bring speeds closer but settle worse, so that was not done.
- **Ramps:** click your own skyway or bridge, or a real raised road, then "Down ramp here" or "On-ramp here". Raised roads are clicked where they appear on screen (`aloft` in `src/ui/mapview.ts`). A ramp must end on a road.
- **Going underground** (`src/ui/dive.ts`, `pit` in `src/ui/deck.ts`): tunnels and underpasses, new ones and the real ones OpenStreetMap marks as below the street, have an open way down with walls and a dark mouth. Cars drive down and disappear. The hole is cut with the stencil buffer. Depth (5.6 m) and slope are only for looks. A new tunnel must be under before the first street it passes, and buildings standing on its two ramps must be cleared.
- **Trains** (`src/ui/rails.ts`, `public/data/rails.json`, made by `scripts/build_rails.py`): real tracks from OpenStreetMap, raised or underground where it says so. Trains run on LRT-1, LRT-2 and MRT-3, evenly spaced and only for looks. MRT-7 has tracks but no trains until it opens (last reported target: second quarter of 2027). They can be switched off under the eye button.
- **Jeepneys that stop:** 752 real routes, 344 of them jeepneys, from OpenStreetMap (`public/data/routes.json`, `scripts/build_routes.py`, `src/routes.ts`). Only routes that volunteers have mapped are there. Stopping jeepneys take part of the kerb lane (`kerbLoss`, from the US Highway Capacity Manual's bus-blockage rule). Ten jeepneys an hour for each route is a guess.
- **City game** (`src/game.ts`, the game part of `src/main.ts`): 2027 to 2031, a budget, people's support, four goals and a final mark. Traffic grows 3% a year. It can be played on `PLAYABLE` maps only, where an A+ was reached with `npm run play`. **Roads only:** the owner does not want towers, homes or shops that grow. Prices and support are made up. The game is kept in this browser.
- **First steps:** a small guide for newcomers, gone once they have tested an idea.
- **People** on the pavements (`pavements`, `strollers` in `src/ui/mapview.ts`), only for looks, not on Low detail.
- **Light timer:** under Change, or by clicking a road beside a light. It sets green seconds for the biggest road and for the rest (`timer` edits, `greens` in `src/sim/junctions.ts`). Lights within 45 m (`LIGHT_M`) work as one. The countdown on the map is only for looks: cars in the test pass at an average rate and do not stop and go with it.
- **Rules:** number coding (lift it, or odd-even), loading bays, and longer green for one road.
- **Sun:** its real direction over Manila for the chosen time, from SunCalc (BSD). By day it is kept high, so the city stays white.
- **Level of service:** clicking a road shows a letter from A to F and how much of its room is used.
- **Side view:** while drawing a bridge, skyway, ramp or tunnel, the panel shows its climb or dive and the roads it passes (`profile` and `slice`).
- **The PC's street models:** traffic lights at mapped lights, shelters at mapped bus stops (`public/data/stops.json`, made by `scripts/build_stops.py`), raised stations where a named station has the road running lengthwise below it, barriers and cones on closed roads, a sign at new roads, diggers and rubble while something is built, and the walking bridge from ready-made pieces.
- **Tools are sorted by what they do** (on the ground, go over, go under, at a junction), with a line of help on hover.
- **Changing a built road:** click it, then "Change its path or make it longer" (`reshape` in `src/main.ts`). Nothing is built until "Build it" is pressed.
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
- 70 automatic checks pass.

## Speed and false jams (29 December 2026)
The owner said testing was very slow and suspected bugs. There were some, and they were the main reason traffic never settled:
- **Roads that only cut a corner of a map** sent all their cars into its small streets. Now most drive straight on (`CLIP_M`, `CLIP_STAY` in `src/sim/assumptions.ts`, `clip` in `src/sim/demand.ts`). Expressway cars mostly stay on the expressway (`EXPRESS`). These shares are guesses.
- **Roads that leave the map and come back**, such as the Skyway near Circuit, ended at a false dead end and pushed every car down one ramp. `join` in `src/region.ts` keeps the outside part, and `ONWARD` in `src/sim/network.ts` joins the two ends on the ready-made maps.
- Average rush-hour trip on the Circuit street map: 38 minutes before the fixes, about 18 after. On the ready-made Circuit map: 43 before, 18 after.
- **Rounds:** drivers with more to gain switch first, and learn faster in the first days after a change (`src/sim/assign.ts`). A test stops when the gap is small and the average trip has stopped moving, usually after 20 rounds, not 48. Never let it stop earlier than `LEARN` (10): at 6 rounds some ideas looked 5% worse than they were.
- Times are averaged over the last 4 rounds on both sides, because one round is partly luck.
- `src/sim/queue.ts` uses flat lists (about 1.4 times faster). Walking shifts only look at trips the new link can help (5 seconds became 0.1).

## Magnets, U-turns and the project report
- **Magnets:** new roads pull to a road from 46 pixels away and to a corner from 26 (`joinAt`, `PULL`, `CORNER` in `src/main.ts`). A blue ring and a lit road show where they join. An end within 150 metres of a road is carried on to it when built (`finish`, `REACH`).
- **U-turn slot:** the owner found this very hard, so keep testing it with beginners. The ring shows both sides, big roads pull first, one-way streets are passed over (`slotAt`, `across` in `src/turns.ts`), and one click builds. It is also in the menu of any road.
- **Report:** starts with the person's own project: what it links, who uses it, their trip before and after, and nearby streets (`src/project.ts`, `lead`, `story_`, `card_`). The whole map comes second. If an idea makes the whole map worse, that is still the headline.

## Results so far
All from 29 December 2026, after the false jams were fixed (see "Speed and false jams"). Evening rush, one test day. Earlier numbers no longer apply.

| Idea | Trips | Settled (0.05 or less before and after) |
|---|---|---|
| All Makati one-way | 23.1% longer | yes |
| McKinley one-way to Ayala | 8.5% longer | yes |
| McKinley one-way to BGC | 3.7% longer, close to chance | yes |
| Lawton to C-5 bridge | 3.0% longer, close to chance | yes |
| Second Ortigas bridge | no difference | yes |
| Bypass behind QualiMed | no real difference | yes |
| Bridge to UST Santa Rosa | 3.7% longer, close to chance | yes |
| Bike and foot bridge to Circuit | 1.1% longer, no real difference for cars; nobody is left stuck any more | yes |
| Tunnel from Balintawak to QC Circle | 5.8% shorter | yes |
| Close both EDSA U-turns | no real difference | yes |
| Move the EDSA U-turns | 2.4% longer, no real difference | almost, 0.052 |
| Finish NLEX Segment 8.2 | 1.7% shorter, no real difference | yes |

**Rules for everyone, Makati** (before the great roads were changed, so run again before quoting): lifting number coding +19% to +22%, odd-even coding -22% to -26%, loading bays no real difference.

**C-5 at R. Lanuza Avenue** (`npm run junction`), three days each: see `docs/AUDIT-PLANNER.md`. Two underpasses, one more lane and a bus lane make no real difference. No lights, no left turn and a large roundabout are worse.

**How much is chance:** changes that should do nothing move one test day by about 1%. So under 3% is not called better or worse (`REAL_CHANGE`).

One test day is not enough for a verdict. The site always runs three.

[UXsim](https://github.com/toruseo/UXsim), a separate open-source simulator, agreed on the direction for McKinley in an earlier version.

## Known problems
- The C-5 North example (NLEX Segment 8.2) clears about 2,236 buildings. See the results table.
- Some areas are hard to settle. San Juan has a gap of 0.13 before any change, so its numbers are rough, and the site says so.
- High detail has not been seen on a real graphics card. Everything was checked with software graphics only. The PC session does this check.
- Sounds were wired in but nobody has listened to them inside the site.
- On phones the site works, but it was only looked at in one size.
- The Metro Manila map is slow to test and not confirmed to settle.
- Bridge heights are worked out, not measured. Tree and street light positions are only for looks.
- Undecided: where the second Ortigas bridge should land. The Circuit Makati test needs another run.
- Confirm the licence of the Meta/CIESIN population data (believed to be CC BY 4.0).
- This project has no code licence yet. The owner needs to choose one. The map data stays under ODbL either way.

- No file on the site may end in `.bin`, `.mp3`, `.ogg`, `.zip` or `.mp4`: download managers on visitors' computers grab those and open a window for each.

## Audit, 28 December 2026
1. **Accuracy:** a few big roads are now checked against published numbers, and several are still low. Use openly published counts only, and never ask MMDA or an LGU.
2. **Settling:** 4 of the 12 ideas do not settle at rush hour and 2 more miss by a hair, nor does the Metro Manila map.
3. **Waiting:** large maps can take most of a minute to settle on a slow computer. An early "about N min so far" now shows first.
4. **Weak computers:** without a graphics card 3D is too slow (about 6 frames a second). Start those in Flat.
5. **From the PC's look check:** street names lie across towers, stations block EDSA like walls, and night is too evenly lit.
6. **Code licence:** still to be chosen by the owner.
7. **Phones, last:** the owner wants the desktop website first. Basic layout is fixed; drawing roads by touch still needs a real test.

## Next steps
Go on with the list in `docs/AUDIT-PLANNER.md`: people crossing, results in people, flood warnings.
1. **Realism (Phase 3):** real lane counts from open data (no requests to MMDA or any LGU), all of EDSA one-way with U-turn slots, jeepney and bus routes if an open licence allows, a faster Metro Manila map.
2. **More fun:** the PC's building kit, stations and trains, construction vehicles while a road is built, water that moves.
3. **The PC's models:** street details (`s_*`), walking bridge pieces (`s_walkbridge_*`), building works (`w_*`) and the stations are in the site. Not used yet: footbridge, railing, planter, bench, bollard, stairs and the building kit (`b_*`). How to place them is in `docs/PC-RESULTS.md`, section 12.
4. **Coverage (Phase 5):** full street detail is done. Next: phones, then decide on Rizal, Cavite, Laguna and Bulacan.

## Open-source things to try (check each licence first)
- Used now: MapLibre, PMTiles, three.js, Lucide icons, Overture and OpenStreetMap data.
- [osm2streets](https://github.com/a-b-street/osm2streets): real lane and junction shapes.
- [SUMO](https://github.com/eclipse-sumo/sumo): a respected traffic simulator, for checking our results.
- [Kenney](https://kenney.nl/assets) and [Poly Haven](https://polyhaven.com): free models, textures and skies.
- Not usable: Sakay's transport data is not open.
