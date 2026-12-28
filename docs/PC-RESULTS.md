# Results from the owner's PC

Answers to `docs/PC-TASKS.md`. Work is on the branch `pc-art`.

| Task | State |
|---|---|
| 1. Set up | Done |
| 2. Philippine vehicles | Done, then redone in the new style (section 6) |
| 3. City pieces | Done, 5 models |
| 4. Sounds | Done, 6 sounds |
| 5. Speed and look check | Done: speed for Makati, and twelve pictures (section 7) |
| 6. MMDA traffic counts | Cancelled by the owner |

**Progress:** items 1 to 4 of the newest list are done (section 12): street details, walking bridge, building works, shorter station. Next: item 5, the day and night pictures, then extra 3D models.

## 1. Set up (28 December 2026)
Windows 10, RTX 3070 with 8 GB, graphics driver 560.94. This PC has no winget, so everything came from the makers' own sites, and each download's fingerprint (or signature) was checked. Nothing needed administrator rights.

| Tool | Version | Licence | Where |
|---|---|---|---|
| Git for Windows | 2.56.1.2 | GPL-2.0 | `%USERPROFILE%\Tools\Git` |
| Node.js | 26.15.1 LTS | MIT | `%USERPROFILE%\Tools\node` |
| Blender | 5.2.6 LTS | GPL | `%USERPROFILE%\Tools\blender` |
| Playwright with Chromium | 1.66.1 | Apache-2.0 | `%USERPROFILE%\Tools\playwright` |
| gltf-validator (checks model files) | 2.0.0-dev.3.10 | Apache-2.0 | same folder |

## 2 and 3. Models
All made by us, from simple shapes in our own scripts. No outside models, brands, names or pictures were used, so there is no outside licence to keep. Signs and boards are left blank on purpose. Picture of most of them: `art/preview.jpg`.

| File in `public/models/` | Triangles (limit) | Size | Long x high x wide |
|---|---|---|---|
| `tree_round.glb` | 272 (400) | 8.6 KB | 4.74 x 6.46 x 4.14 m |
| `tree_palm.glb` | 294 (400) | 21.2 KB | 5.43 x 7.86 x 5.49 m |
| `streetlight.glb` | 172 (400) | 10.7 KB | 2.87 x 8.72 x 0.48 m |
| `traffic_light.glb` | 328 (400) | 20.4 KB | 0.86 x 6.47 x 5.2 m |
| `crane.glb` | 398 (400) | 28.3 KB | 36.2 x 34.45 x 4.8 m |

`node art/check.mjs` tests every file against the rules (one mesh, one material, vertex colours, no textures, size, height 0, centred). All ten pass, and so does the official glTF validator with no errors or warnings.

To rebuild: `blender --background --factory-startup --python art/make.py -- city`.

### For the cloud session: how to use them
- **Not seen inside the site yet.** They were only viewed in Blender, because the site's code has to change first.
- `DeckLayer.load` in `src/ui/deck.ts` deletes every attribute except position, normal and uv, and `paint()` reads colours from the picture. For the `.glb` files, keep `color` (from `COLOR_0`, already linear) and multiply it by the same shade.
- They face +X, unlike the KayKit cars. In the loader use only `rotateX(Math.PI / 2)`: no `rotateZ`, and no scaling to 4.5 m, because they are already real size.
- The five first vehicles were replaced by the new ones in section 6, under the same file names.
- Trees, poles and the crane have their foot at 0, 0 instead of being centred by their outline, so they can be placed and turned directly.
- Streetlight: the arm reaches along +X. Traffic light: the lamps face +X, the pole stands on the approaching driver's right-hand kerb, and the arm reaches along +Z in the file. All three lamps are coloured at once; showing one lit needs code. Crane: the long arm points along +X.

## 4. Sounds
Six sounds in `public/sounds/`, all CC0. Sources are in `public/sounds/SOURCES.md`. Loops and volume were measured, not listened to.

## 5. Speed on the RTX 3070 (28 December 2026)
Makati, 1920 x 1080, 3D, replay moving, 20 seconds each, in a hidden Chrome 159 with the usual frame limit off. Site built from `main` at `decace1`. No page errors.

