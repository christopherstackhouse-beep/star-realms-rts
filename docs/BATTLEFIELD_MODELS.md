# M04.2.2c · Battlefield models

[Scenario links, screenshots and performance](COMPLETE_FLEET.md) · [All 30 designs](FLEET_INVENTORY.md)

## Manual playtest

- [All 30 approved ships with performance overlay](https://star-realms-rts-git-milestone-ccbfcc-christopherstackhouse-beep.vercel.app/?sandbox=approvedFleet&performance=1) starts paused. Select Resume to move the fleet.

- [Normal gameplay with statistics](https://star-realms-rts-git-milestone-ccbfcc-christopherstackhouse-beep.vercel.app/?performance=1) starts with eight Scouts and two Vipers. Select a group, order movement and rotate the camera. Check team rings and selection. Buy an approved card and check deployment when available.
- [Mixed fleet](https://star-realms-rts-git-milestone-ccbfcc-christopherstackhouse-beep.vercel.app/?sandbox=destructionScale) starts paused. Check the Scout, Viper, Trade Escort and Flagship beside two tactical substitutes. Disable a ship and advance the clock.
- [Duel](https://star-realms-rts-git-milestone-ccbfcc-christopherstackhouse-beep.vercel.app/?sandbox=duel) and [retrieval](https://star-realms-rts-git-milestone-ccbfcc-christopherstackhouse-beep.vercel.app/?sandbox=retrieval) exercise combat and recovery. Existing effects, wreckage and minimap representations remain independent of live GLBs.
- Settings → Ship scale adjusts display size from 0.5× to 3×. Reset ship scale restores 1×. The Scout measures 26 world units at 1×. Other ships retain [Shipyard proportions](TRADE_FEDERATION.md). Extreme scales can overlap formations. Picking, collision, targeting and damage still use existing gameplay values.
- At distances over 3300 the original strategic symbols remain available. Enable **Full models at strategic zoom** to keep the full geometry for registered ships. Reduced graphics controls antialiasing, pixel ratio, effects and update cadence. It preserves GLB geometry. Both model preferences are local to the browser.

## Performance overlay

Use F3 or Settings → Performance overlay. The readout floats over the canvas. Only its controls receive pointer input. Reset after loading or changing scenes. Copy Performance Report uses the clipboard on supported secure origins and offers manual selection if access fails. Data stays local.

The overlay samples painted animation callbacks, including canvas effects when a static 3D layer is reused. Current FPS is the reciprocal of the latest interval. Average uses total elapsed time across the last 300 intervals. The 1% low uses the mean duration of the slowest 1% rounded up. Values refresh at most twice per second. Background visibility changes, closing the panel and Reset statistics clear the sample history. Sim is the most recent local adapter step, which can be stale when paused.

Ships counts the active local projection, including only permitted contacts. Visible counts frustum candidates before occlusion. GLB and placeholder counts partition that visible set. Strategic symbols and Canvas 2D count as placeholders. Check the next line for intentional icons, pending loads, failed assets or the tactical renderer. Wrecks include projected friendly losses and visible enemy wreckage. Calls and triangles are WebGL submissions for the last world draw, including terrain and excluding the independent 2D layers. Canvas 2D reports those metrics as unavailable. GPU identification depends on browser exposure. The overlay reads the existing timers and render counters. No rolling window, GPU lookup, report formatting or material traversal runs for a closed overlay. The existing sandbox effects readout still uses scene counters.

## Rendering

The shared manifest maps projected unit IDs to all 30 designs. Preload the opening projection once per unique design. Later designs load as they enter view. Inactive scenarios request no assets. No changes to authoritative state, visibility or gameplay are required. The Shipyard's ModelPool validates and normalizes one source per design per renderer. A failed or unknown design retains the owner-colored tactical fallback. Reopening a match retries loading. WebGL-unavailable browsers keep Canvas 2D.

Bake normalized node transforms into temporary geometry copies and merge only primitives sharing an authored material. Release temporary copies after merging. All ships of the same design share geometry, materials and one instance transform buffer across material batches. Each visible instance uses the existing interpolated position and negative heading yaw. The team ring conveys ownership without recoloring the original. A sphere test rejects off-camera instances before upload. Empty batches are hidden. Model readiness invalidates a static scene even when paused. Unchanged transforms, camera, destination and selection reuse the 3D layer. Canvas effects keep their clock. Teardown releases batches and leases, including late loads. Future approved designs use the same registry.

## Investigation of the Shipyard measurements

**Confirmed** from the [M04.2.2b run](TRADE_FEDERATION.md#benchmark) and source inspection

- Chromium identified ANGLE Vulkan SwiftShader, a software rasterizer on a four-CPU quota. The production preview used 1280 × 800 CSS pixels at Playwright's default DPR 1. The actual canvas excludes sidebars and controls. High quality permits up to DPR 2 on other devices, quadrupling pixels at equal CSS size. The battlefield caps DPR at 1.5 or 1 in reduced mode.
- For 25 to 200 mixed ships static calls stayed at 388 while triangles increased from 287,192 to 2,401,200 and median frame time rose from 3.12 to 21.37 seconds. Fixed draw-call count alone cannot explain that trend. At 25 Command Ships, 56 calls still submitted 701,600 triangles.
- Shipyard individual inspection draws include propulsion and helpers. Freighter has 90 primitives across seven materials, Flagship 27 across nine, Command Ship 56 across nine. Battlefield material consolidation reduces those hull submissions to 7, 9 and 9 respectively for any number of visible instances within the existing batch capacity.
- Shipyard uses PBR lighting, environment reflections, antialiasing and tone mapping. Neither renderer enables shadow maps. Inspection updates editable surface parameters, component transforms, spark visibility and diagnostic flags even with helpers hidden. Invisible helpers skip drawing. Comparisons query and project labels each frame. Stress uses separate instanced batches without the per-part editing loop. Its slow results persist without inspection helpers.
- Only the selected local match runs. Inactive scenarios are configuration data. Shipyard boot bypasses the battlefield entirely. Production excluded React development checks. Cache counters showed ten GLB responses total and stable geometry counts on repeated resets.

**Interpretation** · Software vertex processing and rasterization are likely major costs. Material changes, per-frame traversal, temporary vectors, DOM updates and resolution may contribute. The timings do not isolate their costs. No physical GPU or VRAM measurement was available. Compare the same scene, camera, scale and resolution on hardware with the overlay reset after loading. These results do not justify removing model detail.

## Production build checks

[Opening fleet](playtest/battlefield-opening.jpg) · [Mixed sandbox](playtest/battlefield-mixed.jpg)

The 1366 × 820 local Chromium run used SwiftShader. The opening view showed ten GLB instances, zero substitutes, 107,736 triangles and 33 world calls. The paused mixed view showed four GLBs and two tactical substitutes, 44,188 triangles and 47 calls. These are whole-scene counters. The opening overlay sampled 1.22 FPS at one point, with a 0.40 ms simulation step. This is a software-rendered snapshot, not a hardware benchmark.

Use `PLAYWRIGHT_SOFTWARE_GL=1 npm run test:e2e -- --workers=1` on slow software renderers. This opts into longer wall-clock waits for browser assertions and scenarios. Simulation settings, expected outcomes and asset quality stay the same. The model tests cover triangle and material parity for all ten assets, load sharing, cleanup, frame sampling, F3, clipboard, scale, disabled ships and a missing GLB.
