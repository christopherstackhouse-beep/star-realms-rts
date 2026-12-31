# Trade Federation · M04.2.2b

This review covers the isolated Shipyard. Battlefield rendering, simulation, multiplayer and the unit database remain unchanged. The source is the seven originals in upload `167f5b7a8bbcbd624ed68ac66674388d53554742`, directly after `4a17647`. No model derivatives were created.

## Playtest

The links use the PR #5 branch preview. Copy the query string to a local production preview to test offline. The second column is length in Scout units, with the native aspect ratio retained.

| Inspect | Length | Capture |
|---|---:|---|
| [Scout](https://star-realms-rts-git-milestone-ccbfcc-christopherstackhouse-beep.vercel.app/?shipyard=true&ship=scout) | 1.00 | — |
| [Federation Shuttle](https://star-realms-rts-git-milestone-ccbfcc-christopherstackhouse-beep.vercel.app/?shipyard=true&ship=federation_shuttle) | 1.10 | [View](playtest/fleet-federation-shuttle.jpg) |
| [Viper](https://star-realms-rts-git-milestone-ccbfcc-christopherstackhouse-beep.vercel.app/?shipyard=true&ship=viper) | 1.15 | — |
| [Cutter](https://star-realms-rts-git-milestone-ccbfcc-christopherstackhouse-beep.vercel.app/?shipyard=true&ship=cutter) | 1.40 | [View](playtest/fleet-cutter.jpg) |
| [Explorer](https://star-realms-rts-git-milestone-ccbfcc-christopherstackhouse-beep.vercel.app/?shipyard=true&ship=explorer) | 1.65 | — |
| [Embassy Yacht](https://star-realms-rts-git-milestone-ccbfcc-christopherstackhouse-beep.vercel.app/?shipyard=true&ship=embassy_yacht) | 1.85 | [View](playtest/fleet-embassy-yacht.jpg) |
| [Trade Escort](https://star-realms-rts-git-milestone-ccbfcc-christopherstackhouse-beep.vercel.app/?shipyard=true&ship=trade_escort) | 2.10 | [View](playtest/fleet-trade-escort.jpg) |
| [Freighter](https://star-realms-rts-git-milestone-ccbfcc-christopherstackhouse-beep.vercel.app/?shipyard=true&ship=freighter) | 2.40 | [View](playtest/fleet-freighter.jpg) |
| [Flagship](https://star-realms-rts-git-milestone-ccbfcc-christopherstackhouse-beep.vercel.app/?shipyard=true&ship=flagship) | 3.20 | [View](playtest/fleet-flagship.jpg) |
| [Command Ship](https://star-realms-rts-git-milestone-ccbfcc-christopherstackhouse-beep.vercel.app/?shipyard=true&ship=command_ship) | 4.50 | [View](playtest/fleet-command-ship.jpg) |

- [Federation](https://star-realms-rts-git-milestone-ccbfcc-christopherstackhouse-beep.vercel.app/?shipyard=true&compare=trade-federation)
- [All ten · relative](https://star-realms-rts-git-milestone-ccbfcc-christopherstackhouse-beep.vercel.app/?shipyard=true&compare=all&scale=relative)
- [Normalized](https://star-realms-rts-git-milestone-ccbfcc-christopherstackhouse-beep.vercel.app/?shipyard=true&compare=all&scale=normalized)
- [Custom pair](https://star-realms-rts-git-milestone-ccbfcc-christopherstackhouse-beep.vercel.app/?shipyard=true&compare=scout,federation_shuttle)
- [Top](https://star-realms-rts-git-milestone-ccbfcc-christopherstackhouse-beep.vercel.app/?shipyard=true&compare=all&view=top)
- [Strategic](https://star-realms-rts-git-milestone-ccbfcc-christopherstackhouse-beep.vercel.app/?shipyard=true&ship=command_ship&view=strategic)
- [Command](https://star-realms-rts-git-milestone-ccbfcc-christopherstackhouse-beep.vercel.app/?shipyard=true&compare=trade-federation&view=command)
- [Cinematic](https://star-realms-rts-git-milestone-ccbfcc-christopherstackhouse-beep.vercel.app/?shipyard=true&ship=flagship&view=cinematic)
- [Mixed 25](https://star-realms-rts-git-milestone-ccbfcc-christopherstackhouse-beep.vercel.app/?shipyard=true&stress=all&count=25)
- [Command Ship × 25](https://star-realms-rts-git-milestone-ccbfcc-christopherstackhouse-beep.vercel.app/?shipyard=true&stress=trade-federation&ship=command_ship&count=25)

[Seven ships](playtest/fleet-federation.jpg) · [Relative](playtest/fleet-relative.jpg) · [Normalized](playtest/fleet-normalized.jpg) · [Top](playtest/fleet-top.jpg) · [Command Ship ring and markers](playtest/fleet-components.jpg)

1. Choose Inspect and a faction. Orbit, pan, pinch or scroll. Check the Shuttle cabin, Cutter split bow, Yacht crescents, Freighter vaults, Escort shoulders, Flagship bridge and Command Ship ring under the four lighting presets. Use Rear to compare Off, Idle and Maximum.
2. Choose Compare. The faction selector filters the register. Use Compare beneath it to replace the selection. Toggle ships to build a custom set or choose a role pair. The URL accepts comma-separated catalog IDs. Check labels and framing after rotating or resizing. Relative preserves the table above. Normalized sets every length to one. Hide Ship labels when zoomed out.
3. Try Top and Orthographic, then Perspective and Three-quarter. Strategic, Command and Cinematic zoom use the battlefield's 1.07 radian pitch and distance ratios 6900 / 1650 / 660 relative to cinematic framing. These are approximations with the Shipyard field of view. At strategic distance individual details and labels can become crowded. Use Reset View to restore framing.
4. In Components highlight the ring or hide a drive. Check the optional socket markers, reset components, then switch ships to verify edits stay local. Repeat on a touch device via Ships and Details.
5. Stress repeats the selected faction in manifest order. Use All Ships and Mixed All Ships for civilian, fighter, cruiser and capital coverage. Start at 25 and increase to 50, 100 and 200 where practical. Use Diagnostics to monitor frame rate and draw counts. Return to game and check the existing battlefield.

## Asset review

The files in `apps/client/public/models/trade-federation/` are self-contained binary glTF, each with one embedded buffer and no image or texture dependencies. Three.js loads the authored PBR materials, including Porcelain, Cobalt, Titanium, Glass, Ion and, where supplied, Champagne and Lamp. No external files or recoloring are required. The studio environment supplies reflections. The two renderer textures include scene resources.

All files use a scene origin of (0, 0, 0), forward −X, up +Y. The lists below are flat scene children with authored pivot translations in raw XYZ. Dimensions and bounding centers are in the same coordinates. Mesh counts refer to glTF meshes. The Shipyard reports Three.js primitive meshes. All position coordinates were finite and indices in range. No missing referenced parts or render-blocking geometry errors were found. This does not certify topology for physical fragmentation.

The shared `apps/client/src/yard/ships.json` uses yaw 180°, roll 0°, zero extra offset and a display multiplier of 1. The wrapper centers the rotated full bounds and uniformly scales X length to the configured target. Runtime forward is +X. The first node is the hull, with the remaining named children available as potential debris. Vaults are cargo. The inspection markers default off. The hull bounds center is a provisional shield and explosion reference. No authored gameplay sockets are present.

| Design | Exhaust centers in file XYZ | Inferred weapon geometry |
|---|---|---|
| Shuttle | 2.661, ±0.47, ±1.02 | None identified |
| Cutter | 3.318, 0, ±0.52 | Two Lance Ion tips. Combat is zero, so Fire stays hidden |
| Embassy Yacht | 3.755, 0, 0 | None identified. Crescents extend aft beyond the nozzle |
| Freighter | 5.5023, ±0.77, ±0.8 | None identified. Twelve Vault nodes |
| Trade Escort | 4.2625, 0, ±1.51 | Two Carbon faces per Shield |
| Flagship | 7.6972, 0.27, ±2.52 | Two Ash cylinders per Drive. Function uncertain |
| Command Ship | 8.783, 0, ±0.76 / ±2.26 / ±3.76 | Two Ash faces per Hangars node |

Drive membership and Ion end faces were verified against geometry. The loader isolates the aft plane because one Freighter drive also contains forward Ion accents. Its shared primitive still responds as a unit to propulsion. The manifest records measured candidate muzzle centers in file space under `anchors.tips`. These are visual estimates requiring artist confirmation, especially on the Flagship. Their parent component names are authored. Markers describe the intact pose.

For a future faction, follow the [pipeline](SHIP_ASSET_PIPELINE.md). Verify the catalog mapping, case-sensitive slug, checksum, axes, bounds, material assignments and named pivots. Add records and fixtures, inspect both scales, profile the largest design and test missing files and disposal. Faction navigation derives from approved records. Keep gameplay approval separate.

### Federation Shuttle · 1.10×

`/models/trade-federation/FederationShuttle.glb` · 365960 bytes · 7 meshes / 35 primitives · 7756 triangles · 8 materials · emissive Lamp, Ion

SHA-256 `32c036cdca246168f088dc301b6a5913aabebdf51c181090e98834efb675112d`

XYZ 5.3515, 1.9265, 3.06 · center -0.0143, 0.0233, 0

```text
FederationShuttle_Hull (-0.225, 0.013, 0)
FederationShuttle_Cabin-1 (-0.9475, 0.2582, 0.7635)
FederationShuttle_Drive-1.02_-0.47 (1.6908, -0.47, 1.045)
FederationShuttle_Drive-1.02_0.47 (1.6908, 0.47, 1.045)
FederationShuttle_Cabin1 (-0.9475, 0.2582, -0.7635)
FederationShuttle_Drive1.02_-0.47 (1.6908, -0.47, -1.045)
FederationShuttle_Drive1.02_0.47 (1.6908, 0.47, -1.045)
```

### Cutter · 1.40×

`/models/trade-federation/Cutter.glb` · 223168 bytes · 5 meshes / 25 primitives · 4612 triangles · 7 materials · emissive Ion

SHA-256 `2bd33cf73a0659b14f2032555282bdf8c1c55117b44bf50071a5c17ba33409be`

XYZ 6.908, 1.25, 3.7596 · center -0.136, 0.115, 0

```text
Cutter_Hull (0.86, 0.135, 0)
Cutter_Lance-1 (-0.1825, 0.0563, 1.0625)
Cutter_Drive-0.52_0 (3.1236, 0, 0.52)
Cutter_Lance1 (-0.1825, 0.0563, -1.0625)
Cutter_Drive0.52_0 (3.1236, 0, -0.52)
```

### Embassy Yacht · 1.85×

`/models/trade-federation/EmbassyYacht.glb` · 344300 bytes · 5 meshes / 20 primitives · 9400 triangles · 8 materials · emissive Lamp, Ion

SHA-256 `43c8b9ce7ee2964e024e97b74643959f2322ff715127a676291b641a375adc0c`

XYZ 10, 2.135, 4.3153 · center 0, 0.4275, 0

```text
EmbassyYacht_Hull (-0.79, 0.0434, 0)
EmbassyYacht_Crescent-1 (0.5488, 0.2401, 1.3)
EmbassyYacht_Crescent1 (0.5488, 0.2401, -1.3)
EmbassyYacht_Bridge (0.325, 0.97, 0)
EmbassyYacht_Drive0_0 (3.5178, 0, 0)
```

### Freighter · 2.40×

`/models/trade-federation/Freighter.glb` · 747080 bytes · 17 meshes / 90 primitives · 13828 triangles · 7 materials · emissive Ion

SHA-256 `d34000453324d76ab3ee929eba47b96ed6c7b1428e178f3bb3a9564af3e80d7a`

XYZ 11.0123, 2.92, 3.325 · center -0.0039, 0, 0

```text
Freighter_Hull (-0.335, 0.02, 0.0487)
Freighter_Vault(-1, -1, 0) (-2.03, -0.77, 0.8388)
Freighter_Vault(-1, -1, 1) (0.35, -0.77, 0.8388)
Freighter_Vault(-1, -1, 2) (2.73, -0.77, 0.8388)
Freighter_Drive-0.8_-0.77 (4.6861, -0.77, 0.8)
Freighter_Vault(-1, 1, 0) (-2.03, 0.77, 0.8388)
Freighter_Vault(-1, 1, 1) (0.35, 0.77, 0.8388)
Freighter_Vault(-1, 1, 2) (2.73, 0.77, 0.8388)
Freighter_Drive-0.8_0.77 (1.1211, 0.695, -0.0337)
Freighter_Vault(1, -1, 0) (-2.03, -0.77, -0.8388)
Freighter_Vault(1, -1, 1) (0.35, -0.77, -0.8388)
Freighter_Vault(1, -1, 2) (2.73, -0.77, -0.8388)
Freighter_Drive0.8_-0.77 (4.6861, -0.77, -0.8)
Freighter_Vault(1, 1, 0) (-2.03, 0.77, -0.8388)
Freighter_Vault(1, 1, 1) (0.35, 0.77, -0.8388)
Freighter_Vault(1, 1, 2) (2.73, 0.77, -0.8388)
Freighter_Drive0.8_0.77 (4.6861, 0.77, -0.8)
```

### Trade Escort · 2.10×

`/models/trade-federation/TradeEscort.glb` · 276476 bytes · 5 meshes / 26 primitives · 5108 triangles · 7 materials · emissive Ion

SHA-256 `5c70e5758c2d0368456081490f4378354f925b6e7dad963bca35e78c07b22585`

XYZ 8.5925, 2.06, 8.5971 · center -0.0338, 0.13, 0

```text
TradeEscort_Hull (-0.31, 0.26, 0)
TradeEscort_Shield-1 (-0.195, 0.286, 2.43)
TradeEscort_Drive-1.51_0 (3.0738, 0, 1.51)
TradeEscort_Shield1 (-0.195, 0.286, -2.43)
TradeEscort_Drive1.51_0 (3.0738, 0, -1.51)
```

### Flagship · 3.20×

`/models/trade-federation/Flagship.glb` · 757116 bytes · 6 meshes / 27 primitives · 16588 triangles · 9 materials · emissive Lamp, Ion

SHA-256 `dc298a6d7b0586f0774bbb9705ef0a4498ba90bdce784b0946487d014fd2f5f8`

XYZ 15.5973, 4.5082, 6.14 · center -0.1014, 1.2741, 0

```text
Flagship_Hull (-1.22, 0.049, 0)
Flagship_Citadel (2.29, 2.1957, 0)
Flagship_Pylon-1 (5.17, 0.27, 1.775)
Flagship_Drive-2.52_0.27 (1.3161, 0.25, 1.915)
Flagship_Pylon1 (5.17, 0.27, -1.775)
Flagship_Drive2.52_0.27 (1.3161, 0.25, -1.915)
```

### Command Ship · 4.50×

`/models/trade-federation/CommandShip.glb` · 1349268 bytes · 11 meshes / 56 primitives · 28064 triangles · 9 materials · emissive Lamp, Ion

SHA-256 `d9a243baf07bddcdba6d651e7e47da700878c1c31b2fefea5e3682524eec5cef`

XYZ 17.7828, 4.9677, 12.59 · center -0.1086, 1.4588, 0

```text
CommandShip_Hull (-4.45, 0.065, 0)
CommandShip_Ring (1.32, 0.11, 0)
CommandShip_Citadel (1.32, 2.2401, 0)
CommandShip_Hangars-1 (2.0575, 0.1275, 3.1475)
CommandShip_Drive-0.76_0 (6.7414, 0, 1.535)
CommandShip_Drive-2.26_0 (6.7414, 0, 3.035)
CommandShip_Drive-3.76_0 (8.3514, 0, 3.76)
CommandShip_Hangars1 (2.0575, 0.1275, -3.1475)
CommandShip_Drive0.76_0 (6.7414, 0, -1.535)
CommandShip_Drive2.26_0 (6.7414, 0, -3.035)
CommandShip_Drive3.76_0 (8.3514, 0, -3.76)
```

## Benchmark

Run `YARD_URL=http://127.0.0.1:4188/ npx tsx tests/fleet-benchmark.ts --capture` against the built client on the indicated port. The original neutral runner remains available. These local production captures and measurements precede the last register spacing, pair shortcut and far clip adjustments. Chromium used ANGLE Vulkan SwiftShader on a four-CPU quota at 1280 × 800, High quality and reduced motion. This measures software rendering. Device GPU performance and VRAM use remain unknown. Background development tasks overlapped some individual samples.

After three warm-up frames the runner sampled eight intervals per inspection or comparison, six per stress case and three per cached reset. Nearest-rank p95 and p99 both select the maximum in such short samples. Use them as spot checks. FPS is the reciprocal of median frame time. Inspection and comparison have idle engines. Stress uses full-detail instances with engines off. Counts are submitted triangles, draw calls, renderer-resident geometries including cached sources, and scene mesh materials including hidden inspection helpers. Textures stayed at two. Heap is JavaScript MiB after forced GC. Load measures selection through scene preparation in ms including any download, checksum and decoding, excluding first paint. The initial Shuttle also includes renderer startup contention. Normalized and Top reuse the existing scene.

| Scene | FPS | p50 ms | p95 / p99 ms | Calls | Triangles | Geom | Mats | Load ms | Heap MiB |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| Federation Shuttle | 1.25 | 800 | 1049.9 | 47 | 8556 | 40 | 108 | 12015.1 | 8.2 |
| Cutter | 1.94 | 516.7 | 683.3 | 31 | 5012 | 63 | 92 | 574.0 | 8.8 |
| Embassy Yacht | 1.36 | 733.3 | 866.6 | 23 | 9600 | 82 | 72 | 296.8 | 8.8 |
| Freighter | 0.59 | 1683.3 | 1866.6 | 102 | 14628 | 175 | 218 | 276.9 | 10.2 |
| Trade Escort | 1.13 | 883.3 | 1049.9 | 32 | 5508 | 199 | 102 | 410.0 | 9.4 |
| Flagship | 0.83 | 1200 | 1416.6 | 33 | 16988 | 226 | 104 | 343.5 | 9.7 |
| Command Ship | 0.82 | 1216.6 | 1400.1 | 74 | 29264 | 286 | 170 | 698.7 | 10.4 |
| Federation | 0.71 | 1416.7 | 1866.6 | 342 | 89556 | 309 | 866 | 215.3 | 15.3 |
| All | 0.58 | 1733.2 | 1799.9 | 469 | 125460 | 427 | 1194 | 642.6 | 18.2 |
| Normalized | 0.56 | 1799.8 | 2166.5 | 469 | 125460 | 427 | 1194 | — | 18.2 |
| Top | 0.62 | 1616.6 | 1766.5 | 469 | 125460 | 427 | 1194 | — | 18.1 |
| Reset 0 | 0.61 | 1650 | 1766.7 | 469 | 125460 | 427 | 1194 | 409.8 | 18.1 |
| Reset 1 | 0.63 | 1600 | 1649.8 | 469 | 125460 | 427 | 1194 | 217.0 | 18.1 |
| Reset 2 | 0.36 | 2799.9 | 3149.9 | 469 | 125460 | 427 | 1194 | 194.6 | 18.2 |
| Mixed 25 | 0.32 | 3116.6 | 3616.5 | 388 | 287192 | 390 | 103 | 137.9 | 13 |
| Command 25 | 0.11 | 8883 | 9583 | 56 | 701600 | 390 | 16 | 230.8 | 11.1 |
| Mixed 50 | 0.19 | 5216.4 | 5849.8 | 388 | 600300 | 390 | 103 | 118.4 | 13.2 |
| Mixed 100 | 0.12 | 8566.3 | 10616.3 | 388 | 1200600 | 390 | 103 | 102.1 | 13.2 |
| Mixed 200 | 0.05 | 21365.9 | 24232.3 | 388 | 2401200 | 390 | 103 | 125.1 | 13.5 |

Exactly ten GLB responses served the entire run. Three cached ten-ship rebuilds took 195–410 ms with 427 geometries and 18.1–18.2 MiB retained heap. Switching to stress released inspection helpers and reduced resident geometries to 390. This short run showed no sustained reset growth. Unit tests also verify final-lease disposal and closure during a pending load.

The [neutral baseline](SHIP_ASSET_PIPELINE.md#fleet-benchmark) used 109 static calls and 2,307,772 triangles for 200 mixed instances at 0.06 FPS. Ten types now require 388 calls and 2,401,200 triangles at 0.05 FPS. The viewport and mix differ. Instancing keeps submission counts stable across fleet sizes but cannot remove vertex cost. Twenty-five Command Ships alone draw more triangles than fifty mixed ships. The Flagship has 16,588 triangles across 27 primitives versus the Command Ship's 28,064 across 56. The Freighter has 90 primitives despite its lower triangle count.

Before battlefield use, profile desktop and mobile physical GPUs. Retain shared instancing, cluster static surfaces by compatible material, reuse inspection overlays where practical and test artist-approved distance LODs, particularly for capitals. Keep component boundaries for close-up effects. Preserve full-quality originals and evaluate tactical silhouettes before approving derivatives.

## Validation record

- `npm ci`, `npm run lint`, `npm run typecheck` and `npm run build` passed. npm warned about install script policy for esbuild and msgpackr-extract.
- `npm test` passed 183 cases initially. A repeat hit two 15-second Colyseus timeouts. `npm test -- --maxWorkers=1` passed all 183 with the original timeouts. The specific cause of those timeouts is unconfirmed.
- `npm run test:e2e -- --workers=1 --timeout=90000` passed 44 of 45 cases including all five Shipyard cases. The Trade Row deposit check timed out again under `npx playwright test --last-failed --workers=1 --timeout=90000` and three isolated attempts. The match clock reached 18–20 seconds before the wall-clock cutoff, earlier than the economy fixture's 22–28 second deposit window. Only that assertion's wait increased from 10 to 30 seconds. `npx playwright test tests/e2e/market.spec.ts --workers=1 --timeout=90000` then passed both market cases. All 45 passed across runs. Touch coverage used Chromium emulation.