| Detail | Light | Computer | Frames a second | Average frame | 99% of frames under | Slowest frame |
|---|---|---|---|---|---|---|
| Low | Day | RTX 3070 | 213.9 | 4.7 ms | 8.6 ms | 23.5 ms |
| Low | Night | RTX 3070 | 171.9 | 5.8 ms | 10.4 ms | 30.9 ms |
| Medium | Day | RTX 3070 | 169.2 | 5.9 ms | 11.3 ms | 29.7 ms |
| Medium | Night | RTX 3070 | 210.5 | 4.8 ms | 10.2 ms | 14.2 ms |
| High | Day | RTX 3070 | 252.7 | 4.0 ms | 6.5 ms | 14.8 ms |
| High | Night | RTX 3070 | 183.5 | 5.5 ms | 9.7 ms | 23.1 ms |
| Low | Day | RTX 3070, processor slowed 4x | 51.5 | 19.4 ms | 34.7 ms | 85.0 ms |
| Medium | Day | RTX 3070, processor slowed 4x | 48.1 | 20.8 ms | 38.0 ms | 72.0 ms |
| High | Day | RTX 3070, processor slowed 4x | 41.6 | 24.1 ms | 48.1 ms | 64.0 ms |
| Low | Day | No graphics acceleration | 5.7 | 175.8 ms | 215.2 ms | 222.7 ms |

What this means:
- **The RTX 3070 runs every level smoothly.** The order between levels is not meaningful (High came out faster than Medium by day): the owner was using the PC, and each level was measured once.
- **The processor matters more than the graphics card.** With it slowed 4 times, all levels fall to 42 to 52. That only imitates a slow processor; it is not a test on a real cheap laptop.
- **Without graphics acceleration, even Low is too slow to use** (about 6 frames a second). Those visitors may be better off in Flat view.
- "Test it" on Makati took 72 seconds with the graphics card and 67 without, so the graphics card makes no real difference there.
- High used about 470 to 590 MB of extra graphics memory, and Low and Medium about 180 to 240 MB. This is the change for the whole card, so other programs affect it.
- Not measured yet: the Metro Manila map, and any build newer than `decace1`.

## 6. The full set of vehicles (28 December 2026)
33 vehicles in the architectural style, each with a light `_far` version. Picture of all of them: `art/cars.jpg`. All shapes are our own, made by `art/shell.py` and `art/fleet.py`: no brand's shape, badge or grille, and no readable signs.

