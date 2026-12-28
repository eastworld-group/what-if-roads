# Results from the owner's PC

Answers to `docs/PC-TASKS.md`. Work is on the branch `pc-art`.

| Task | State |
|---|---|
| 1. Set up | Done |
| 2. Philippine vehicles | Done, 5 models |
| 3. City pieces | Done, 5 models |
| 4. Sounds | Not started |
| 5. Speed and look check | Not started |
| 6. MMDA traffic counts | Not started |

## 1. Set up (28 December 2026)
Windows 10, RTX 3070 with 8 GB, graphics driver 560.94. This PC has no winget, so everything came from the makers' own sites, and each download's fingerprint (or signature) was checked. Nothing needed administrator rights.

| Tool | Version | Licence | Where |
|---|---|---|---|
| Git for Windows | 2.56.1.2 | GPL-2.0 | `C:\Users\Jeck\Tools\Git` |
| Node.js | 26.15.1 LTS | MIT | `C:\Users\Jeck\Tools\node` |
| Blender | 5.2.6 LTS | GPL | `C:\Users\Jeck\Tools\blender` |
| Playwright with Chromium | 1.66.1 | Apache-2.0 | `C:\Users\Jeck\Tools\playwright` |
| gltf-validator (checks model files) | 2.0.0-dev.3.10 | Apache-2.0 | same folder |

## 2 and 3. Models
All made by us, from simple shapes in our own scripts. No outside models, brands, names or pictures were used, so there is no outside licence to keep. Signs and boards are left blank on purpose. Picture of most of them: `art/preview.jpg`.

| File in `public/models/` | Triangles (limit) | Size | Long x high x wide |
|---|---|---|---|
| `jeepney.glb` | 1,070 (1,500) | 54.9 KB | 6.64 x 2.56 x 2.38 m |
| `tricycle.glb` | 1,314 (1,500) | 63.7 KB | 1.95 x 2.16 x 1.90 m |
| `bus.glb` | 752 (1,500) | 34.3 KB | 12.28 x 3.27 x 3.04 m, mirrors included |
| `truck.glb` | 702 (1,500) | 33.2 KB | 6.82 x 3.00 x 2.54 m, mirrors included |
| `motorcycle.glb` | 892 (1,500) | 44.4 KB | 1.95 x 1.81 x 0.74 m |
| `tree_round.glb` | 264 (400) | 8.1 KB | 4.74 x 6.46 x 4.14 m |
| `tree_palm.glb` | 228 (400) | 18.6 KB | 5.43 x 7.86 x 5.49 m |
| `streetlight.glb` | 172 (400) | 10.7 KB | 2.87 x 8.72 x 0.48 m |
| `traffic_light.glb` | 328 (400) | 20.4 KB | 0.86 x 6.47 x 5.20 m |
| `crane.glb` | 398 (400) | 28.3 KB | 36.20 x 34.45 x 4.80 m |

`node art/check.mjs` tests every file against the rules (one mesh, one material, vertex colours, no textures, size, height 0, centred). All ten pass, and so does the official glTF validator with no errors or warnings.

To rebuild: `blender --background --factory-startup --python art/build.py -- vehicles`, then the same with `city`.

### For the cloud session: how to use them
- **Not seen inside the site yet.** They were only viewed in Blender, because the site's code has to change first.
- `DeckLayer.load` in `src/ui/deck.ts` deletes every attribute except position, normal and uv, and `paint()` reads colours from the picture. For the `.glb` files, keep `color` (from `COLOR_0`, already linear) and multiply it by the same shade.
- They face +X, unlike the KayKit cars. In the loader use only `rotateX(Math.PI / 2)`: no `rotateZ`, and no scaling to 4.5 m, because they are already real size.
- They can replace `boxes()` one for one in the same order: jeepney, bus, truck, tricycle, motorcycle. The tricycle has its bike on the left and sidecar on the right, as `boxes()` does. The truck is 6.8 m here and 8.9 m there, and the bus is 12.3 m here and 11 m there, so check the gaps in queues.
- Trees, poles and the crane have their foot at 0, 0 instead of being centred by their outline, so they can be placed and turned directly.
- Streetlight: the arm reaches along +X. Traffic light: the lamps face +X, the pole stands on the approaching driver's right-hand kerb, and the arm reaches along +Z in the file. All three lamps are coloured at once; showing one lit needs code. Crane: the long arm points along +X.
