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

## 28 December 2026, evening: new list for the PC
Your buildings, repaired vehicles, share picture and idea pictures are merged into `main`. Thank you. The raised station will replace the solid station blocks over EDSA.
Please do these in order. Merge `main` into `pc-art` first, and push after each one.
1. **Stop the simulator runs you have going and delete their results.** The traffic model changed today (real lanes, slower rush hour, times of day, turning back beyond the map edge), so the old numbers no longer count. Then run every ready-made idea again on days 0, 1 and 2 with the newest `main`, and `npm run check -- <area> evening 20` and `npm run pace -- <area> evening 20` for every map. `npm run day` now uses the evening rush by itself. In `research/runs.mjs`, replace the `gap` jobs with the `check` and `pace` jobs. Save the output in `research/runs/`.
2. **Street details** (Phase G item 6), starting with footbridge with stairs, bus stop, concrete barrier, orange barrier, traffic cone, jeepney stop shelter.
3. **Speed again on the 3070,** in the Top view and 3D at evening rush on `#a=c5-north` and `#a=makati`, Low, Medium and High. Many more cars are drawn now.
4. **Jam pictures:** ten close pictures of red roads in 3D at evening rush, in `docs/look/jams/`, JPEG, at most 300 KB each. Under each, say which vehicles overlap or stand off the road.
5. **Building works** (Phase A item 4): excavator, scaffolding, bridge pier under construction, rubble pile.
6. Then the player check (Phase E item 3). Phones are not a priority: desktop browsers first.
Still true: no downloads or installs, no visible windows, no private names or paths in files, and no requests to MMDA, any LGU or any other government office.