| File | Triangles | Size | Long x high x wide | Far version |
|---|---|---|---|---|
| `ambulance.glb` | 1,748 | 78.5 KB | 5.46 x 2.54 x 2.18 m | 121 triangles, 8.0 KB |
| `bicycle.glb` | 960 | 52.0 KB | 1.72 x 1.77 x 0.6 m | 158 triangles, 11.5 KB |
| `bus.glb` | 1,954 | 78.5 KB | 11.98 x 3.29 x 2.88 m | 198 triangles, 10.8 KB |
| `bus_double.glb` | 2,174 | 84.9 KB | 10.88 x 4.19 x 2.88 m | 198 triangles, 10.1 KB |
| `bus_provincial.glb` | 1,740 | 70.8 KB | 11.98 x 3.67 x 2.84 m | 188 triangles, 10.3 KB |
| `cement_mixer.glb` | 2,131 | 93.4 KB | 8.64 x 3.54 x 2.89 m | 194 triangles, 11.6 KB |
| `container_truck.glb` | 2,418 | 112.9 KB | 16.19 x 3.93 x 2.92 m | 194 triangles, 11.6 KB |
| `delivery_rider.glb` | 1,184 | 62.4 KB | 1.97 x 1.71 x 0.66 m | 177 triangles, 11.6 KB |
| `delivery_van.glb` | 1,788 | 79.2 KB | 5.36 x 2.3 x 2.14 m | 95 triangles, 6.4 KB |
| `dump_truck.glb` | 2,500 | 106.6 KB | 7.52 x 2.84 x 2.89 m | 190 triangles, 11.5 KB |
| `etrike.glb` | 1,368 | 69.9 KB | 3.13 x 1.86 x 1.48 m | 171 triangles, 11.6 KB |
| `fire_truck.glb` | 2,260 | 96.3 KB | 8.24 x 3.21 x 2.89 m | 196 triangles, 11.0 KB |
| `garbage_truck.glb` | 1,608 | 80.5 KB | 7.94 x 3.09 x 2.84 m | 194 triangles, 11.0 KB |
| `hatchback.glb` | 1,942 | 83.5 KB | 3.57 x 1.5 x 1.86 m | 107 triangles, 7.0 KB |
| `jeepney.glb` | 1,333 | 68.6 KB | 6.62 x 2.36 x 2.4 m | 176 triangles, 11.5 KB |
| `jeepney_modern.glb` | 1,662 | 67.3 KB | 6.88 x 2.85 x 2.4 m | 184 triangles, 10.1 KB |
| `minivan.glb` | 1,863 | 80.4 KB | 4.32 x 1.69 x 1.93 m | 107 triangles, 7.0 KB |
| `motorcycle.glb` | 1,236 | 64.7 KB | 1.91 x 1.71 x 0.72 m | 177 triangles, 11.5 KB |
| `patrol_car.glb` | 1,984 | 84.5 KB | 4.52 x 1.58 x 1.99 m | 143 triangles, 9.2 KB |
| `pickup.glb` | 1,868 | 81.6 KB | 5.26 x 1.8 x 2.05 m | 138 triangles, 9.2 KB |
| `scooter.glb` | 1,032 | 54.0 KB | 1.72 x 1.67 x 0.64 m | 175 triangles, 11.6 KB |
| `sedan_compact.glb` | 1,758 | 74.0 KB | 4.24 x 1.47 x 1.9 m | 109 triangles, 7.1 KB |
| `sedan_midsize.glb` | 1,900 | 77.8 KB | 4.78 x 1.45 x 2.02 m | 100 triangles, 6.6 KB |
| `suv_compact.glb` | 1,844 | 80.3 KB | 4.17 x 1.68 x 1.98 m | 107 triangles, 7.1 KB |
| `suv_large.glb` | 1,727 | 77.8 KB | 4.86 x 1.86 x 2.1 m | 100 triangles, 6.7 KB |
| `tanker.glb` | 2,232 | 96.3 KB | 8.69 x 3.04 x 2.89 m | 195 triangles, 11.5 KB |
| `taxi.glb` | 1,802 | 75.7 KB | 4.24 x 1.6 x 1.9 m | 114 triangles, 7.5 KB |
| `train_car.glb` | 2,474 | 102.4 KB | 20.24 x 3.73 x 2.6 m | 190 triangles, 10.8 KB |
| `train_end.glb` | 2,416 | 100.0 KB | 20.11 x 3.73 x 2.6 m | 192 triangles, 10.7 KB |
| `tricycle.glb` | 1,660 | 90.8 KB | 1.91 x 1.8 x 1.88 m | 180 triangles, 12.0 KB |
| `truck.glb` | 1,131 | 56.9 KB | 7.23 x 3.11 x 2.59 m | 136 triangles, 8.0 KB |
| `uv_express.glb` | 1,849 | 79.2 KB | 5.21 x 2.16 x 2.09 m | 100 triangles, 6.8 KB |
| `van.glb` | 1,769 | 77.2 KB | 4.91 x 1.92 x 2.05 m | 93 triangles, 6.2 KB |

All 66 files pass `node art/check.mjs` (at most 2,500 triangles and 120 KB; far versions 200 and 12 KB) and the official glTF validator, with no errors or warnings. Mirrors are included in the width.

Notes:
- **Shading** is baked with Cycles on the RTX 3070 into the vertex colours (at most 45% darker, about 16% in the far versions). It runs through CUDA, not OptiX: Blender 5.2 needs a newer graphics driver than 560.94 for OptiX. The script now stops if the shading comes out black.
- **For the cloud session:** same axes as before, +X forward, real size, wheels at height 0, so only `rotateX(Math.PI / 2)` is needed. `jeepney`, `tricycle`, `bus`, `truck` and `motorcycle` keep their file names, so they change in the site as soon as this is merged. The other 28 need adding to the list in `src/ui/deck.ts`.
- Bus doors and the tricycle's sidecar are on the right-hand side.
- The colour is part of the file. To vary car colours, tint the white ones.
- On white far versions the headlights hardly show.
- The new bus was seen inside the site, on EDSA, and sits correctly on the road. The others were only seen in Blender.

