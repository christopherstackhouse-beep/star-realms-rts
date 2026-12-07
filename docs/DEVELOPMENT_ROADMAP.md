# Development milestones
| ID | Scope | Acceptance criteria |
|---|---|---|
| M0 | Foundation | Workspaces install/build; deterministic headless tick, validated catalog, command interface, local/server adapter smoke tests, placeholder browser screen; no gameplay beyond scaffolding |
| M1 | Battlefield and movement | Frontier renders; camera, selection, move, bounds, soft avoidance; same commands headless and rendered |
| M2 | Economy and market | Eight Scouts trade automatically; cargo and fractional accounting; finite shared five-slot market, unlimited neutral offers; atomic purchase test |
| M3 | Combat | Automated targeting, damage and disablement; no frame-rate dependence; Last Stand tests |
| M4 | Recovery and capacity | Concurrent repairs, instant repair, reserve and reintegration, relay loss; active/contracted limits tested |
| M5 | Bases and ally | Placement, construction, recovery, nonrecursive outpost protection, ally and jam rules tested |
| M6 | Objectives | Pirates, capture, one-time rewards, transferred ongoing benefits, route fallback |
| M7 | AI match | Three difficulty profiles, complete match with victory, pause/speed, scripted replay and no hidden state access |
| M8 | Private multiplayer | Two browser clients, room join, authoritative purchases, visibility isolation, reconnect/disconnect test |
| M9 | Core roster | All 50 designs available with reviewed typed abilities and tests; no unsupported active effects |
| M10 | UX and assets | Touch controls, cinematic toggle, advisor alerts, accessibility and asset placeholders/local overrides |
| M11 | Balance and performance | Recorded match results, 15–25 min target analysis, desktop/mobile profiling, regression suite |

Prototype roster: Scout, Viper, Explorer, Command Relay, Cutter, Trading Post, Blob Fighter, Battle Blob, Trade Bot, Mech World, Battle Station, Imperial Fighter, Corvette, War World. Use subset quantities for prototype market; full deck at M9. Network contracts and minimal adapter tests begin at M0. Do not defer architecture until M8.
