# What If Roads

A free website sandbox for trying road ideas on the real map of the Philippines. Pick an area, change the roads, press "Test it", and compare traffic before and after. Every idea can be shared as a link.

## How the test works

- The same trips are made before and after the change. Drivers try routes, meet queues and switch until switching barely helps.
- Each idea is tested on three made-up days: normal, a little quieter and a little busier. The site says so when a test does not settle.
- Trips are **estimates**, based on where people live and where businesses are. They are not counts of real vehicles.
- Lane counts are mostly estimates based on the type of road, because the map data has few real ones.

Use the results to compare ideas. They are not a forecast and do not replace a traffic study.

## Data

- Roads, buildings, water and names: © OpenStreetMap contributors (ODbL), through Overture Maps.
- Population: High Resolution Settlement Layer by Meta and CIESIN, Columbia University.

Nothing is copied or traced from Google Maps, Waze or satellite images.

## Run it

```
npm ci
npm run dev      # open the site on your computer
npm test         # run the checks
npm run build    # build the site into dist/
```

`scripts/build_map.py` rebuilds the road files for the areas in `scripts/areas.json`. `scripts/build_tiles.py` rebuilds the background map and needs `tippecanoe`.

Current state and next steps: [HANDOVER.md](HANDOVER.md).