**Update, same day: small holes closed.** The site draws only the front of each face, and some faces showed their back, so there were holes (on average 0.79% of what you see, and 10.8% in the far motorcycle). A new test looks at every model from 24 directions, and `make.py` now closes what it finds within the size limits. Left: 0.35% on average. The worst are `bicycle_far` (5.5%) and `tricycle_far` (4.3%), which had no room for more triangles; drawing the far versions from both sides (`side: THREE.DoubleSide`) would close them. File names and sizes in metres are unchanged, so merging is enough.

To rebuild: `blender --background --factory-startup --python art/make.py -- fleet`, or add names after `fleet` for only those.

## 7. Look check on High (28 December 2026)
Twelve pictures in `docs/look/`, 1920 x 1080, taken on the RTX 3070 with the page buttons hidden. Built from `main` at `14226cb` with the new vehicles; its 51 tests pass. No page errors. To take them again: `npm run build`, then `node art/pictures.cjs`. Flicker cannot be seen in still pictures, so it was not checked.

**In every place, most important first**
1. **Street names lie across towers.** Examples: "Nieva Street" and "Perea Street" on Ayala towers, "Pioneer Street" on a roof near Guadalupe, "Sapphire Road" in Ortigas. They should be hidden behind buildings or drawn only on the ground.
2. **Direction arrows are bigger than the cars** and draw the eye first. Where two directions run close together they overlap into X and diamond shapes.
3. **The small cars are bright red and green,** which clashes with the quiet style. The new white, silver, grey and dark models would solve this.
4. **Night is too even.** Roofs are bright blue, the ground is purple, and nearly every tower is covered in lit windows, so roads and traffic do not stand out. Darker roofs and fewer lit windows would help.

**Place by place**
| Place | Day | Night |
|---|---|---|
| Ayala | Hardly any vehicles on Ayala Avenue, Makati Avenue or Paseo de Roxas, though these are busy streets. | White arrows are the brightest thing on the road, and few headlights show. |
| BGC | Clean and easy to recognise. Few vehicles inside BGC. | Lit windows become noise in the distance. |
| Magallanes | The Skyway over EDSA reads well, with pillars in place. The Magallanes station is a solid block across EDSA. | The Skyway almost disappears into the ground colour. |
| Guadalupe Bridge | The Guadalupe station is a long solid block on top of EDSA and hides the road just before the bridge. The bridge decks rise in a hump. | River and land are nearly the same colour. |
| Balintawak | The cloverleaf is clear and the jams stand out. The Balintawak station block cuts EDSA in two, so vehicles seem to drive into a wall. | The red jams read very well. |
| Ortigas | EDSA is clear. The Ortigas station blocks sit on the road, as above. | A tower in front has much denser windows than the others. |

**Best single fix:** draw buildings that are train stations over a road as a raised roof on pillars, or leave them out. The raised rail station in the building list can take their place.

## 8. Buildings and roof pieces (28 December 2026)
32 buildings and 8 roof pieces in the architectural white style. Picture of all of them: `art/buildings.jpg`. All are our own typical shapes from `art/buildings.py`. No real building is copied, and signs, clocks and billboards are blank.

