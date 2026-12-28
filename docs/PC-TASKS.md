# Tasks for the owner's PC (RTX 3070, 8 GB graphics memory)

The cloud session builds the site: all the code in `src/`, the tests and the examples. The PC session does only the work below, which needs a graphics card, Blender or sites the cloud cannot open.

## Rules, so the two never clash
- Work on the branch `pc-art`, never on `main`. Pull `main` into it before each task. The cloud session merges it.
- Change only `art/` (Blender files and scripts), `public/models/`, `public/sounds/`, `public/textures/` and `docs/PC-RESULTS.md`. Do not edit `src/`, `tests/`, `package.json`, `HANDOVER.md` or `CLAUDE.md`. If the code needs a change, write it down in `docs/PC-RESULTS.md`.
- After each task: update `docs/PC-RESULTS.md`, commit and push `pc-art`.
- Read each licence before using anything. CC0 first, CC BY with credit second. Nothing non-commercial, unclear, or copied from Google, Waze, real brands or other games.
- **No more downloads or installs on this PC** (owner's rule). No new programs, packages, datasets, sounds, models or AI models. Use only what is already there: Blender, Node, Git, Playwright, and the project itself through Git. Everything you make goes to GitHub on `pc-art`. If a task needs a download, skip it and write the link and what is needed under "For the cloud session" in `docs/PC-RESULTS.md`. The cloud session will get it. Do not delete what is already installed unless the owner asks.
- **Do not disturb the owner, who works on this PC.** Run browser checks headless (`headless: true`), never in a visible window. Only the real graphics card speed check may open a window: ask first, open it once, and close it. Close every browser and server you start.
- Never request data from MMDA, any local government (LGU) or any other government office: no FOI requests, forms, emails, calls or accounts. Do not use the FOI portal at all.
- Do not commit AI models, raw downloads or virtual environments. Keep the raw downloads in `art/raw/`, which Git ignores.

## Tasks, in this order
1. **Set up.** Blender (`winget install -e --id BlenderFoundation.Blender`), Node.js 22+, Git, and Playwright with Chromium outside the project folder.
2. **Philippine vehicles, made by us in Blender.** Jeepney, tricycle, city bus, delivery truck, motorcycle with rider. Same simple, chunky style as `public/models/car_*.gltf`. No real brands, no copied designs.
   - One `.glb` each in `public/models/`: `jeepney.glb`, `tricycle.glb`, `bus.glb`, `truck.glb`, `motorcycle.glb`.
   - Real size in metres, facing +X, Y up (Blender's normal glTF export), wheels on the ground at height 0, centred.
   - One mesh, one material, colours as vertex colours (`COLOR_0`), no picture textures. At most 1,500 triangles and 100 KB each.
   - Save the `.blend` files, or better the Python scripts that make them, in `art/`.
3. **City pieces**, same rules, at most 400 triangles each: `tree_round.glb`, `tree_palm.glb`, `streetlight.glb`, `traffic_light.glb`, `crane.glb`. Our own.
4. **Sounds**, CC0 only, `.mp3` or `.ogg` (the site ships them renamed to `.snd`, because download managers grab the usual endings), at most 300 KB each, in `public/sounds/` with `SOURCES.md` giving link, author and licence: city traffic loop, rain loop, construction loop, short jeepney horn, soft click, success chime.
5. **Speed and look check.** Open the site from the latest `main` in Chrome on the 3070. For Low, Medium and High, in Makati with 3D on and a test replay playing, note frames per second, anything that looks wrong, and take screenshots at 1920x1080. Then repeat Low with Chrome's hardware acceleration turned off. Write plain numbers in `docs/PC-RESULTS.md`. Never guess a number.
6. **Cancelled by the owner:** MMDA traffic counts. Do not look for them or ask for them.

When these are done, continue with `docs/PC-PHASES.md`.

Not needed: TripoSR, TRELLIS, MOSS or CUDA. The traffic test runs on the processor.
