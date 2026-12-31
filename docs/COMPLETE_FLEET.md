# M04.2.2c · Complete battlefield fleet

[Normal match](https://star-realms-rts-git-milestone-ccbfcc-christopherstackhouse-beep.vercel.app/?performance=1) · [Shipyard](https://star-realms-rts-git-milestone-ccbfcc-christopherstackhouse-beep.vercel.app/?shipyard=true&compare=all) · [Inventory](FLEET_INVENTORY.md)

The [shared renderer](BATTLEFIELD_MODELS.md) supports 3 neutral, 7 Trade Federation, 6 Star Empire, 6 Machine Cult and 8 Blob designs. All ships retain the original geometry, materials and relative dimensions. Factions determine appearance. Ownership rings and HUD indicators show who commands each ship.

| Local scenario | Opening | Playtest |
|---|---:|---|
| A · [Complete fleet parade](https://star-realms-rts-git-milestone-ccbfcc-christopherstackhouse-beep.vercel.app/?sandbox=approvedFleet&performance=1) | 30 | Inspect each faction row with combat off |
| B · [Star Empire fleet](https://star-realms-rts-git-milestone-ccbfcc-christopherstackhouse-beep.vercel.app/?sandbox=starEmpire&performance=1) | 12 | Fly a fighter and Corvette formation |
| C · [Machine Cult fleet](https://star-realms-rts-git-milestone-ccbfcc-christopherstackhouse-beep.vercel.app/?sandbox=machineCult&performance=1) | 12 | Compare Bots with heavy Mechs |
| D · [Blob fleet](https://star-realms-rts-git-milestone-ccbfcc-christopherstackhouse-beep.vercel.app/?sandbox=blobFleet&performance=1) | 20 | Move a swarm around the Mothership |
| E · [Star Empire vs Blob](https://star-realms-rts-git-milestone-ccbfcc-christopherstackhouse-beep.vercel.app/?sandbox=empireVsBlob&performance=1) | 32 | Watch the approach and initial volleys |
| F · [Trade Federation vs Machine Cult](https://star-realms-rts-git-milestone-ccbfcc-christopherstackhouse-beep.vercel.app/?sandbox=convoy&performance=1) | 17 | Follow traders and escorts through the strike |
| G · [Capital ship showdown](https://star-realms-rts-git-milestone-ccbfcc-christopherstackhouse-beep.vercel.app/?sandbox=capitals&performance=1) | 7 | Swap capital ships between sides |
| H · [Mixed fleet battle](https://star-realms-rts-git-milestone-ccbfcc-christopherstackhouse-beep.vercel.app/?sandbox=mixedBattle&performance=1) | 50 | Compare ownership across factions |
| I · [Large-scale battle](https://star-realms-rts-git-milestone-ccbfcc-christopherstackhouse-beep.vercel.app/?sandbox=largeBattle&performance=1) | 200 | 100 per side, demanding on software GPUs |
| J · [Open skirmish](https://star-realms-rts-git-milestone-ccbfcc-christopherstackhouse-beep.vercel.app/?sandbox=openSkirmish&performance=1) | 20 | Normal economy plus configurable raids |

## Manual checks

1. All ten scenarios start paused. Choose a scenario in the right panel. Use Resume, speed, Advance 1 second and Reset scenario. Battles begin with Reveal Battlefield on. Turn it off to check sensor boundaries.
2. Expand Fleet tools, choose faction, design, quantity and owner. Select Spawn on map and tap a free location. Escape cancels. Placement finds nearby available positions and may place fewer ships when crowded. The local limit is 256 including pending orders. Select ships to remove or disable them, or clear either side.
3. Select a friendly formation and issue movement and attack orders. Check turns, health, faction markings, team rings and loss of contacts. Use command and cinematic zoom. Try 0.5× to 3× visual scale. Strategic zoom uses icons unless full models are enabled in Settings. F3 or Performance overlay opens local statistics.
4. Test Unlimited Trade, extra testing capacity, Instant deployment and Instant repair. Disable automatic recovery holds repairs even with instant repair enabled. Release the hold to inspect redeployment at home. Verify there is one active ship per repaired ID. Disable automatic combat for lineup comparisons. These controls and recorded fleet edits stay local. They are absent from the network command schema.
5. Open skirmish starts with the standard economy. Buy a ship through the regular Trade Row. Observe trading and capacity. Four Blob Fighters attack every 45 simulated seconds by default. Change the interval or choose Off. This is a scripted wave only.
6. Check original colors, organic tails, weapon alignment and optical emitters at close range. Future work includes artist-confirmed muzzles, body-size review, model-specific wrecks and physical GPU profiling. This build keeps the existing wreckage and combat effect system.

## Diagnostic measurements

Built client, local HTTP, headless Chromium at 1500 × 820, DPR 1, Standard, High FX, 1× models, WebGL 2 via ANGLE Vulkan SwiftShader. Four shared CPU cores, with some concurrent build and validation work. Physical GPU performance is unknown. Reproduce with the client dist served at 127.0.0.1 on port 4190 and `npx tsx tests/fleet-browser.ts`. Use the system Chromium path or set PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH.

Each short sample uses six consecutive animation intervals rounded to milliseconds after warmup. Paused views rotate with E to force draws. The opening, recovery and active combat samples run live. Combat starts four simulated seconds into the 200-ship scenario. Recovery starts after disabling the parade. Average FPS uses total time, median FPS uses the median of reciprocals. With this sample size the slowest 1% is a single frame and nearest-rank p95 and p99 coincide. Treat tails as observations only. The overlay's rolling window differs. Browser frame scheduling and software GPU work can overlap.

| Case | Avg FPS | Median FPS | 1% low | p50 ms | p95/p99 ms | Visible GLBs | Wrecks | Triangles | Calls | Last sim ms | JS MiB start → end |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---|
| approvedFleet | 0.353 | 0.354 | 0.262 | 2841.5 | 3817 | 30 | 0 | 276,976 | 224 | 0.00 | 15 → 15 |
| recovery | 7.194 | 8.033 | 5.000 | 125 | 200 | 0 | 30 | 5,004 | 14 | 0.00 | 15 → 17 |
| normal | 1.978 | 1.429 | 1.277 | 700 | 783 | 10 | 0 | 107,736 | 33 | 0.30 | 8 → 8 |
| mixedBattle | 0.279 | 0.277 | 0.268 | 3616.5 | 3733 | 50 | 0 | 451,388 | 224 | 0.00 | 15 → 15 |
| largeBattle&fleetSize=100 | 0.167 | 0.168 | 0.139 | 5941.5 | 7183 | 96 | 0 | 891,780 | 221 | 0.00 | 15 → 16 |
| largeBattle | 0.095 | 0.095 | 0.087 | 10533 | 11466 | 188 | 0 | 1,744,332 | 224 | 0.00 | 15 → 15 |
| combat | 0.107 | 0.107 | 0.089 | 9349.5 | 11216 | 158 | 41 | 1,296,406 | 186 | 3.70 | 15 → 18 |

All visible ships in those WebGL samples used approved geometry. Rotation culled some ships. The last submission includes terrain and indicators. The recovery row samples the wreck-only phase. Heap figures use CDP after garbage collection, rounded to MiB. Combat and recovery use the preceding loaded scene as their starting point. These observations exclude native buffers and GPU memory and cannot establish long-term leak behavior.

| Case | Unique GLBs | Local transfer window ms | Navigation to observed ready frame ms |
|---|---:|---:|---:|
| approvedFleet | 30 | 1126 | 31864 |
| normal | 2 | 59 | 8521 |
| mixedBattle | 30 | 521 | 33357 |
| largeBattle&fleetSize=100 | 30 | 489 | 82901 |
| largeBattle | 30 | 304 | 80447 |

Transfer spans first request to last response. Ready includes startup, decode, batching, shader work, drawing and polling until the overlay reports zero placeholders. Local transfers completed well before full readiness. Draw calls stayed around 224 from 30 to 200 because repeated designs reuse batches. Submitted triangles increased substantially. Software rendering is a strong candidate for the slow frames. These data do not isolate shader, geometry, compositing or driver costs. No quality reduction was applied.

### Simulation

Run `npx tsx tests/fleet-lab-benchmark.ts` with seed 2026. Each tick includes both projections. Normal includes both sides under fog. Battles run from the opening through engagement. Recovery covers 120 simulated seconds and ends with all 30 active again.

| Scenario | Initial → final active | Ticks | Mean ms | p50 | p95 | p99 |
|---|---|---:|---:|---:|---:|---:|
| normal | 20 → 20 | 200 | 0.820 | 0.231 | 3.020 | 7.578 |
| approvedFleet | 30 → 30 | 200 | 0.309 | 0.082 | 2.217 | 4.804 |
| mixedBattle | 50 → 29 | 200 | 2.333 | 1.309 | 6.841 | 9.862 |
| half | 100 → 60 | 200 | 3.967 | 3.231 | 7.807 | 10.493 |
| largeBattle | 200 → 113 | 200 | 4.788 | 3.976 | 9.716 | 16.401 |
| recovery | 30 → 30 | 2400 | 0.108 | 0.036 | 0.381 | 1.836 |

## Battlefield captures

These images come from the built game at 1500 × 820. The performance panel uses the rolling window, so its figures can differ from the short samples above.

- [Command view of all 30](playtest/c-approvedFleet.jpg) · [Strategic icons](playtest/c-strategic.jpg) · [Closer inspection](playtest/c-close.jpg) · [Cinematic capital ships at 2×](playtest/c-capitalDetail.jpg)
- [Star Empire](playtest/c-starEmpire.jpg) · [Machine Cult](playtest/c-machineCult.jpg) · [Blob swarm](playtest/c-blobFleet.jpg)
- [Empire vs Blob](playtest/c-empireVsBlob.jpg) · [Convoy vs Machine Cult](playtest/c-convoy.jpg) · [Capital ship combat](playtest/c-capitals.jpg) · [Mixed fleets](playtest/c-mixedBattle.jpg)
- [Normal opening](playtest/c-normal.jpg) · [Mass disablement](playtest/c-disabled.jpg) · [12 redeployed and 18 repairing](playtest/c-repaired.jpg)