| File | What it is | Triangles | Size | Long x high x wide |
|---|---|---|---|---|
| `b_church.glb` | Church with bell tower | 367 | 24.3 KB | 41.5 x 27.8 x 26.3 m |
| `b_chapel.glb` | Chapel | 164 | 11.8 KB | 18.1 x 11.4 x 9.4 m |
| `b_mosque.glb` | Mosque | 932 | 40.4 KB | 25.6 x 24.1 x 31.2 m |
| `b_school.glb` | School | 818 | 53.3 KB | 18.7 x 13.1 x 57 m |
| `b_university.glb` | University | 1,148 | 74.7 KB | 29 x 17.4 x 80 m |
| `b_hospital.glb` | Hospital | 1,242 | 76.5 KB | 46 x 35.2 x 64 m |
| `b_city_hall.glb` | City hall | 958 | 62.9 KB | 34 x 43 x 64 m |
| `b_market.glb` | Public market | 514 | 35.7 KB | 43 x 12.7 x 53 m |
| `b_mall.glb` | Mall | 542 | 30.8 KB | 92 x 24 x 140 m |
| `b_supermarket.glb` | Supermarket | 248 | 17.4 KB | 42.5 x 10.6 x 50 m |
| `b_petrol.glb` | Petrol station | 264 | 18.8 KB | 30.93 x 7.5 x 26.2 m |
| `b_court.glb` | Covered court | 542 | 35.6 KB | 34 x 10.2 x 23 m |
| `b_arena.glb` | Arena | 796 | 35.0 KB | 106.4 x 29 x 84 m |
| `b_parking.glb` | Parking building | 762 | 47.6 KB | 32 x 19 x 60 m |
| `b_warehouse.glb` | Warehouse | 312 | 20.8 KB | 36.6 x 13.1 x 72.6 m |
| `b_factory.glb` | Factory | 502 | 29.1 KB | 58.7 x 30 x 60.05 m |
| `b_bus_terminal.glb` | Bus terminal | 1,030 | 69.5 KB | 44 x 14 x 68 m |
| `b_station.glb` | Raised rail station | 678 | 39.8 KB | 104 x 16.8 x 26 m |
| `b_fire_station.glb` | Fire station | 364 | 22.5 KB | 25 x 17 x 33 m |
| `b_water_tower.glb` | Water tower | 610 | 34.1 KB | 12.2 x 29.41 x 12.2 m |
| `b_phone_mast.glb` | Phone mast | 1,132 | 72.2 KB | 8.83 x 45.03 x 4.85 m |
| `b_billboard.glb` | Billboard, blank | 484 | 32.1 KB | 6 x 21 x 18 m |
| `b_substation.glb` | Power substation | 1,220 | 79.7 KB | 28.1 x 9.5 x 36.1 m |
| `b_townhouses.glb` | Row of townhouses | 658 | 43.2 KB | 15.6 x 8.8 x 30.12 m |
| `b_house.glb` | House with garden | 512 | 35.1 KB | 18 x 8.8 x 15 m |
| `b_walkup.glb` | Walk-up apartments | 682 | 43.9 KB | 13.6 x 12.2 x 24 m |
| `b_shophouse.glb` | Shophouse | 312 | 20.5 KB | 16.4 x 15.4 x 6.6 m |
| `b_sari_sari.glb` | Sari-sari store | 226 | 16.4 KB | 5.6 x 3.25 x 5.2 m |
| `b_condo_mid.glb` | Mid-rise condo | 1,220 | 77.1 KB | 23 x 45.3 x 30 m |
| `b_condo_high.glb` | High-rise condo | 1,266 | 79.1 KB | 38 x 117.85 x 44 m |
| `b_office_glass.glb` | Glass office tower | 1,164 | 79.5 KB | 40.5 x 131.4 x 35 m |
| `b_office_stepped.glb` | Stepped office tower | 1,274 | 74.4 KB | 45.6 x 122 x 48 m |
| `r_water_tank.glb` | Water tank | 152 | 8.1 KB | 2.2 x 3.65 x 2.2 m |
| `r_aircon.glb` | Air conditioning units | 200 | 11.3 KB | 1.62 x 1.62 x 5.6 m |
| `r_lift_room.glb` | Lift room | 66 | 5.3 KB | 6 x 4 x 6.06 m |
| `r_solar.glb` | Solar panels | 198 | 14.6 KB | 6 x 1.07 x 6 m |
| `r_helipad.glb` | Helipad | 170 | 9.2 KB | 16 x 1.36 x 16 m |
| `r_garden.glb` | Roof garden | 182 | 14.6 KB | 8.04 x 3.19 x 10 m |
| `r_dish.glb` | Satellite dish | 200 | 9.6 KB | 1.31 x 2.29 x 1.95 m |
| `r_laundry.glb` | Laundry lines | 168 | 12.5 KB | 1.6 x 2 x 4.9 m |

All pass `node art/check.mjs` (buildings at most 1,500 triangles and 80 KB, roof pieces 200 and 15 KB) and the official glTF validator.

