# More phases for the owner's PC

**Changed by the owner on 28 December 2026: the PC only makes 3D models and renders. The newest list is at the end of `docs/MAILBOX.md` and replaces the order below.**

Do `docs/PC-TASKS.md` first (sounds, speed check). Then do these in order. The rules in that file still apply: branch `pc-art` only, no edits to `src/`, `tests/` or `package.json`, licences read first, results written in plain words in `docs/PC-RESULTS.md`, and a push after every item. **Never request data from MMDA, any LGU or any other government office, and do not use the FOI portal.** You may also add files in `research/`. Merge `main` into `pc-art` before each phase.

## How the two sessions work together (GitHub only)
The owner does not carry messages between sessions. GitHub is the only meeting place.
1. **After every item:** commit, push `pc-art`, run `git fetch`, merge `origin/main` into `pc-art`, and read this file and `docs/PC-TASKS.md` again. They may have changed. Then go straight on to the next item without waiting for the owner.
2. **Mailbox:** read `docs/MAILBOX.md` for answers from the cloud session. Write questions in `docs/PC-QUESTIONS.md` and push. Never wait for an answer: choose sensibly and carry on.
3. **Order:** the cars under "Do this first", then the buildings list, then the rest of `docs/PC-TASKS.md`, then **Phase G (the 3070)**, then A, B, D, E, C, F. Skip anything in Phase A that the car list already covers.
4. **When everything is done,** check GitHub for new work once an hour, up to 8 times. Then stop and tell the owner.
5. **No downloads or installs on the PC.** Make things with the tools already there and push them. For anything that must be downloaded, write the link in `docs/PC-RESULTS.md` instead, and the cloud session will get it.
6. Stop and ask the owner only when something costs money, needs an account or a password, or cannot be undone.

## New art direction from the owner (28 December 2026): architectural, not cute
Think of an architect's city model and a calm navigation map: true proportions, clean surfaces, quiet colours, soft shadows. No toy shapes, thick outlines, big wheels or candy colours. Our own design: never copy the look, icons or models of Google Maps, Apple Maps or Waze.
- **Buildings:** warm white and light grey. Shape comes from setbacks, balconies, roof edges, lift rooms and water tanks, not from colour.
- **Vehicles:** real proportions, slim pillars, real wheel size, glass in one dark tone. Body colours: white, silver, grey, black, dark blue and dark red. Jeepneys may keep one strong colour.
- **Trees:** muted green, natural outline, slightly see-through crown made of a few flat clusters.
This replaces "simple, chunky style" everywhere in these lists. Redo the jeepney, tricycle, bus, truck and motorcycle in this style.

## Do this first: a full set of cars, made on the 3070
Same file rules (one `.glb` each in `public/models/`, metres, facing +X, one mesh, vertex colours, wheels on the ground). At most 2,500 triangles and 120 KB each. Bake ambient occlusion with Cycles on the 3070. Also make a light version of each for far away: `<name>_far.glb`, at most 200 triangles and 12 KB.
1. Private: small hatchback, compact sedan, mid-size sedan, compact SUV, large SUV, pickup, seven-seat van, minivan.
2. Public: taxi, UV Express van, classic jeepney, modern jeepney, city bus, provincial bus, double-decker bus, tricycle, e-trike.
3. Work: delivery van, closed truck, cement mixer, dump truck, container truck with trailer, garbage truck, tanker.
4. Two wheels: scooter with rider, motorcycle with rider, delivery rider with box, bicycle with rider.
5. Emergency: ambulance, fire truck, patrol car. No real badges or agency names.
6. Rail: one light-rail car and one end car.
Our own designs only, with no real brand's shape, badge or grille. Put a picture of all of them side by side in `art/cars.jpg`, and push after every five models, so the site can use them early.

## After the cars: buildings, made on the 3070
The site now draws every building from its real outline with a flat roof, in white and light grey. So plain boxes are not needed. What is missing is **recognisable types** and **roof detail**. This list replaces Phase A item 5 and Phase G item 4.
Rules: architectural style as above, Blender, one mesh, vertex colours, ambient occlusion baked with Cycles. No real building copied, no logos, no readable signs.
1. **Types,** real size in metres, front facing +X, at most 1,500 triangles and 80 KB each, named `b_<name>.glb`: parish church, chapel, mosque, public school block, university hall, hospital, city hall, public market, mall block, supermarket, petrol station, covered basketball court, sports arena, parking building, warehouse, factory with sawtooth roof, bus terminal, raised rail station, fire station, water tower, mobile phone mast, billboard frame (blank), electric substation.
2. **Homes and shops,** same limits: row of townhouses, two-storey house with gate, three-storey walk-up apartment, shophouse with awning, sari-sari store, mid-rise condominium (12 floors), high-rise condominium (35 floors), glass office tower (30 floors), stepped office tower (25 floors).
3. **Roof pieces,** at most 200 triangles and 15 KB each, named `r_<name>.glb`, foot at height 0: water tank, air-conditioning units, lift room, solar panels, helipad, roof garden, satellite dish, laundry lines.
4. A picture of all of them in one row, in daylight, in `art/buildings.jpg`. Push after every five models.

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
Do not download sounds. Find CC0 ones by reading their pages, and list the link, author, licence and use of each in `public/sounds/WANTED.md`. The cloud session will get them.
1. City sound by time of day: morning, night, rain on roofs. Seamless loops of 20 to 40 seconds, at most 300 KB each.
2. Jeepney engine, tricycle, bus brakes, distant siren.
3. Game sounds under 1 second: place road, not allowed, demolish, undo, road opens, result better, result worse.

