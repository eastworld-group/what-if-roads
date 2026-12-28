# What If Roads: working rules

A free website sandbox. Anyone changes real Philippine roads on a real map, presses "Test it" and sees whether traffic improves. Think SimCity or Cities: Skylines on the real Metro Manila. Read `HANDOVER.md` first: it has the current state, known problems and next steps.

## The owner's rules
- Never copy or trace Google Maps or Waze. That includes their styling, icons, photos and screenshots.
- Satellite photos may be shown only from an openly licensed source, with credit (the owner chose this on 28 December 2026; the site uses Copernicus Sentinel-2). Never trace roads or buildings from them.
- Don't invent roads and call them real. Real roads come from OpenStreetMap, with visible credit.
- It is a website, not an app. Desktop web first, mobile later.
- Keep it fun and easy, not technical. Show data so people can see whether an idea really works.
- New roads must blend into the map. No random lines: roads curve, join properly and avoid buildings. Building through houses means demolishing them first, and the site shows that.
- People can use their own AI by copying text in and out. No connector or server.
- Never request data from MMDA, any local government (LGU) or any other government office: no FOI requests, forms, emails, calls or accounts. Do not use the FOI portal at all.
- Finish Metro Manila before deciding whether to cover more places.
- It is a road improvement test. Do not add growing towers, homes or shops, or change real buildings for looks (owner, 28 December 2026).
- After each phase: run the checks, push, update the site link, show screenshots, and explain in plain words. The owner does not write code.

## Honest results
- Before and After use the same trips. If a test does not settle (gap over 0.05), the site says so. Never hide that or tune numbers to look good.
- Trips and most lane counts are estimates. Results compare ideas; they are not a forecast or a traffic study.
- Traffic colours always come with a pattern, width or label too.

## Commands
- `npm ci`, `npm run dev`, `npm test`, `npm run build`
- `npm run day -- mckinley 0`: one test day of a ready-made idea, no browser
- `npm run gap -- balintawak-circle 0.7 7000`: does traffic settle, round by round
- `npm run jam -- makati 0.7`: which roads are overloaded
- `node tools/ask.cjs "<request>" <name> <seconds>`: try a typed request in the browser and take pictures (needs Playwright)

Pushing to `main` runs the tests and publishes the site. "Download map data" is started by hand only, because it replaces the tested road files.

## Code map
- `src/sim/`: roads to network, trips, route search, queues, comparison. Runs in Web Workers.
- `src/ui/`: map, styles, 3D houses, bridges and vehicles (`deck.ts` loads only when 3D is used).
- `src/turns.ts`: turn bans and mapped U-turns. `src/ui/lift.ts`: bridge heights. `src/ui/clip.ts`: videos. `src/ui/sound.ts`: sounds.
- `src/ask.ts`: typed requests. `src/share.ts`: share links; treat every link as untrusted input.
- `src/examples.ts`: ready-made ideas. `scripts/`: builds the map files.

Before adding a library, model or dataset, read its licence, keep the licence file and add it to the About list.
