# Development milestones
| ID | Scope | Acceptance criteria |
|---|---|---|
| M0 | Foundation | Workspaces install/build; deterministic headless tick, validated catalog, command interface, local/server adapter smoke tests, placeholder browser screen; no gameplay beyond scaffolding |
| M1 | Battlefield and movement | Frontier renders; camera, selection, move, bounds, soft avoidance; same commands headless and rendered |
| M2 | Economy and market | Eight Scouts trade automatically; cargo and fractional accounting; finite shared five-slot market, unlimited neutral offers; atomic purchase test |
| M3 | Combat | Automated targeting, damage and disablement; no frame-rate dependence; Last Stand tests |
| M4 | Recovery and capacity | Concurrent repairs, instant repair, reserve and reintegration, relay loss; active/contracted limits tested |
| M04.3 | Fleet Inventory and Machine Cult scrapping | After M04.2, verify roster management, single-use charge grants, confirmed permanent retirement and capacity accounting |
| M5 | Bases and ally | Physical orbital construction zones, placement, construction, recovery, nonrecursive outpost protection, ally and jam rules tested |
| M6 | Objectives | Pirates, capture, one-time rewards, transferred ongoing benefits, route fallback |
| M7 | AI match | Three difficulty profiles, complete match with victory, pause/speed, scripted replay and no hidden state access |
| M8 | Private multiplayer | Two browser clients, room join, authoritative purchases, visibility isolation, reconnect/disconnect test |
| M9 | Core roster | All 50 designs available with reviewed typed abilities and tests; no unsupported active effects |
| M10 | UX and assets | Touch controls, cinematic toggle, advisor alerts, accessibility and asset placeholders/local overrides |
| M11 | Balance and performance | Recorded match results, 15–25 min target analysis, desktop/mobile profiling, regression suite |

Prototype roster: Scout, Viper, Explorer, Command Relay, Cutter, Trading Post, Blob Fighter, Battle Blob, Trade Bot, Mech World, Battle Station, Imperial Fighter, Corvette, War World. Use subset quantities for prototype market; full deck at M9. Network contracts and minimal adapter tests begin at M0. Do not defer architecture until M8.


## M04.3 — Fleet Inventory and Machine Cult scrapping

Approved for implementation after M04.2 and before M5. This supersedes the earlier omission of owned-ship scrapping. Last Stand remains a separate combat mechanic.

- Open the private Fleet Inventory from the capacity counter at any time. Keep play running with normal single-player pause available. Show grouped composition and individual ships with fleet, role, hull, recovery status and capacity. Filter by faction, role, status and fleet.
- Allow ship selection, camera focus, membership changes including recovering ships, reinforcement orders and rally controls. Offer Create Fleet for membership only and Create and Assemble for coordinated movement. Respect recovery and capacity gates.
- Light up a counted scrap indicator beside capacity. Open the same inventory in scrap selection mode. Trade Bot, Missile Bot, Supply Bot and Battle Mech grant one charge each on first successful deployment. Patrol Mech grants one on first qualifying ally activation. Gate that trigger on M5 ally support if needed. Recovery never grants another charge. Ship-generated charges accumulate without a cap and persist independently of their source.
- Spend one charge per active, repairing or previously deployed ready-reserve ship, including the granting ship. Exclude structures and ships awaiting their first launch. Review a batch with ship identities, charges spent, capacity released and zero refund. Require explicit confirmation.
- Validate ownership, eligibility and charge balance atomically on the server and in local play. Reject stale or invalid batches without partial changes. Permanently terminate contracts, remove recovery, wreckage and fleet references, release contracted and applicable active capacity, then reevaluate reserve launches. No Trade cost, refund, cargo deposit or Last Stand. Test cancellation, duplicate submissions, replay and multiplayer privacy.

## M5 construction direction

Use physical orbital construction slots around controlled locations. Start with the homeworld and integrate captured sites as M6 objectives become available. Slot counts, control-loss rules and recurring Machine Cult outpost abilities remain balance decisions for later testing. Structures stay outside ship scrapping.