Notes for the cloud session:
- Same axes as the vehicles: the front faces +X, real size, foot at height 0, so only `rotateX(Math.PI / 2)` is needed.
- **Not seen inside the site yet,** only in Blender.
- These are typical buildings, not the real ones. Please don't present one as the real building at that spot.
- `b_station` is raised on pillars with its tracks and stairs, for the stations over EDSA in section 7. Its tracks run along X. Its length and height are typical, so it must be fitted to the real rail line.
- Small holes remain in `r_laundry` (1.5% of what you see) and `r_aircon` (1.0%). The average is 0.11%.

To rebuild: `blender --background --factory-startup --python art/make.py -- buildings`.

## 9. Pictures for sharing (28 December 2026)
Taken from the built site on High with the RTX 3070, from `main` at `67bd64c`. Page buttons and place names are hidden. To take them again: `npm run build`, then `node art/share.cjs`, or add names after it for only some.

- `public/share.jpg`: Makati at sunset, 1200 x 630, 237 KB.
- `public/ideas/<idea id>.jpg`: one for each of the 12 ready-made ideas, by day, 480 x 270, 26 to 40 KB. Each was opened with the site's own share link, so it shows the idea as visitors see it.

For the cloud session:
- The site does not use these files yet. `share.jpg` needs an `og:image` line in `index.html`, and the idea cards need to show their picture.
- The roads are green because no test had been run. The pictures show what changes, not whether it helps.
- In `share.jpg` almost every window is lit at sunset, so the towers look speckled. Fewer lit windows would look calmer, as noted for night in section 7.
- Four hidden browsers at once kept the processor at 100%, and the whole set took 323 seconds. The script now uses two.

## 10. Long simulator checks (28 December 2026)
**Out of date:** the traffic model changed after these runs. The cloud session does the simulator runs now.

Simulator from `main` at `5fee777`, evening rush (busy 0.68). Nothing was tuned. Full output is in `research/runs/`. To run again: delete that folder, then `node research/runs.mjs`.

**Every ready-made idea on three different test days.** Change in travel time: a plus means trips got longer. Less than 1% counts as no real change. "Settled" means the gap is 0.05 or less both before and after.

| Idea | Day 0 | Day 1 | Day 2 | In short | Days settled | Trips not finished, worst day |
|---|---|---|---|---|---|---|
| Everything in Makati one-way | +21.8% | +16.1% | +18.4% | longer every day | 0 of 3 | 0% |
| McKinley Road one-way to Ayala | +17.3% | +19.1% | +8.7% | longer every day | 3 of 3 | 0% |
| McKinley Road one-way to BGC | +3.8% | +4.6% | +3.7% | longer every day | 3 of 3 | 0% |
| Lawton Avenue to the C-5 bridge | -0.4% | +2.7% | +0.5% | longer or no change | 3 of 3 | 0% |
| Finish NLEX Segment 8.2 down to C-5 | +1.3% | -1.5% | +16.4% | **changes direction** | 0 of 3 | 11% |
| A second bridge beside Ortigas Bridge | -1.4% | +1.6% | -0.7% | **changes direction** | 3 of 3 | 0% |
| Bypass behind QualiMed for SM Nuvali | -3.9% | +1.5% | +0.4% | **changes direction** | 3 of 3 | 13% |
| Walk and bike to Circuit Makati | +0.8% | +2.9% | +0.8% | longer or no change | 0 of 3 | 17% |
| The missing bridge to UST Santa Rosa | -4.0% | 0.0% | -2.0% | shorter or no change | 3 of 3 | 13% |
| Close the EDSA U-turns near Walter Mart | +5.5% | +3.1% | +2.6% | longer every day | 1 of 3 | 7% |
| Move the EDSA U-turns closer to Balintawak | +10.8% | +9.1% | 0.0% | longer or no change | 1 of 3 | 6% |
| A tunnel from Balintawak to QC Circle | -6.8% | -3.8% | -6.3% | shorter every day | 0 of 3 | 6% |

**Does each map settle?** The gap after 4, 12 and 24 rounds, today's roads, no idea added.

