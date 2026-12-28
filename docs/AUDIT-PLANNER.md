# A planner's audit, 28 December 2026

Written as a licensed urban planner and traffic engineer trying the sandbox for fun. Role-play only: nobody at MMDA, an LGU or any other office was contacted.

## Score
| | Before | Now | Grade | What would make it A+ |
|---|---|---|---|---|
| Fun to look at | 9 | 9.5 | A | Real building fronts and signs, from an open source |
| Easy to start | 8 | 9 | A | Watch five real beginners and fix where they get stuck |
| Building tools | 8 | 8.5 | A- | Real lane and junction shapes |
| Fun as a road game | 6 | 8 | B+ | More maps with goals. It stays about roads: no growing buildings |
| Trustworthy for comparing ideas | 7 | 8 | B+ | Balintawak and C-5 North must settle |
| Trustworthy for real approval | 4 | 5 | C- | Not possible with software alone: it needs real counts and a licensed engineer |
| **Overall** (average) | **7** | **8** | **B+** | |

These are my own judgement, not a user survey. No real beginner has been watched using it.

## Verdict
Good for comparing ideas and for explaining them to people. Not good enough to design or approve a real project.

## Test: C-5 at R. Lanuza Avenue, evening rush, three days each
| Fix | Trips on the whole map | Reading |
|---|---|---|
| Two underpasses for C-5 | 0.4% to 1.8% shorter | too small to call |
| One more lane on C-5 | 0.5% shorter to 1.3% longer | no real difference |
| Bus lane on C-5 | 0.9% shorter to 1.5% longer | no real difference |
| No traffic lights | 3.2% to 6.8% longer | worse |
| Underpasses and no lights | 3.9% to 15.4% longer | worse |
| No left turn from C-5 | 5.1% to 20.7% longer | worse |
| Large roundabout | 31% to 49% longer | much worse |

All settled (gap under 0.05). The order makes sense to a planner: a roundabout cannot carry a road this busy.

## Fixed during this audit
1. **Tunnel ramps were too steep,** up to about 15%. They now take 85 m when there is room, about 7%. A JICA report citing the DPWH Road Safety Design Manual gives 6% as recommended and 7% as the limit for ramps.
2. **No slope was shown.** The side view now gives the steepest part and warns above about 7%, or 8% for walking bridges.
3. **No level of service.** Clicking a road now shows how much of its room is used and a letter from A to F. Bands A to D are from DPWH Department Order 22 of 2013; E and F follow the usual reading and were not checked against the order.
4. **Trains and stations were missing** from the 3D view.
5. **Number coding** can be lifted or made stricter.
6. **Jeepneys stop** on their real routes and take part of the kerb lane. Loading bays give it back.
7. **Longer green** for one road at its lights, and a **timer** that sets the green seconds at any light. Lights nobody has set still use a 100-second round.

8. **A game** with a budget, support, goals and 3% more traffic each year. It can be played in Makati and Ortigas, where strong plans within the budget reached A+: trips 17.5% and 13.3% shorter.
9. **The printed report** now has hours saved, road grades, and what a licensed engineer still has to do.

The C-5 test above was made before items 5 to 7.

## Still missing, most useful first
1. **Linked lights** along one road (a green wave).
2. **People crossing the road.** They do not slow anyone down yet.
3. **Results in people, not only vehicles.** A bus lane may look bad for cars and still move more people.
4. **Trains carry nobody in the test.** A new road or line does not change how people choose to travel.
5. **Real cost.** The game has made-up prices. A real price range needs an open source.
6. **Flooding.** An underpass in a flood-prone street is a bad idea, and the sandbox does not say so.
7. **More cars later.** New roads attract more traffic after a few years. The test only looks at today.
8. **Two maps are still rough:** Balintawak now carries its real EDSA traffic but does not fully settle. C-5 North does not settle, and EDSA there carries about 4,200 vehicles an hour against 6,000 published.
9. **Turning space and merging length** for trucks and buses are not checked.

## Open-source material looked at
| What | Licence | Use |
|---|---|---|
| Jeepney and bus routes in OpenStreetMap | ODbL, as our roads | **added** |
| [suncalc](https://github.com/mourner/suncalc) | BSD-2-Clause | **added**: real sun direction |
| [n8ao](https://github.com/N8python/n8ao) | CC0 | soft contact shadows, a more architectural look. Left out: it would have to redraw the whole map each frame and slow weak computers |
| [osm2streets](https://github.com/a-b-street/osm2streets) | Apache-2.0 | real lane and junction shapes. Left out: its interface is not stable yet |
| Project NOAH flood maps | reported as ODbL, not confirmed | flood warnings. It is a state university project, so the owner decides first |
| [sakayph/gtfs](https://github.com/sakayph/gtfs) | not open: government terms, last changed 2015 | do not use |
