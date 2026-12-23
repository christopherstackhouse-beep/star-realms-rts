# M03.4 combat playtest

## Provisional assignments

Sizes 0–5 correspond to the database classes Utility, Fighter, Frigate, Cruiser, Battlecruiser and Capital. Size controls the penalty. Role controls [weapon and targeting settings](../data/combat/PROTOTYPE_COMBAT.json). The old column reports effective M03.3 range, including zero for ships without printed combat. All distances use battlefield units.

| Ships | Size | Role | Old | Max | Preferred |
| --- | ---: | --- | ---: | ---: | ---: |
| Scout, Explorer, Federation Shuttle, Cutter, Embassy Yacht, Freighter, Trade Pod, Trade Bot, Supply Bot, Survey Ship | 0 | Support | 0 | 0 | — |
| Stealth Needle | 2 | Support | 0 | 0 | — |
| Missile Bot | 1 | Interceptor | 75 | 180 | 108 |
| Viper | 1 | Fighter | 75 | 200 | 140 |
| Imperial Fighter, Battle Pod | 1 | Fighter | 75 | 220 | 154 |
| Blob Fighter | 1 | Harassment | 75 | 200 | 140 |
| Corvette, Imperial Frigate, Ram, Patrol Mech | 2 | Corvette | 120 | 300 | 240 |
| Trade Escort, Blob Destroyer, Battle Mech | 3 | Destroyer | 180 | 400 | 320 |
| Battle Blob, Flagship, Blob Carrier, Battlecruiser | 4 | Cruiser | 240 | 500 | 425 |
| Missile Mech | 4 | Artillery | 240 | 800 | 740 |
| Command Ship, Mothership, Dreadnaught | 5 | Capital | 300 | 600 | 510 |
| Test Corvette battery, harassment sandbox only | 2 | Artillery | — | 800 | 740 |

The test battery uses Corvette hull, speed and 0.125 base damage every 1.25 seconds. Only the local fixture receives this override. Catalog identities, abilities, printed Combat, firing intervals, hulls, speeds, deck, costs, trade yields, deployment and capacity remain unchanged.

## Acquisition and positioning

Balanced uses the role's preferred targets. Interceptors seek fighters and raiders, fighters seek capitals and artillery, corvettes seek fighters and interceptors, destroyers seek cruisers and capitals, cruisers seek medium and heavy combatants, capitals seek capitals and cruisers, artillery seeks structures and capitals, and harassers seek support or active trade ships. Ships and Structures replace the role preference. Explicit Attack takes precedence while valid. Otherwise keep the current in-range contact, prefer a shot now over pursuit, then rank by preference, immediate threat and distance with stable ID ties. Active raiders remain restricted to detected traders.

The sensor floor rises from weapon range plus 30 to range plus 85. Scout coverage rises from 320 to 410 to allow a full one-second review interval before a moving Scout crosses the 265-unit Viper danger buffer. Detection still requires friendly coverage. Traders keep the 65-unit margin, remembered hazards and confirmed-clearance rules. Long-range threats can still require allied recon. The larger test detour delivered at tick 640. The mixed engagement moved its Viper lines 100 units north to leave space for a diversion. Last Stand uses stationary opponents so all three remain in blast range.

Homeworld sensors remain at 425. Defensive, aggressive and designated pursuit limits remain 275, 550 and 1,000. They limit chasing beyond weapon reach. Ships can fire farther from their anchor if already in range. Escorts prioritize returning to their 85-unit station. Hold stays fixed. Ordinary movement and formation changes take precedence. Attack-move resumes its previous route after combat.

Weapons fire before steering. Approaches refresh at most every eight ticks and can spread along the firing arc according to nearby friendly positions. Within 12 units of preferred range ships stop closing. A single terrain-clear correction of up to 38 units per continuous engagement allows space for neighbors within 44 units. Checks have a 24-tick cooldown. Changing targets without breaking contact grants no extra retreat. Crowded ships can still overlap. There is no hard collision or formation wait.

## Standard damage

Interpolate linearly between adjacent samples at 0%, 25%, 50%, 75% and 100% range. Fighters, interceptors and raiders retain full effectiveness. The first two samples are identical. Corvette, destroyer, cruiser, capital and artillery start at 90%, 75%, 65%, 50% and 35%, respectively. At half range they reach 100%, 90%, 85%, 75% and 65%. All reach full damage at 75% range.

Multiply base damage by `1 - (1 - effectiveness) × sizeFactor`. For size differences of one, two or at least three steps the factor is 0.5, 0.75 or 1. Equal or larger targets and all structures receive full damage. No per-hit rounding or minimum range applies. Last Stand bypasses this calculation.

- A Corvette at 50 units deals 0.11875 to a Viper and 0.125 to another Corvette.
- A Battle Blob at 125 units deals 1.3 to a Viper, 1.475 to a Corvette and 2 to a homeworld.
- A Dreadnaught at 225 units deals 1.09375 to a Viper, interpolating from 50% to 75%.

## Manual checks and screenshots

Open each query on the client, enable Range diagnostics, and advance one second at a time. Inspect a ship to change the overlay. Reset before comparing trials.

| Trial | What to check |
| --- | --- |
| [Range comparison](playtest/ranges.jpg) `?sandbox=ranges` | Compare the three lanes at 2 seconds. Each fires at maximum reach before closing. The Battle Blob destroys its target quickly. |
| [Isolated](playtest/swarm.jpg) `?sandbox=swarm` | Watch the fighter arc form and capital effectiveness fall near 50%. Check that the capital stops backing away. |
| [Screened](playtest/screened.jpg) `?sandbox=screened` | Compare the same swarm at 10 seconds. The Dreadnaught retained 15.6/18 hull versus 3.4/18 alone. Both escorts fell. |
| [Harassment](playtest/harassment.jpg) `?sandbox=harassment` | Compare maximum and preferred circles. Vipers cannot detect the distant Corvette alone. Order the Corvette closer and inspect return fire. |

Also try Hold, a manual Attack and a spread Move through contacts. Compare Raid and Blockade after one deposit, withdraw and watch trade resume. Check the Explorer split and siege outcome. Watch for excessive screening benefits, uncontested artillery against short sensors, and overlapping arcs in tight terrain. These scripted results do not establish match balance.

## Headless measurement

Run `npx tsx tests/combat-benchmark.ts` with Node 24.22.3. Each run starts 100 Imperial Fighters and 100 Blob Fighters, advances 400 ticks, projects both players every tick and drops the first 20 samples. The same placement and seed ran on the starting commit and M03.4. Values below are medians of three run statistics, with the highest single sample reported separately.

| Revision | Median ms | p95 ms | Worst ms | Survivors |
| --- | ---: | ---: | ---: | ---: |
| M03.3 2d1d4fb | 0.868 | 4.262 | 17.295 | 60 |
| M03.4 | 1.033 | 3.941 | 25.711 | 64 |

The median increased about 19%. Tail timings vary between runs. Both stayed within 50 ms here. Different casualty patterns change the work per tick. Timing excludes rendering and network transport.