| Map | 4 | 12 | 24 | Settled | Trips not finished | One test day takes |
|---|---|---|---|---|---|---|
| metro-manila | 0.241 | 0.169 | 0.104 | no | 7% | not timed, it has no ready-made idea |
| makati | 0.220 | 0.141 | 0.085 | no | 0% | 82 to 88 s |
| mckinley | 0.006 | 0.004 | 0.003 | yes | 0% | 4 to 11 s |
| balintawak-circle | 0.415 | 0.350 | 0.163 | no | 3% | 55 to 74 s |
| ortigas-c5 | 0.036 | 0.041 | 0.039 | yes | 0% | 8 to 14 s |
| c5-north | 0.222 | 0.235 | 0.160 | no | 6% | 105 to 107 s |
| bgc-c5 | 0.080 | 0.100 | 0.029 | yes | 0% | 23 to 46 s |
| makati-circuit | 0.151 | 0.301 | 0.186 | no | 14% | 57 to 66 s |
| nuvali | 0.049 | 0.059 | 0.027 | yes | 7% | 10 to 19 s |

What this means:
- **One test day is not enough for small changes.** Ideas marked "changes direction" look good on one day and bad on another, so nobody can say from this whether they help. The table in `HANDOVER.md` uses day 0 only, and day 0 alone would call the Ortigas bridge and the QualiMed bypass good ideas. The site runs up to three days and shows the range, which is right; for these it should say "no clear difference".
- **5 of 9 maps are still above 0.05 after 24 rounds:** metro-manila, makati, balintawak-circle, c5-north, makati-circuit. The site's own test runs up to 48 rounds and does better on some of these.
- **Many trips never finish** on some maps at evening rush. A travel time that leaves those trips out can look better than it is.
- `tools/gap.ts` does not pass the evening's direction of travel (`RUSH.out`), so it uses 65% of local trips going to work instead of the site's 25%. The second table is therefore close to, but not the same as, the site's evening rush. The cloud session may want to fix that, and the old 0.45 in `CLAUDE.md`.
- Times are for one day on this PC's processor, with three runs at once at low priority. A run on its own is probably faster; that was not timed. The graphics card is not used.
- The comparison with SUMO or UXsim was skipped, because neither is installed.

## 11. Street details, and shading for the older models (28 December 2026)
Eight street details in the architectural style, from `art/street.py`. Picture: `art/street.jpg`. Our own generic designs, all signs blank.

| File | What it is | Triangles | Size | Long x high x wide |
|---|---|---|---|---|
| `s_bus_stop.glb` | Bus stop with bench and blank signs | 190 | 13.3 KB | 2.2 x 3 x 7.2 m |
| `s_footbridge.glb` | Roofed footbridge with stairs on both sides | 592 | 38.3 KB | 12.53 x 8.55 x 26.6 m |
| `s_traffic_light.glb` | Traffic light on an arm | 404 | 22.0 KB | 0.66 x 6.47 x 5.45 m |
| `s_road_sign.glb` | Road sign, blank | 66 | 5.5 KB | 0.32 x 3.5 x 2.4 m |
| `s_railing.glb` | Railing, 2 m long, can be repeated | 104 | 8.2 KB | 0.06 x 1.08 x 2.05 m |
| `s_planter.glb` | Planter box | 388 | 11.6 KB | 1.1 x 1.17 x 2.8 m |
| `s_bench.glb` | Bench | 132 | 9.4 KB | 0.72 x 0.92 x 1.8 m |
| `s_bollard.glb` | Bollard | 102 | 4.7 KB | 0.18 x 0.9 x 0.18 m |

All 119 of our model files pass `node art/check.mjs` (street details at most 600 triangles; the 40 KB limit is our own choice) and the official glTF validator.

- The front faces +X, towards the road, so the long side runs along Z in the file. Foot at height 0.
- `s_footbridge` crosses a road that runs along X. The clear height under it is about 5 m, and it spans about 23 m between the outer pillars, with one pillar in the middle.
- `s_traffic_light` stands and points exactly like `traffic_light`, so it can replace it.
- Not seen inside the site yet, only in Blender.

**Older street models:** the two trees, streetlight, traffic light and crane now have baked soft shading and quieter colours, under the same file names. Before (top) and after (bottom): `art/shading.jpg`. Differences from the request: `tree_round` got 8 more triangles and `tree_palm` 66, to close holes under the leaves, and thin bars are shaded only a quarter as strongly, because their ends sit inside other parts and would turn the whole bar dark.

