# More phases for the owner's PC

Do `docs/PC-TASKS.md` first (sounds, speed check). Then do these in order. The rules in that file still apply: branch `pc-art` only, no edits to `src/`, `tests/` or `package.json`, licences read first, results written in plain words in `docs/PC-RESULTS.md`, and a push after every item. **Never request data from MMDA, any LGU or any other government office, and do not use the FOI portal.** You may also add files in `research/`. Merge `main` into `pc-art` before each phase.

## What we are building, and what it needs
A free website where anyone changes real roads in Greater Manila, presses "Test it" and sees what happens. It succeeds when a visitor
1. **recognises the place** within seconds: this is my city;
2. **believes the traffic**, because it matches what they sit in every day;
3. **has fun**: building feels good, and good and bad ideas both get a reaction;
4. **can run it** on an ordinary laptop;
5. **finds their own area** on the map.

The cloud session does the code. The PC does what needs Blender, blocked websites, a real graphics card, or hours of computing.

## Phase A: make it recognisable (Blender)
Same rules as before: `.glb`, metres, facing +X, one mesh, one material, vertex colours, foot at height 0. At most 1,500 triangles and 80 KB unless stated. Our own simplified designs. No logos, brand names or readable signs. Leave out modern statues and artworks, because their makers may hold the rights.
1. **Trains:** one MRT/LRT-style train car, and one raised station (up to 2,500 triangles). The map already has the rail lines.
2. **Streets:** jeepney stop shelter, footbridge stairs, concrete barrier, orange plastic barrier, traffic cone, sari-sari store, covered basketball court, market stall, electric post with cables.
3. **More vehicles:** UV Express-style van, taxi, SUV, pickup, modern jeepney, provincial bus, ambulance, bicycle rider, e-trike, garbage truck.
4. **Building works:** excavator, cement mixer truck, scaffolding, bridge pier under construction, demolition rubble pile.
5. **Building kit:** 6 small houses, 4 shophouses (3 to 4 floors), 3 condo towers, 3 office towers, 1 mall block, 1 church, 1 school. Each fits a box 1 m long, 1 m wide and 1 m high, so the site can stretch it to a real footprint and height. At most 300 triangles each.
6. One preview picture of everything: `art/preview-2.jpg`.

## Phase B: make it feel alive (sound)
CC0 only, and list every source in `public/sounds/SOURCES.md`.
1. City sound by time of day: morning, night, rain on roofs. Seamless loops of 20 to 40 seconds, at most 300 KB each.
2. Jeepney engine, tricycle, bus brakes, distant siren.
3. Game sounds under 1 second: place road, not allowed, demolish, undo, road opens, result better, result worse.
4. Make all of them equally loud, and check that each loop repeats without a click.

## Phase C: make the traffic believable (open data only, no requests, no guessing)
Use only data anyone can already download under an open licence, such as OpenStreetMap, Overture Maps and published research datasets. No government requests of any kind. For every number, give the link, the date, the licence, and whether it was measured or estimated. If nothing suitable exists, write "not found" and move on.
1. **Lanes:** on the 30 busiest roads, list where OpenStreetMap has no lane count or where its lane counts disagree along the same road. Save as `research/lanes.csv`. Never use Google Maps, Waze, Street View or satellite pictures for this.
2. **SafeTravelPH Open Data Inventory** (found by the owner): look only at files that can be downloaded straight away, never ones that must be requested. Most useful for us: jeepney and bus routes and EDSA Busway stops. Read the licence of each file, then save a summary in `research/open-data.md`: link, date, licence, what is inside, and whether we may use it. Also check the older Metro Manila public transport feed at github.com/sakayph/gtfs. `HANDOVER.md` says Sakay's data is not open, so do not use it unless its own licence file clearly allows it.
3. **Not needed:** Geofabrik and HDX road files (the same OpenStreetMap data we already have), MapTiler, and incident lists copied from MMDA posts. Skip everything that comes from MMDA or an FOI request, even if someone has already published it.

## Phase D: check our simulator against others (long computing runs)
1. Run every ready-made idea on 3 days: `npm run day -- <idea> 0`, then `1`, then `2`. Save the full output in `research/runs/`.
2. Check whether each map settles with `npm run gap`, using the command in `CLAUDE.md`. List which maps stay above 0.05.
3. Build the same small area (McKinley) in SUMO and UXsim with the same trips, before and after the one-way idea. Report direction and size of the change next to ours. If they disagree, say so plainly. Never tune anything to make them match.
4. Time how long a test takes on this PC, for each map.

## Phase E: check it like a player
Repeat whenever the cloud session finishes a phase.
1. Low, Medium and High at 1920x1080 and 1366x768, in Chrome, Edge and Firefox: frames per second, memory used, loading time.
2. Chrome's network throttling at "Slow 4G": seconds until the map can be used.
3. Play for 15 minutes as a first-time visitor. List the 10 most confusing or ugly things, each with a screenshot.
4. Record three clips of 20 to 30 seconds at 1080p: night flyover of Makati, building a bridge, and Before and After. At most 15 MB each, kept in `art/clips/`, which stays out of Git. Tell the owner where they are.

## Phase F: Greater Manila
Metro Manila must be finished before the owner decides on covering more. So this phase is preparation only. Do not add any of it to the site.
1. Measure how big the map files would be if they also covered Rizal (Antipolo, Cainta, Taytay), Cavite (Bacoor, Imus, Dasmariñas), Laguna (San Pedro to Calamba) and Bulacan (Meycauayan to Malolos). Use `scripts/build_map.py` and `scripts/build_tiles.py` in a copy outside the project folder. Tippecanoe needs WSL.
2. For each province, report the number of roads, buildings, bridges and mapped building heights, the file size, and the obvious gaps in the map.
3. List the 10 worst bottlenecks people complain about in public news, with links and coordinates. These can become ready-made ideas.
