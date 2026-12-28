# Handover, 28 December 2026

## Start here on a new computer
1. Install [Node.js](https://nodejs.org) 22 or newer and [Git](https://git-scm.com).
2. Open Claude Code in an empty folder and paste:

   > Clone https://github.com/eastworld-group/what-if-roads, read CLAUDE.md and HANDOVER.md, run the tests, open the site for me, then continue with "Next steps".

Python is only needed to rebuild map files (`scripts/requirements.txt`; `build_tiles.py` also needs tippecanoe, which is easiest through WSL on Windows).

## What works now
- Nine maps: all Metro Manila (main roads only), Makati, McKinley, Balintawak and QC Circle, Ortigas, C-5 North, BGC and C5, Circuit Makati, Nuvali.
- Build roads, bridges, tunnels, skyways, ramps and walk or bike bridges by dragging. Close roads, make them one-way, change lanes, limit vehicles, add U-turn slots, undo and reset.
- Typed requests such as "I want everything one way in Makati", and text to copy into any AI.
- Before and After replay, a verdict from three test days, and share links.
- Clean, Colours and Lane lines styles; flat, 3D and detailed buildings.
- 38 automatic checks pass.

## Results so far
| Idea | Result | Checked |
|---|---|---|
| All Makati one-way | trips 9.7% to 11.0% longer (13.7 to 15.1 min) | in the browser, 3 days |
| McKinley one-way to Ayala | 13.0% longer | 1 day |
| McKinley one-way to BGC | 3.0% longer | 1 day |
| Lawton to C-5 bridge | not clear either way (-1.4% to 0.0%) | 3 days, before the latest traffic changes; test again |

[UXsim](https://github.com/toruseo/UXsim), a separate open-source simulator, agreed on the direction for McKinley: about 21% longer towards Ayala and 2.5% longer towards BGC. That was also before the latest changes.

## Known problems
- The C-5 North example (NLEX Segment 8.2) clears about 2,236 buildings and has not been simulated. Fix or remove it.
- Balintawak only just settles (gap 0.046 to 0.056 in the last rounds). The Metro Manila map is slow and not confirmed to settle.
- All of Makati takes about 70 seconds on a 4-core machine.
- Not looked at yet: cars driving on raised bridges in 3D; the eye button after its hover fix.
- Existing bridges are not 3D yet; only new ones are.
- San Juan has no city outline, so "everything in San Juan" does not work. `scripts/build_places.py` failed because the map servers were down.
- Undecided: where the second Ortigas bridge should land. The Circuit Makati test was slow and needs another run.
- Confirm the licence of the Meta/CIESIN population data (believed to be CC BY 4.0).
- This project has no code licence yet. The owner needs to choose one before others can legally reuse the code. The map data stays under ODbL either way.

## Next steps
1. **Phase 1, building and look:** 3D for existing bridges, check cars on raised bridges, and the better look below.
2. **Phase 2, bottlenecks:** remove and move U-turns, easy "one lane" and "no right turn", Balintawak Cloverleaf and Walter Mart examples, a tunnel from Balintawak to QC Circle. EDSA U-turn openings near Balintawak: `1055616890000:0` and `1055616891000:0`.
3. **Phase 3, realism:** real lane counts, compare EDSA with MMDA counts, let local governments add their own traffic counts, all of EDSA one-way with U-turn slots, a faster Metro Manila map.
4. **Phase 4, sharing:** a short replay showing the percent saved.
5. **Phase 5:** full detail for all of Metro Manila, then mobile, then decide on other places.

## Game-level look
The owner wants a top-tier game look. Visitors use ordinary computers, so offer **Low, Medium and High** and pick a safe default. A strong graphics card is good for building and checking High, but test Low without it.

Ideas: soft shadows and ambient shading, day, sunset and night with street and vehicle lights, rain, water reflections, trees, road markings and signs, better jeepneys, buses and tricycles, construction effects and sound.

## Open-source things to try (check each licence first)
- Used now: MapLibre, PMTiles, three.js, Lucide icons, KayKit city models (CC0), Overture and OpenStreetMap data.
- [osm2streets](https://github.com/a-b-street/osm2streets): real lane and junction shapes.
- [SUMO](https://github.com/eclipse-sumo/sumo): a respected traffic simulator, for checking our results.
- [Kenney](https://kenney.nl/assets) and [Poly Haven](https://polyhaven.com): free models, textures and skies.
- Not usable: Sakay's transport data is not open.