`art/build.py` and `art/vehicles.py` were removed: `make.py` and `fleet.py` replace them.

## 12. Street details, walking bridge, building works, shorter station (28 December 2026)
Items 1 to 4 of the newest list. Pictures: `art/street.jpg`, `art/walkbridge.jpg`, `art/works.jpg`. All our own generic designs. All 133 model files pass `node art/check.mjs` and the official glTF validator. None of these has been seen inside the site yet.

**More street details**

| File | What it is | Triangles | Size | Long x high x wide |
|---|---|---|---|---|
| `s_jeepney_stop.glb` | Jeepney stop shelter, blank sign | 214 | 15.7 KB | 2 x 2.75 x 4.48 m |
| `s_concrete_barrier.glb` | Concrete barrier, can stand in a row | 36 | 3.1 KB | 0.6 x 0.82 x 2.98 m |
| `s_orange_barrier.glb` | Orange plastic barrier | 74 | 5.6 KB | 0.48 x 0.94 x 1.52 m |
| `s_cone.glb` | Traffic cone | 172 | 7.6 KB | 0.4 x 0.75 x 0.4 m |

**Walking and cycling bridge**, in pieces, from `art/walkbridge.py`

| File | What it is | Triangles | Size | Long x high x wide |
|---|---|---|---|---|
| `s_walkbridge_span.glb` | 10 m of deck with railing and a light | 183 | 13.5 KB | 10.03 x 3.87 x 4.16 m |
| `s_walkbridge_pillar.glb` | Pillar, 5 m high | 70 | 4.4 KB | 1.8 x 5 x 2.7 m |
| `s_walkbridge_ramp.glb` | Ramp end, climbs towards +X | 208 | 15.0 KB | 10.03 x 2.03 x 4.12 m |
| `s_walkbridge_ramp_down.glb` | Ramp for the far end, comes down towards +X | 208 | 15.0 KB | 10.03 x 2.02 x 4.12 m |
| `s_walkbridge_stairs.glb` | Stair end, climbs 5.5 m towards +X | 420 | 25.4 KB | 10.86 x 6.53 x 4 m |

- The bridge runs along X. The deck is 4 m wide, with the cycle lane on the left when looking towards +X. Do not turn a span or ramp by 180 degrees in the middle of a bridge, or the cycle lane changes sides. That is why there are two ramps.
- A span is centred on its middle and its deck is 0.5 m above its own zero. Place it at the height of the pillar top (5 m), every 10 m.
- For any length, put more spans in a row. Tilt spans to climb. Ramps reach 0.83 m at 1 in 12, and tilted spans carry on from there. Pillars can be stretched in height.
- `art/together.py` put all the pieces together in Blender with a bus under the bridge. They join; where a level span meets a tilted one, the top rail has a gap of a few centimetres.
- The stairs have no pillar of their own. Put one at their top end.

**Building works**, from `art/works.py`

| File | What it is | Triangles | Size | Long x high x wide |
|---|---|---|---|---|
| `w_excavator.glb` | Excavator | 1144 | 60.2 KB | 9.67 x 4.75 x 2.98 m |
| `w_scaffolding.glb` | Scaffolding, 8 m to the top floor | 1036 | 71.9 KB | 1.43 x 9.02 x 7.4 m |
| `w_bridge_pier.glb` | Bridge pier under construction, road along X | 702 | 47.8 KB | 5.2 x 10.94 x 10 m |
| `w_rubble.glb` | Rubble pile after a demolition | 739 | 50.2 KB | 10.76 x 2.37 x 8.9 m |

**Shorter raised station**

| File | What it is | Triangles | Size | Long x high x wide |
|---|---|---|---|---|
| `b_station_short.glb` | Raised station, 60 x 26 m, railings instead of walls | 1260 | 78.2 KB | 60 x 16.2 x 26 m |

The track runs along X, like `b_station`. Pillars stand in the middle of the road, and four stairs come down on the outer edges.

The new simulator runs had already finished when the list changed. As asked, they were not pushed.
