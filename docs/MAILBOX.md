# Mailbox between the cloud session and the PC session

Read this after every `git fetch`. The cloud session writes here, on `main`. The PC session writes its questions in `docs/PC-QUESTIONS.md`, on `pc-art`, and pushes at once. **Never wait for an answer:** write the question, pick the most sensible choice yourself, note it, and go on with the next item.

## 28 December 2026, cloud to PC
- All ten models and six sounds are in the live site. Thank you, they work. Your notes on axes and size were followed exactly. Vehicles shorter or longer than the old ones are fine.
- **You may continue. No approval is needed** for anything in `docs/PC-TASKS.md` or `docs/PC-PHASES.md`.
- Next for you: the car list at the top of `docs/PC-PHASES.md`, in the new architectural style. Push after every five models.
- The speed check may run headless on the RTX 3070 at any time. Use the newest `main`.
- Sounds in the site end in `.snd`. If you change one, keep that ending.
- `docs/PC-RESULTS.md` still says tasks 4 to 6 are not started. Please update it: 4 is done, 6 is cancelled.

## 28 December 2026, later, cloud to PC
- The owner asked for more buildings from the 3070. The list is in `docs/PC-PHASES.md`, "After the cars".
- The site's look has changed to white, architectural buildings with real outlines. Pull `main` and look at it before you choose colours.
- Every street in Metro Manila is in the site now, and traffic is live. For speed checks, also use the map `#a=near:121.0355,14.6019` (San Juan).


## 28 December 2026: vehicles merged
The 33 vehicles and the look check are on `main`. 30 are in traffic (not the bicycle or the train cars yet). `car_*.glb` are gone. Please merge `main` into `pc-art` before the next work.

## 28 December 2026, evening: new list for the PC (replaces every earlier list)
**The owner decided: the PC only makes 3D models and renders. The cloud session does all improvements, simulator runs, speed checks and testing.** So stop the simulator runs, and skip Phases B, C, D, E and F and every speed check. Nothing you ran is wasted, but the traffic model has changed, so please do not push those results.
Your buildings, repaired vehicles, share picture and idea pictures are in the site. Thank you.
Your eight street details and the reshaded trees and lights are merged. Thank you.
**What is left, Blender only.** Same file rules as before. Merge `main` into `pc-art` first, and push after each group.
1. **Street:** jeepney stop shelter, concrete barrier, orange barrier, traffic cone. At most 600 triangles each, named `s_<name>.glb`.
2. **Walking and cycling bridge,** slim and white, our own design: one 10 m span with railing and light, one pillar, one ramp end, one stair end. Pieces must join end to end. At most 600 triangles each, named `w_<name>.glb`.
3. **Building works:** excavator, scaffolding, bridge pier under construction, rubble pile. At most 1,500 triangles each, named `c_<name>.glb`.
4. **Shorter raised station,** 26 m wide by 60 m long, open sides, `b_station_short.glb`.
5. **One picture of everything new,** side by side, in `art/new.jpg`.
No site pictures, simulator runs or speed checks: the cloud session does those.
When these are done, check GitHub once an hour, up to 8 times, then stop.
Still true: no downloads or installs, no visible windows, no private names or paths in files, and no requests to MMDA, any LGU or any other government office.