## Phase C: make the traffic believable (open data only, no requests, no guessing)
Use only data anyone can already download under an open licence, such as OpenStreetMap, Overture Maps and published research datasets. No government requests of any kind. For every number, give the link, the date, the licence, and whether it was measured or estimated. If nothing suitable exists, write "not found" and move on.
1. **Lanes:** on the 30 busiest roads, list where OpenStreetMap has no lane count or where its lane counts disagree along the same road. Save as `research/lanes.csv`. Never use Google Maps, Waze, Street View or satellite pictures for this.
2. **SafeTravelPH Open Data Inventory** (found by the owner): read its pages only, and list files that anyone could download straight away, never ones that must be requested. Do not download them. Most useful for us: jeepney and bus routes and EDSA Busway stops. Read the licence of each file, then save a summary in `research/open-data.md`: link, date, licence, what is inside, and whether we may use it. Also check the older Metro Manila public transport feed at github.com/sakayph/gtfs. `HANDOVER.md` says Sakay's data is not open, so do not use it unless its own licence file clearly allows it.
3. **Not needed:** Geofabrik and HDX road files (the same OpenStreetMap data we already have), MapTiler, and incident lists copied from MMDA posts. Skip everything that comes from MMDA or an FOI request, even if someone has already published it.

## Phase D: check our simulator against others (long computing runs)
1. Run every ready-made idea on 3 days: `npm run day -- <idea> 0`, then `1`, then `2`. Save the full output in `research/runs/`.
2. Check whether each map settles with `npm run gap`, using the command in `CLAUDE.md`. List which maps stay above 0.05.
3. **Skip unless SUMO or UXsim is already installed.** Build the same small area (McKinley) in them with the same trips, before and after the one-way idea. Report direction and size of the change next to ours. If they disagree, say so plainly. Never tune anything to make them match.
4. Time how long a test takes on this PC, for each map.

## Phase E: check it like a player
Repeat whenever the cloud session finishes a phase.
1. Low, Medium and High at 1920x1080 and 1366x768, in the browsers already installed: frames per second, memory used, loading time.
2. Chrome's network throttling at "Slow 4G": seconds until the map can be used.
3. Play for 15 minutes as a first-time visitor. List the 10 most confusing or ugly things, each with a screenshot.
4. Record three clips of 20 to 30 seconds at 1080p: night flyover of Makati, building a bridge, and Before and After. At most 15 MB each, kept in `art/clips/`, which stays out of Git. Tell the owner where they are.

## Phase F: Greater Manila
Metro Manila must be finished before the owner decides on covering more. So this phase is preparation only. Do not add any of it to the site.
1. **Moved to the cloud session** (needs large downloads): map sizes for Rizal, Cavite, Laguna and Bulacan.
2. List the 10 worst bottlenecks people complain about in public news, with links and coordinates. These can become ready-made ideas.

## Phase G: jobs for the RTX 3070
Run browsers headless. Headless Chrome can still use the graphics card: `chromium.launch({ headless: true, channel: 'chromium', args: ['--use-angle=d3d11', '--ignore-gpu-blocklist', '--enable-gpu'] })`. First confirm that `WEBGL_debug_renderer_info` names the RTX 3070. If it says SwiftShader, the numbers do not count.
1. **Speed on the real card.** Latest `main`, 1920x1080, Low, Medium and High, on Makati and on Metro Manila zoomed in to Ayala, with 3D on, in day and night, with a test replay playing. Record average and worst frame time over 20 seconds, and graphics memory. Then the same with 4x processor slowdown (Chrome's CPU throttling), to stand in for an ordinary laptop.
2. **Look check on High.** Twelve screenshots at 1920x1080 in `docs/look/` (JPEG, at most 300 KB each): Ayala, BGC, Magallanes, Guadalupe Bridge, Balintawak and Ortigas, each by day and by night. Under each, list what looks wrong: flicker, gaps between roads and bridges, floating things, wrong shadows, ugly colours.
3. **Baked soft shading.** With Blender Cycles on the 3070 (OptiX), bake ambient occlusion into the vertex colours of every model in `public/models/` that we made. Same triangles, same file limits. Darken the colours by at most 45% in the deepest corners. Add before and after pictures in `art/`.
4. **Building kit** from Phase A item 5, with the same baked shading. This makes the biggest difference on screen, so do it before the rest of Phase A.
5. **Pictures for sharing.** From the site on High: `public/share.jpg` (1200x630, at most 250 KB, Makati at sunset, no text, no page buttons), and one 480x270 picture for each ready-made idea in `src/examples.ts`, named `public/ideas/<idea id>.jpg`, at most 40 KB each. Turn off the panel, dock and buttons with a small style rule while taking them.
6. **Street details** in the architectural style, at most 600 triangles each: bus stop, footbridge with stairs, traffic light on an arm, road sign without text, railing, planter box, bench, bollard.
