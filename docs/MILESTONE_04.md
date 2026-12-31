# Milestone 04 · Ship recovery and fleet capacity

## Increments

- **04.2.2c (current)** makes [all 30 models playable](COMPLETE_FLEET.md). The [inventory](FLEET_INVENTORY.md) covers neutral and four faction groups. Stealth Needle remains in the source data for reference only.

- **04.0 (accepted)** implements shared tick-based repairs, instant repair, capacity, automatic launch and ready reserve. The recovery lab is temporary and local.
- **04.1 through 04.1.2 (accepted)** adds persistent assignments, fleet reintegration, rally points and the permanent Recovery panel. See [fleet playtesting](#fleet-playtesting).
- **04.2.0** adds persistent damaged hulls, inspection and sensor filtering.
- **04.2.1 (accepted)** adds destruction, debris and retrieval effects. Audio and announcements remain future work.
- **04.2.2a** establishes the [3D pipeline and Shipyard](SHIP_ASSET_PIPELINE.md) for three approved models. Gameplay integration is deferred.
- **04.2.2b** adds seven approved Trade Federation originals to the Shipyard. [Fleet validation, controls and captures](TRADE_FEDERATION.md) cover comparisons, tactical inspection and instanced stress tests. The battlefield, catalog and simulation remain unchanged.
- **04.2.2b.1** brings the ten approved designs to live WebGL ships, with [scale and local performance monitoring](BATTLEFIELD_MODELS.md).

Relay construction and other infrastructure gameplay remain outside this increment.

## Contracts

A successful purchase commits Trade, the offer and a single contract ID together. That same ID appears through every deployment and loss. Each contract occupies one state.

| State | Contracted | Active | Exit |
| --- | --- | --- | --- |
| Pending deployment | Yes | No | Catalog deployment timer completes |
| Active | Yes | Yes | Zero hull |
| Repairing | Yes | No | Repair deadline or instant effect |
| Ready reserve | Yes | No | Active capacity and safe berth available |

Only active ships move, provide sensors, trade or fight. A disabled record retains owner, design, location, disablement tick and assignments. Fleet and group membership use stable IDs. Legacy disabledShips lists disabled contracts even in reserve. The recovery entry is authoritative for waiting state. Initial deployments in reserve leave the pending timer display.

Repairs are automatic, free and concurrent. There are no slots, acceleration purchases, cancellation, manual priority controls, or escalating costs. A deadline is the disablement tick plus the configured duration times 20. A fresh deployment at home restores full hull, no cargo, no stale commands or target locks and no second purchase delay. By default combat ships defend the launch point. Trade ships in automatic play or previously on a trade run restart with normal route safety checks. Acquisition effects never run again. The old next-shot deadline survives instant return. No production ability cooldown system is introduced. Future persistent cooldowns should be keyed by contract and ability, using absolute deadlines.

Homeworld capacity starts at 30. Eight Scouts and two Vipers consume 10. The source ledger can add or remove independent bonuses by ID. The simulated relay supplies the configured +10 and cannot stack with itself. The real offer remains disabled at 8 Trade. Loss never removes ships or contracts. Purchases require room under the contracted limit at validation and execution. Launches use only active headroom, even if total contracts exceed the new maximum. Available headroom displays zero during a deficit.

## Tick ordering and privacy

1. Apply local fixture inputs for the next step. Apply source changes in input order. Execute validated purchases in stable player order A then B, rechecking the shared market and capacity.
2. Move, advance the tick, resolve simultaneous weapon losses in stable ID order and resolve Last Stand waves. Start repairs for losses at that tick. Victory freezes further progression.
3. Complete due timers. Process eligible effects in source ID order with stable input ties, one-shot before retained for a common source. A separate owner-seeded random stream uses rejection sampling to select uniformly among repairing ships without replacement. Empty one-shots expire. A recurring source can store one charge. Recheck eligibility on each tick before consuming it. The lab uses the homeworld as the enduring test source. A ship source must still be owned and operational. For now charges expire on source disablement. Future ability-specific conditions remain open.
4. Merge newly completed jobs with reserve by completion tick and then lexicographic contract ID. Skip oversized jobs, update remaining capacity after every launch and retry blocked contracts next tick. A physically blocked berth also retries. Ships launch after combat, before trade review, and can first fire on the next tick.
5. Refresh sensors after launches and evaluate trade. Owner projections include only that player's ledger, event history (last 200), effects held, fleets and capacity. Sandbox actions are local replay inputs and have no network command type.

## Data migration

[RECOVERY.json](../data/balance/RECOVERY.json) supplies validated seconds by standard catalog Trade cost, six capacity entries indexed by [physical size](../data/combat/PROTOTYPE_COMBAT.json), and optional per-ID seconds and capacity overrides. Standard cost is independent of future discounts. Scout and Viper use overrides. Structures consume zero. Catalog loading resolves the existing repair_seconds and capacity_used fields once, preserving the raw database as historical input. The table compares legacy and resolved values. Starting capacity, relay cost and bonus remain in BALANCE_CONFIG.json.

| Ship | Cost | Size | Old seconds | Seconds | Ticks | Old capacity | Capacity |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| Scout | 0 | 0 | 10 | 15 | 300 | 1 | 1 |
| Viper | 0 | 1 | 10 | 20 | 400 | 1 | 1 |
| Explorer | 2 | 0 | 15 | 30 | 600 | 1 | 1 |
| Federation Shuttle | 1 | 0 | 15 | 25 | 500 | 1 | 1 |
| Cutter | 2 | 0 | 20 | 30 | 600 | 1 | 1 |
| Embassy Yacht | 3 | 0 | 15 | 40 | 800 | 1 | 1 |
| Freighter | 4 | 0 | 15 | 50 | 1000 | 1 | 1 |
| Trade Escort | 5 | 3 | 45 | 60 | 1200 | 3 | 2 |
| Flagship | 6 | 4 | 60 | 75 | 1500 | 4 | 2 |
| Command Ship | 8 | 5 | 90 | 105 | 2100 | 6 | 3 |
| Blob Fighter | 1 | 1 | 20 | 25 | 500 | 1 | 1 |
| Trade Pod | 2 | 0 | 15 | 30 | 600 | 1 | 1 |
| Battle Pod | 2 | 1 | 20 | 30 | 600 | 1 | 1 |
| Ram | 3 | 2 | 30 | 40 | 800 | 2 | 1 |
| Blob Destroyer | 4 | 3 | 45 | 50 | 1000 | 3 | 2 |
| Battle Blob | 6 | 4 | 60 | 75 | 1500 | 4 | 2 |
| Blob Carrier | 6 | 4 | 60 | 75 | 1500 | 4 | 2 |
| Mothership | 7 | 5 | 90 | 90 | 1800 | 6 | 3 |
| Trade Bot | 1 | 0 | 15 | 25 | 500 | 1 | 1 |
| Missile Bot | 2 | 1 | 20 | 30 | 600 | 1 | 1 |
| Supply Bot | 3 | 0 | 15 | 40 | 800 | 1 | 1 |
| Patrol Mech | 4 | 2 | 30 | 50 | 1000 | 2 | 1 |
| Stealth Needle (historical only) | 4 | 2 | 30 | 50 | 1000 | 2 | 1 |
| Battle Mech | 5 | 3 | 45 | 60 | 1200 | 3 | 2 |
| Missile Mech | 6 | 4 | 60 | 75 | 1500 | 4 | 2 |
| Imperial Fighter | 1 | 1 | 20 | 25 | 500 | 1 | 1 |
| Corvette | 2 | 2 | 30 | 30 | 600 | 2 | 1 |
| Imperial Frigate | 3 | 2 | 30 | 40 | 800 | 2 | 1 |
| Survey Ship | 3 | 0 | 15 | 40 | 800 | 1 | 1 |
| Battlecruiser | 6 | 4 | 60 | 75 | 1500 | 4 | 2 |
| Dreadnaught | 7 | 5 | 90 | 90 | 1800 | 6 | 3 |

## Playtesting

These five local trials start paused with 20 test Trade before any fixture purchase. Each lab action while paused advances exactly one tick. Use Resume, Pause, Advance 1 second, Reset scenario and the speed selector. Open Recovery events for the private history. All speeds step the same 20 Hz simulation.

| Query and screenshot | Check |
| --- | --- |
| [Basic Recovery](playtest/recovery.jpg) `?sandbox=recovery` | Select and disable a Scout and Viper. Check the IDs, 15s and 20s deadlines, empty cargo, full hull and return near home. |
| [Mass Casualty](playtest/massRecovery.jpg) `?sandbox=massRecovery` | Disable all 25. Run at 5× and inspect waves at 15, 20, 30 and 75 seconds. Explorer and Corvette finish together. |
| [Instant Repair](playtest/instantRepair.jpg) `?sandbox=instantRepair` | Four ships start in repair. Use Instant once until empty, try it again, then press Recurring twice. Disable multiple ships. Only one stored activation should fire. Reset to reproduce selections. |
| [Capacity Crisis](playtest/capacityCrisis.jpg) `?sandbox=capacityCrisis` | Lose the relay at 34/40. Check all ships stay, Explorer purchase is blocked, and one disabled fighter waits after 20s. Add the relay. |
| [Reserve Management](playtest/readyReserve.jpg) `?sandbox=readyReserve` | A test purchase and relay loss are preloaded. A capital repair started before scenario time zero and has 4s left. At 28/30 it must wait. The Explorer launches at 6s. One of two Vipers launches at 20s. Disable an active guard to release the other. Restore the relay to launch the capital. |

Also verify ordinary combat, repeated Last Stand, unchanged Trade income, fog and victory freeze. Evaluate whether the longest repair windows and capacity compression suit 15–25 minute matches.

## Performance validation

Run `npx tsx tests/combat-benchmark.ts` and `npx tsx tests/recovery-benchmark.ts` on Node 24.22.3. All times below include a simulation tick and both player projections. The combat row uses the median of three per-run medians and P95 values, and the worst individual sample. Recovery uses nearest-rank percentiles. Fixtures with 200 Vipers deliberately override the home limit or begin over capacity.

| Workload | Samples | Median ms | P95 ms | Worst ms |
| --- | ---: | ---: | ---: | ---: |
| 100 vs 100 fighters | 3 × 380 | 0.860 | 3.019 | 13.632 |
| 200 active friendly ships | 380 | 0.244 | 1.704 | 3.691 |
| 200 concurrent repairs | 399 | 0.076 | 0.477 | 5.458 |
| 170 waiting, 30 active | 380 | 0.062 | 0.195 | 1.040 |
| 200 simultaneous completions and launches | 20 | 1.721 | 4.925 | 8.047 |
| Alternating relay loss and restoration | 380 | 0.067 | 0.219 | 1.319 |

The first all-friendly run peaked at 80.331 ms, above the 50 ms budget. The simulation now avoids empty opponent scans, excludes friendlies earlier in hostile spatial queries and skips acquisition without visible contacts. The final runs stayed below budget. The prior M03.4 combat report measured 1.033 / 3.941 / 25.711 ms. Timing is host-sensitive. The new benchmark excludes browser rendering, serialization, transport and long matches. Bursts use a small sample and launch berth searches still scale with nearby occupancy. Relay cycling deliberately preserves over-cap fleets after loss.

## M04.0.1 · Mass Casualty playback

**Disable all** preserves playback. If you start paused, the action resolves at tick 1 (0.05 s) and the clock waits there. Speed selection alone does not resume playback. Press **Resume** on the pinned status bar to start the timers. If you disable ships during playback, the clock continues at your selected speed. The Recovery lab shows the current tick and elapsed simulation time.

In the original interface, scrolling through 25 repairs could hide both Resume and the time readout. The apparent freeze reproduced while paused. With playback running the shared simulation continued through all four waves. No change to repair deadlines, capacity, spawn logic or victory rules was needed.

| Time after loss | Tick for a tick-1 loss | Returning ships | Active ships | Active / contracted capacity |
| --- | ---: | --- | ---: | ---: |
| 0 s | 1 | None | 0 | 0 / 30 |
| 15 s | 301 | 5 Scouts | 5 | 5 / 30 |
| 20 s | 401 | 5 Vipers | 10 | 10 / 30 |
| 30 s | 601 | 5 Explorers and 5 Corvettes | 20 | 20 / 30 |
| 75 s | 1501 | 5 Battle Blobs | 25 | 30 / 30 |

Authority stays at 50. Zero active ships alone never ends a match. At 30 contracted capacity in this scenario, you can still inspect the market but need additional capacity before buying another ship.

## Fleet playtesting

Each trial starts paused. Use **Resume** or **Advance 1 second**. For a quick isolated return, disable the lead Viper and use **Instant once**. Expand **Reinforcement diagnostics** in the lab to see the roster, mode, flags, destination and waiting reason. The permanent panel remains available separately.

| Query | Manual check |
| --- | --- |
| `?sandbox=fleetReintegration` | Disable the lead ship. Select Kestrel and move it during repair. Resume at 5×. Watch the Viper launch at home, travel and join the moving formation. |
| `?sandbox=reinforcementOrders` | Switch from Rejoin Fleet to Rally at Homeworld during repair. Switch back after launch, then change again during flight. Check established ships stay in place. Issue a direct order to the Viper. |
| `?sandbox=fleetLoss` | Disable all. Check the fleet still exists and assembles at its flag. Clear it and check the home fallback. Reset, wipe the fleet and issue Tap move before the first recovery. |
| `?sandbox=reinforcementRoute` | Deploy threats before disabling the lead ship for a detour. Withdraw threats. Reset and close the corridor instead. Watch the fallback and open the corridor to allow retry. Keep friendly pickets active. |
| `?sandbox=rallyPoints` | Set both flags. Cancel and reset. Try a homeworld center to check rejection. Buy a fighter and an Explorer, resume and check rally versus trading. |
| `?sandbox=recoveryUI` | Open Recovery and advance six seconds. Check five repairs, two capacity waits and a badge of seven. Select the capital and the new purchase. Restore the relay. Repeat in touch landscape and cinematic mode. |

### Local production screenshots

[Repair roster](playtest/recoveryRoster.jpg) · [Ready reserve](playtest/recoveryReserve.jpg) · [Placement](playtest/placingRally.jpg) · [Home flag](playtest/homeFlag.jpg) · [Fleet flag](playtest/fleetFlag.jpg) · [Return in progress](playtest/kestrelTravel.jpg) · [Rejoined](playtest/kestrelJoined.jpg)

### Provisional navigation rules

The home flag defaults to 355 units inward from home. Placement requires 30 units of boundary and obstacle clearance. Home assembly samples up to 256 spiral offsets, aiming for more than 48 units of separation. Fleet slots use roster order, formation and established heading. The established center excludes all automatic returns, including arrivals waiting at flags. Joining does not reform or slow other ships.

Review at most every 20 ticks during flight, or on route completion and relevant physical flag edits. Keep a clear approach for destination shifts under 36 units. Integrate within 22 units. Use normal obstacle routing, then two deterministic bypasses around the first known obstruction. Reject detours longer than 1.6 times direct distance plus 100. Contact danger uses trade sensor memory and weapon buffers. Contacts within their danger radius plus 65 units of an established fleet count as its engagement. A ship already within a danger zone can leave on an outward leg. Try the fleet flag and then the home flag. If neither is safe, wait and retry. A bounded search can miss a feasible longer path. Sensor gaps and enemy movement can still lead to combat.

A fleet-wide move addresses all active members, including automatic returns. Issue it during repair to test tracking a moving fleet. The pending destination is cleared when the established fleet is lost. A new destination issued after a wipe remains eligible under Rejoin Fleet. See [assignment precedence](GAME_DESIGN.md#returning-ships). Construction, wreckage, salvage and audio remain deferred.

### M04.1 performance

Node 24.22.3, both projections, 20 Hz. Run `npx tsx tests/combat-benchmark.ts`, `npx tsx tests/recovery-benchmark.ts` and `npx tsx tests/reinforcement-benchmark.ts`. Combat and flight use the median of three per-run median and P95 results and the maximum sampled wall time across those runs. Recovery uses the same fixtures and sample counts as M04.0 above. Flight measures 400 ticks starting on the 100-ship launch tick with 10 moving fleets of 20 and independent flags. Threat cases add a friendly picket and an enemy Viper. The third case switches each fleet every 40 ticks. Searches count candidate destination plans including retries, across all ships. Each plan may examine two bypasses.

| Workload | Median ms | P95 ms | Worst ms | Searches per tick |
| --- | ---: | ---: | ---: | ---: |
| 100 vs 100 | 0.956 | 3.414 | 14.522 | — |
| 200 active | 0.186 | 0.956 | 5.815 | — |
| 200 repairs | 0.085 | 0.673 | 1.768 | — |
| 200 simultaneous launches | 1.738 | 3.500 | 6.820 | — |
| 170 in reserve | 0.100 | 0.312 | 1.039 | — |
| Relay cycling | 0.072 | 0.172 | 0.575 | — |
| 100 returning | 0.721 | 2.185 | 17.281 | 2.108 |
| Returns with contact | 0.948 | 2.560 | 25.357 | 2.093 |
| Contact and mode cycling | 1.020 | 2.768 | 21.602 | 4.060 |

The 200-launch median changed from 1.721 to 1.738 ms. Combat P95 changed from 3.019 to 3.414 ms. The three final isolated flight runs met 50 ms. Earlier trials had two wall-time outliers near 77.32 ms, one in mode cycling during browser testing and one in the threat workload after the suite ended. A CPU profile showed movement, targeting and visibility as the largest sampled functions. The precise spike cause remains unresolved. These short samples cannot guarantee a hard deadline.

In local production Chromium WebGL at 1280 × 720, disable all 25 Mass Casualty ships, resume at 1× and sample requestAnimationFrame for five seconds after 700 ms warmup. The final closed and open samples averaged 58.6 and 54.8 frames/s respectively, with P95 frame intervals of 16.7 and 33.3 ms. An earlier open sample under concurrent load averaged 42.3 frames/s. These are browser frame opportunities on the cloud host, not a measurement of device GPU throughput.

## M04.1.1 · Contextual orders and forward staging

Manual tests A–G passed for M04.1. This refinement changes discovery and adds a third destination. Repair deadlines, capacity, speed, weapons, economics, the victory rule and reserve ordering remain unchanged.

### Retest

1. Open `?sandbox=reinforcementOrders`. Click or tap one Kestrel ship and open Fleet commands. Look for the fleet name, selection scope and current order at the top. Change modes while the lead ship repairs. Check that a move still commands only the selected ship. Recall a numbered group and try the same setting. Mixed and unassigned selections should have no contextual selector.
2. Open `?sandbox=rallyPoints`. Clear the fleet flag. Choose Rally at Fleet Point and cancel. Verify the previous mode. Repeat and tap clear ground. Disable a member, use Instant once, resume and let the ship arrive. Clear the flag and replace it. The automatic return should stage at home during the gap and travel to the replacement. Try invalid terrain, Escape, touch cancellation and cinematic mode.
3. Open `?sandbox=forwardRally`. Kestrel starts in Rally at Fleet Point. Use **Disable up to two**, then **Instant once** twice. Resume at 5×. The gold flag is forward and the mint flag is home. The two ships should hold near gold while their teammates stay deployed. Move the flag. Give one staged ship an individual move and choose Rejoin Fleet for future launches. Check the manual move persists and the other ship stays staged.
4. Reset the forward trial, close the corridor and repeat the two repairs. Check the reason in Reinforcement diagnostics. Open the corridor to allow retry. Compare Deploy threats with Close corridor in separate runs. Keep the pickets active for sensor coverage.

### Provisional behavior

The first choice of fleet staging requires a valid point. Placement and mode activation are a single validated fleet-rally command with an optional stage flag. Escape, cancellation and rejected placement leave the old mode unchanged. Clearing an existing flag keeps the preference and uses the home rally until a replacement arrives. A blocked route retains the flag and retries each simulated second. Forward staging never uses a surviving fleet as its destination. Existing movement missions allow local fire without pursuing incidental contacts. Staged ships remain active, targetable and in the roster. Direct orders release them from automation while leaving the fleet preference unchanged.

[Contextual controls](playtest/forwardControls.jpg) · [Staged ships](playtest/forwardAssembly.jpg) · [Temporary fallback](playtest/forwardFallback.jpg) · [Required placement](playtest/forwardPlacement.jpg)

The contextual panel resolves the active roster or common membership of the selected friendly ships on the latest projection. The membership edit target stays separate. No reinforcement command carries a temporary selection. The strict protocol accepts only `rejoin`, `fleet` and `home`. Owner checks and navigation validation apply to the combined placement command. Eligible returns retain the same active contract IDs throughout staging. At map edges the preferred formation slot may fall outside navigable space or overlap another ship. In that case the controller uses the existing bounded assembly search and keeps the chosen position until another review is needed.

### M04.1.1 measurements

Run `npx tsx tests/reinforcement-benchmark.ts` on Node 24.22.3. Each workload includes both projections, ten fleets, 100 simultaneous returns and 400 measured ticks. The mixed case assigns all three modes across fleets. The relocation case stages all returning members and moves each flag every 60 ticks near a known threat. The table uses the median of three per-run medians and P95 values, the maximum wall time and the mean number of candidate plans per tick.

| Workload | Median ms | P95 ms | Worst ms | Plans/tick |
| --- | ---: | ---: | ---: | ---: |
| Rejoin | 1.475 | 5.471 | 51.259 | 2.107 |
| Rejoin with threat | 1.666 | 4.008 | 25.388 | 2.092 |
| Mode changes | 1.920 | 4.828 | 62.457 | 4.060 |
| Three modes with threat | 1.479 | 3.752 | 40.078 | 1.010 |
| Forward relocation with threat | 1.751 | 3.864 | 9.905 | 2.777 |

The 50 ms spikes recurred. The run maxima in table order were 51.259 / 14.448 / 62.457 / 40.078 / 9.905 ms, then 32.083 / 20.269 / 15.317 / 8.617 / 8.132 ms, then 34.283 / 25.388 / 11.556 / 18.533 / 8.499 ms. The first two over-budget workloads were the original rejoin and alternating home/rejoin trials. Neither spike was on the launch tick. The worst simultaneous launch took 34.283 ms. A preliminary run before the boundary spacing adjustment peaked at 30.846 ms. No specific cause can be inferred from these wall times. The new mixed and relocation trials stayed inside budget across these samples.

## Future deployment orders

M04.1.2 supersedes immediate redirection. The simulation applies valid queued commands before recovery and launch in the same fixed tick. The last applied standing order at successful spawn wins, including after instant repair, capacity release or a berth retry. A setting edit alone requests no navigation review. Each journey retains its assignment while tracking live formation positions, threat visibility and physical flags. Explicit orders can take control. Loss ends the journey without deleting fleet membership.

1. In `?sandbox=forwardRally`, open Fleet commands and Reinforcement diagnostics. Disable up to two Kestrel members and press Instant once twice. Resume at 5× until both stage at gold. Choose Rally at Homeworld and wait. Both stay forward. Disable member 3 and repair instantly. Only 3 stages at mint. Repeat with member 1. Members 1 and 3 now stage at mint, 2 stays at gold and 4 remains established.
2. In `?sandbox=reinforcementOrders`, limit home to 4, disable the lead ship, change orders and use Instant once. Change orders again while waiting for capacity. Restore capacity. Check the order at launch. Change it during travel and after arrival. Only the next deployment should adopt it.
3. In `?sandbox=rallyPoints`, place the fleet point and choose forward staging. Launch two ships. Switch future orders to home and move gold during travel and after arrival. Both follow gold. Clear gold to test fallback, then replace it to test retry. Give one ship a direct move and verify further flag edits leave it alone.

[Orders control](playtest/standingOrders.jpg) · [Mixed assignments](playtest/mixedAssignments.jpg)

### M04.1.2 reinforcement benchmark

Three isolated runs of `npx tsx tests/reinforcement-benchmark.ts` on Node 24.22.3 measured 400 ticks per case, including both projections and 100 simultaneous returns in ten fleets. Times in ms use the median of run medians, median of run P95s and largest single tick. Searches count candidate plans per 400 ticks. Order cycling starts after the launch tick so the threat comparison uses identical deployed assignments.

| Workload | Median | P95 | Worst | Searches |
|---|---:|---:|---:|---:|
| Clear | 0.902 | 2.846 | 34.213 | 843 |
| Threat | 1.135 | 2.527 | 10.501 | 837 |
| Threat with order changes | 1.159 | 2.473 | 16.898 | 837 |
| Mixed orders | 1.072 | 2.801 | 23.849 | 404 |
| Flag relocation | 1.271 | 3.022 | 62.421 | 1111 |

Ticks over 50 ms by zero-based sample index

- Flag relocation, run 3, sample 144 at 62.421 ms

Order changes added zero searches in the paired threat runs. Physical flag edits still request route reviews. The intermittent spike remains unexplained. These samples do not guarantee a hard deadline.

## Persistent wreckage

M04.2.0 keeps repair timers, acquisition rules, capacity and reinforcements unchanged. The damaged hull appears when a ship becomes disabled. Repair completion leaves the hull intact until a real launch succeeds, including after instant repair. A second loss starts a new occurrence at its own position. Purchases have no loss to display. Same-tick successful recovery creates no persistent frame.

The owner sees all friendly losses without gaining sensor coverage. Opponents receive only currently covered public hulls. Inspect with hover, click or tap. Open Recovery to see local progress indicators. Selecting a loss highlights its hull and focuses the camera while preserving zoom. Dismiss with Escape or ×. A relaunch closes inspection without camera travel.

### Manual checklist

1. `?sandbox=wreckage` — compare the Scout, Viper, Explorer, Corvette, Trade Escort cruiser and Dreadnaught. Disable a selected ship. Inspect the hull, check its roster entry and advance one second. Resume, pause and compare zoom levels. Use Instant once and repeat the loss at a different location.
2. `?sandbox=massWreckage` — disable all 40 and open Recovery. Compare normal and strategic zoom, toggle strategic symbols with Recovery closed and hide the HUD in cinematic zoom. Resume at 5× and watch individual hulls disappear. This exercise supplies additional local capacity.
3. `?sandbox=wreckageCapacity` — two ships start in repair. Lose relay before resuming, use Instant once twice and advance six seconds. Expect two physical hulls and three reserve rows including a new Explorer. Inspect a completed hull, then restore the relay. Both hulls should clear.
4. `?sandbox=wreckageVisibility` — inspect the right-hand enemy Viper without revealing the battlefield. Withdraw the Scout, restore it, then withdraw again for 21 simulated seconds. The enemy card should close immediately and the hull should be gone when coverage returns. The sandbox buttons reposition a real sensor ship.
5. `?sandbox=wreckageNavigation` — compare Kestrel formation movement and attack-move across the twelve losses. Watch fire and the retreating trade Scout pass through. Try issuing a direct attack on a hull. Repeat with touch, reduced motion and tactical fallback.

[Command](playtest/wreck-command.jpg) · [Strategic](playtest/wreck-strategic.jpg) · [Cinematic](playtest/wreck-cinematic.jpg) · [Inspection](playtest/wreck-inspection.jpg) · [Mass recovery](playtest/wreck-mass.jpg)

The client projects the original two placeholder silhouettes, scaled by operational radius. Physical size selects provisional drift profiles of 13 units over 3 seconds, 19 over 4 and 26 over 5. Rotation slows with size. Owner motion uses simulation time and a deterministic location variant. Enemy silhouettes rotate at the sensed position without a private loss timestamp. Static settings disable both motions. See [architecture](ARCHITECTURE.md) for future effect and contract-removal hooks.

### Measurements for M04.2.0

The Linux cloud host reported Intel Xeon Platinum 8573C with a four-CPU quota. Node 24.22.3 ran `npx tsx tests/wreckage-benchmark.ts` without the browser workload. Each sample includes a match step and both player projections. Transmission and JSON encoding are excluded. Combat starts with 200 active Vipers and proceeds with normal damage. Repair and reserve each hold 200 losses. Each burst processes 200 ships. The coverage fixture alternates an actual Scout between two points near and far from 200 disabled opponents.

Times are milliseconds. A and B show end-snapshot JSON bytes and the added bytes compared with omitting the new fields from the same view. The disable row uses a representative initial loss snapshot. Percentiles use nearest rank, so P99 on 20 bursts is the maximum.

| Pass / case | Ticks | Median | P95 | P99 | Worst | >50 | A bytes (delta) | B bytes (delta) |
|---|---:|---:|---:|---:|---:|---:|---:|---:|
| 1 / combat | 400 | 3.652 | 12.720 | 27.959 | 69.261 | 3 | 71870 (+5102) | 72787 (+4886) |
| 1 / repair | 399 | 0.170 | 0.885 | 3.306 | 8.926 | 0 | 58754 (+3219) | 765 (+19) |
| 1 / disable | 20 | 0.953 | 3.952 | 4.280 | 4.280 | 0 | 66719 (+3219) | 763 (+19) |
| 1 / launch | 20 | 3.605 | 6.797 | 7.253 | 7.253 | 0 | 70750 (+19) | 766 (+19) |
| 1 / reserve | 400 | 0.178 | 1.201 | 5.750 | 13.410 | 0 | 63838 (+3219) | 763 (+19) |
| 1 / coverage | 398 | 0.360 | 1.261 | 2.987 | 59.802 | 1 | 10726 (+9394) | 61968 (+6419) |
| 2 / combat | 400 | 3.302 | 8.581 | 13.630 | 49.313 | 0 | 71870 (+5102) | 72787 (+4886) |
| 2 / repair | 399 | 0.160 | 0.801 | 1.930 | 3.620 | 0 | 58754 (+3219) | 765 (+19) |
| 2 / disable | 20 | 2.223 | 5.297 | 7.104 | 7.104 | 0 | 66719 (+3219) | 763 (+19) |
| 2 / launch | 20 | 4.942 | 18.343 | 30.631 | 30.631 | 0 | 70750 (+19) | 766 (+19) |
| 2 / reserve | 400 | 0.158 | 0.684 | 1.585 | 3.765 | 0 | 63838 (+3219) | 763 (+19) |
| 2 / coverage | 398 | 0.407 | 1.972 | 2.891 | 3.941 | 0 | 10726 (+9394) | 61968 (+6419) |
| 3 / combat | 400 | 2.912 | 10.795 | 54.397 | 115.274 | 6 | 71870 (+5102) | 72787 (+4886) |
| 3 / repair | 399 | 0.155 | 0.788 | 2.330 | 47.749 | 0 | 58754 (+3219) | 765 (+19) |
| 3 / disable | 20 | 1.099 | 3.989 | 4.787 | 4.787 | 0 | 66719 (+3219) | 763 (+19) |
| 3 / launch | 20 | 3.225 | 11.080 | 14.819 | 14.819 | 0 | 70750 (+19) | 766 (+19) |
| 3 / reserve | 400 | 0.161 | 0.451 | 1.010 | 2.261 | 0 | 63838 (+3219) | 763 (+19) |
| 3 / coverage | 398 | 0.335 | 1.032 | 1.987 | 2.886 | 0 | 10726 (+9394) | 61968 (+6419) |

All over-budget samples (zero-based)

- Pass 1 combat, sample 0 at 60.361 ms
- Pass 1 combat, sample 189 at 69.261 ms
- Pass 1 combat, sample 346 at 66.112 ms
- Pass 1 coverage, sample 171 at 59.802 ms
- Pass 3 combat, sample 0 at 90.730 ms
- Pass 3 combat, sample 1 at 51.963 ms
- Pass 3 combat, sample 2 at 57.841 ms
- Pass 3 combat, sample 44 at 54.397 ms
- Pass 3 combat, sample 101 at 73.686 ms
- Pass 3 combat, sample 237 at 115.274 ms

Pass 1 measured total time. Passes 2 and 3 also sampled the clock after simulation to separate projection cost and skipped unused projections between repeat bursts. Outlier causes are unresolved. Do not treat these short runs as a hard timing guarantee.

- Instrumented match tick 1 spent 86.305 ms stepping and 4.425 ms projecting.
- Instrumented match tick 2 spent 51.219 ms stepping and 0.744 ms projecting.
- Instrumented match tick 3 spent 48.288 ms stepping and 9.553 ms projecting.
- Instrumented match tick 45 spent 53.79 ms stepping and 0.607 ms projecting.
- Instrumented match tick 102 spent 73.228 ms stepping and 0.458 ms projecting.
- Instrumented match tick 238 spent 1.983 ms stepping and 113.291 ms projecting.

### Browser rendering

Start the client Vite dev server on port 5173, then run `npx tsx tests/wreckage-browser.ts`. The dev-only mass fixture mixes eight active ships with the stated loss count. The simulation stays paused to isolate drawing. After 1.3 seconds of settling, measure four seconds of actual effects-layer frame intervals, including reduced frame pacing. Median FPS is 1000 divided by the median interval. Frame times are ms. Resources are WebGL calls, resident geometries and scene materials. Canvas sprites do not add WebGL calls. The visibility column counts rendered glyphs or hulls after camera clipping and strategic grouping.

Headless Chromium 156 used ANGLE Vulkan SwiftShader software rendering. Desktop used 1280 × 800 at high detail. Touch used a 932 × 430 coarse-pointer viewport at reduced graphics. This is neither a physical phone nor a reference GPU. Roster, strategic, cinematic and reset rows use 200 losses. The reset row follows five consecutive scenario resets.

| Device / view | Visible | Intervals | Median FPS | Median | P95 | P99 | Worst | Calls / geo / mat | Tiles |
|---|---:|---:|---:|---:|---:|---:|---:|---|---:|
| Desktop command 25 | 25 | 134 | 38.46 | 26 | 44.8 | 124.2 | 189.4 | 18 / 16 / 43 | 6 |
| Desktop command 100 | 100 | 107 | 31.45 | 31.8 | 66.6 | 126.6 | 143.7 | 18 / 16 / 43 | 6 |
| Desktop command 200 | 200 | 103 | 28.99 | 34.5 | 66.3 | 110.4 | 141.1 | 18 / 16 / 43 | 6 |
| Desktop roster | 200 | 112 | 29.07 | 34.4 | 49.9 | 52.5 | 54.3 | 18 / 16 / 43 | 6 |
| Desktop strategic | 101 | 102 | 25.51 | 39.2 | 49.2 | 56.1 | 59.4 | 49 / 29 / 43 | 6 |
| Desktop cinematic | 155 | 91 | 23.81 | 42 | 59.2 | 69.4 | 69.4 | 13 / 19 / 43 | 6 |
| Desktop reset | 200 | 107 | 28.65 | 34.9 | 56.8 | 79.5 | 91 | 18 / 16 / 43 | 6 |
| Touch command 25 | 25 | 118 | 30.03 | 33.3 | 36 | 46.1 | 53.9 | 19 / 17 / 43 | 6 |
| Touch command 100 | 100 | 117 | 29.94 | 33.4 | 38.3 | 76.9 | 81.6 | 19 / 17 / 43 | 6 |
| Touch command 200 | 200 | 118 | 29.94 | 33.4 | 35.8 | 40.4 | 90.4 | 19 / 17 / 43 | 6 |
| Touch roster | 200 | 115 | 30.03 | 33.3 | 37 | 92.4 | 105.3 | 19 / 17 / 43 | 6 |
| Touch strategic | 32 | 116 | 29.94 | 33.4 | 45.2 | 62.5 | 68.6 | 49 / 29 / 43 | 6 |
| Touch cinematic | 172 | 118 | 30.03 | 33.3 | 36.7 | 45.2 | 103.5 | 15 / 19 / 43 | 6 |
| Touch reset | 200 | 118 | 30.03 | 33.3 | 37.9 | 47.2 | 67.3 | 19 / 17 / 43 | 6 |

Ten of 4,911 measured ticks exceeded 50 ms. Nine occurred during combat and one during coverage changes. Pass 3 included both slow simulation steps and a 113.291 ms projection interval. That split does not identify the underlying cause. No isolated repair, reserve, disable or launch sample exceeded budget.

In an earlier desktop pass that redrew all vector details, median FPS for 25, 100 and 200 command-view losses was 35.21, 26.46 and 16.56. The initial 200-hull roster and strategic runs reached 20.83 and 24.75. That pass stopped when HUD hiding removed the performance readout. The final instrumentation reads scene counters independently of HUD visibility. Caching per-design artwork improved the measured 200-hull case to 28.99 FPS. Desktop missed 60 FPS. Reduced touch was near 30 FPS, with occasional long frames in both profiles.

Each profile kept four attached canvases, six cached hull tiles and eight operational ships. Command-view WebGL resource counts returned to their original values after resets. No growth was observed in these counters. This does not prove absence of retained browser or driver memory. A hardware GPU and physical device run remain necessary for performance acceptance.

## M04.2.1 playtest

Use the query strings on the client. Pause freezes simulation time. A loss action itself advances one tick while paused. Use Step 0.05 s for one tick, Step 0.25 s for five or Advance 1 second for twenty. Reset between runs. Check at 0.25×, 0.5×, 1×, 2× and 5×.

| Size | Example | Duration (s) | High close fragments | Ignitions | Retrieval (s) |
|---|---|---:|---:|---:|---:|
| Scout | Scout, Explorer | 0.5 | 3 | 1 | 0.60 |
| Fighter | Viper | 0.8 | 4 | 1 | 0.72 |
| Corvette | Corvette | 1.2 | 7 | 2 | 0.84 |
| Destroyer | Trade Escort | 1.8 | 10 | 3 | 0.96 |
| Cruiser | Flagship | 2.5 | 15 | 4 | 1.08 |
| Capital | Dreadnaught | 3.5 | 22 | 5 | 1.20 |

All 31 ship designs use the existing physical size band with client-only overrides for local attachment geometry. Fragment counts are emitted targets. Pieces tumble, slow and fade over roughly 2–4, 4–8 or 6–12 seconds, with a 12-second cutoff from the loss. Sparks last up to a second. Occasional residual arcs or organic glows become more frequent on larger hulls. The persistent hull remains available during repair and reserve.

1. `?sandbox=destructionScale` — disable individually and together. Compare [six sizes](playtest/fx-destructionScale.jpg), inspect the wrecks, then use `?sandbox=wreckageNavigation` to watch a fleet cross losses.
2. `?sandbox=factionEffects` — compare [initial failures](playtest/fx-factionEffects.jpg) and [secondary bursts](playtest/fx-cascades.jpg) in the [faction video](playtest/factions421.mp4). Across the top, Neutral Viper throws pale sparks and metal, Blob Destroyer sheds green plasma and irregular tissue, Trade Escort loses a collapsing cyan shield. Below, Machine Cult Battle Mech sprays amber sparks and mechanical pieces, Star Empire Corvette ejects armor around a directional hot flare.
3. `?sandbox=capitalDestruction` — compare the [stepped video](playtest/capital421.mp4) with normal play. Try Hide HUD, Escape and instant repair mid-burst. Repeat after reset.
4. `?sandbox=massDestruction` — compare groups of 5, 10, 20 and [all 48](playtest/fx-massDestruction.jpg) at each quality. Check diagnostics and Recovery, then strategic zoom, reduced motion, fallback and touch.
5. `?sandbox=retrieval` — disable trio and wait for timed launches. Repeat with Lose relay and three instant repairs. Expect reserve until Add relay. Check the [scan on a capital](playtest/fx-retrieval.jpg). The afterimage must ignore taps.
6. `?sandbox=lastStandEffects` — disable Viper then Explorer. Only the latter should show the segmented wave with a live target. Compare the combat log.
7. `?sandbox=effectsVisibility` — disable enemy then withdraw and restore. Reset, withdraw before disabling and restore. Expect a quiet wreck in both cases. Withdraw through launch for 21 seconds. Verify no scan or repair details.

Capital frames in simulated seconds from impact, captured on the built client. The video samples every two ticks at 10 fps with instant repair after the primary sequence.

[0 impact](playtest/fx-capital-0.jpg) · [0.25 secondary](playtest/fx-capital-5.jpg) · [0.75 engines](playtest/fx-capital-15.jpg) · [1.25 discharge](playtest/fx-capital-25.jpg) · [1.75 core](playtest/fx-capital-35.jpg) · [2.25 armor](playtest/fx-capital-45.jpg) · [3 dissipation](playtest/fx-capital-60.jpg) · [3.5 hull](playtest/fx-capital-70.jpg)

### Visual ceilings

| Quality | Density | Sequences / detailed | Pieces | Sparks incl. scan | Arcs | Scans | Local glows |
|---|---:|---:|---:|---:|---:|---:|---:|
| High | 100% | 32 / 10 | 180 | 280 | 12 | 16 | 6 |
| Medium | 60% | 32 / 6 | 108 | 168 | 7 | 16 | 3 |
| Low | 25% | 32 / 2 | 45 | 70 | 0 | 16 | 0 |

These conservative starting limits bound canvas work on the software renderer. No dynamic lights are allocated. Local glows count highlighted explosions. Command view and reduced detail use 70% of preset particle density. Offscreen hulls cost no particle draws. Over-budget events simplify to a single burst or compact local cue. Strategic and reduced-motion views use local fades only. See [architecture](ARCHITECTURE.md) for projection rules and socket conventions.

### M04.2.1 measurements

The comparison starts at 6465b1e with the same development workload hooks. The browser and simulation runs were separate on this four-CPU cloud host. These are single runs per revision. Earlier published measurements used a different session.

#### Projection investigation

Run `node --cpu-prof --import tsx tests/projection-benchmark.ts`. In a fixed field of 200 losses with 80 opposing sensors, 188 public hulls remained visible. Across 2,400 projection pairs without stepping, median/P95/P99/worst in ms changed from 2.426/5.834/9.591/74.311 to 0.550/3.696/7.030/71.815. Two pairs exceeded 50 ms on each revision. The spatial neighborhood routine had 2,126 self samples before and 12 after. The new query stops at the first exact sensor witness instead of allocating all nearby entities per wreck. The homeworld check is unchanged. This explains sustained cost. Neither profile isolates the cause of the two individual stalls. Allocation, runtime pauses and host scheduling remain possible contributors.

#### Simulation

Run `npx tsx tests/wreckage-benchmark.ts`. Each timed tick includes both player projections. Each side of → gives median / P95 / P99 / worst in ms. The last column counts ticks over 50 ms.

| Fixture | Ticks per build | 04.2.0 → 04.2.1 | >50 |
|---|---:|---|---|
| combat | 400 | 4.883 / 12.087 / 24.923 / 135.383 → 5.437 / 15.762 / 26.874 / 80.334 | 2 → 2 |
| repair | 399 | 0.234 / 4.494 / 7.012 / 22.11 → 0.145 / 2.828 / 5.308 / 7.481 | 0 → 0 |
| disable | 20 | 2.666 / 6.018 / 13.81 / 13.81 → 2.225 / 10.248 / 15.553 / 15.553 | 0 → 0 |
| launch | 20 | 6.218 / 9.957 / 12.607 / 12.607 → 5.723 / 18.842 / 22.048 / 22.048 | 0 → 0 |
| reserve | 400 | 0.169 / 2.35 / 3.94 / 9.732 → 0.149 / 1.708 / 3.804 / 7.501 | 0 → 0 |
| coverage | 398 | 0.356 / 2.763 / 5.329 / 6.111 → 0.445 / 3.428 / 5.344 / 27.906 | 0 → 0 |
| Total | 1637 | | 2 → 2 |

#### Browser playback

Run the client dev server on 5173 and `npx tsx tests/effects-browser.ts`. Chromium with SwiftShader at 1280×800, High, command distance. No physical GPU or mobile hardware was tested. Static cases measure paused combat canvas paints, which can reuse the WebGL surface on this revision. Live runs add eight opposing combatants split between two sides, force losses at tick 6 and request instant repairs at tick 86. Burst spans ticks 6–85, peak samples ticks 6–21 and 38–47, retrieval samples 86–111. Counts are independent observed maxima for each interval. The clock can advance multiple ticks between paints. Small windows often have identical tail percentiles and maxima.

Each timing cell gives sample count / median FPS / P95 / P99 / worst frame ms. Peaks give sequences / detailed / pieces / sparks / arcs / scans / highlighted explosions / simplified. Calls are last sampled WebGL calls before → after. Canvas operations are excluded.

| Case | 04.2.0 | 04.2.1 | Peaks | Calls |
|---|---|---|---|---|
| hulls=25 static | 48 / 13.79 / 153.1 / 173.4 / 173.4 | 126 / 47.17 / 114.3 / 156 / 210.1 | 0/0/0/0/0/0/0/0 | 18 → 18 |
| hulls=100 static | 49 / 13.21 / 97.6 / 107.9 / 107.9 | 138 / 56.82 / 118.7 / 155.1 / 172.8 | 0/0/0/0/0/0/0/0 | 18 → 18 |
| hulls=200 static | 42 / 11.53 / 117.6 / 210 / 210 | 104 / 41.67 / 133.2 / 154.4 / 160.7 | 0/0/0/0/0/0/0/0 | 18 → 18 |
| hulls=200&panel static | 45 / 11.72 / 103.1 / 162.6 / 162.6 | 128 / 37.74 / 42.3 / 96.9 / 104.6 | 0/0/0/0/0/0/0/0 | 18 → 18 |
| burst=5 burst | 41 / 12.95 / 185.2 / 232.3 / 232.3 | 36 / 9.78 / 170.9 / 204.3 / 204.3 | 5/5/21/80/5/0/5/0 | 18 → 18 |
| burst=5 peak | 14 / 13.3 / 185.2 / 185.2 / 185.2 | 9 / 7.65 / 204.3 / 204.3 / 204.3 | 5/5/21/80/5/0/5/0 | 18 → 18 |
| burst=5 retrieval | 10 / 6.37 / 240.5 / 240.5 / 240.5 | 12 / 12.87 / 160.8 / 160.8 / 160.8 | 0/0/0/67/0/5/0/0 | 19 → 19 |
| burst=20 burst | 21 / 5.01 / 243.4 / 323.9 / 323.9 | 23 / 5.57 / 330.6 / 522.4 / 522.4 | 20/10/123/280/8/0/6/10 | 18 → 18 |
| burst=20 peak | 6 / 5.01 / 243.4 / 243.4 / 243.4 | 5 / 3.08 / 522.4 / 522.4 / 522.4 | 20/10/102/280/7/0/6/10 | 18 → 18 |
| burst=20 retrieval | 8 / 5.8 / 243.8 / 243.8 / 243.8 | 7 / 5.61 / 211 / 211 / 211 | 0/0/5/244/1/16/0/4 | 19 → 19 |
| burst=40 burst | 18 / 3.86 / 428.2 / 428.2 / 428.2 | 19 / 4.26 / 506.2 / 506.2 / 506.2 | 32/10/180/280/12/0/6/31 | 18 → 18 |
| burst=40 peak | 5 / 2.73 / 428.2 / 428.2 / 428.2 | 5 / 2.77 / 506.2 / 506.2 / 506.2 | 32/10/180/280/11/0/6/31 | 18 → 18 |
| burst=40 retrieval | 5 / 3.8 / 324.4 / 324.4 / 324.4 | 6 / 4.51 / 329.5 / 329.5 / 329.5 | 0/0/5/256/0/16/0/24 | 19 → 19 |
| burst=100 burst | 16 / 3.1 / 554.8 / 554.8 / 554.8 | 16 / 3.36 / 383.7 / 383.7 / 383.7 | 32/10/180/280/12/0/6/93 | 18 → 18 |
| burst=100 peak | 5 / 3.36 / 476.3 / 476.3 / 476.3 | 5 / 3.29 / 375.3 / 375.3 / 375.3 | 32/10/180/280/12/0/6/93 | 18 → 18 |
| burst=100 retrieval | 2 / 3.76 / 281.8 / 281.8 / 281.8 | 5 / 3.69 / 284.7 / 284.7 / 284.7 | 0/0/0/280/1/16/0/84 | 19 → 19 |

After forced garbage collection, JS heap in MiB for the initial mass field and six loss/reset cycles was 19.08, 20.06, 20.67, 21.32, 22.11, 22.66, 23.15.

The development page kept four attached canvases, 16 live renderer geometries and 43 materials at every reset. The heap increase warrants separate production checks. These counters describe the current renderer and do not establish a bound on whole-process GPU memory.

Pausing avoids redundant world draws and raises median overlay cadence, although 100 and 200 hull P95 intervals increased. Live software rendering remains slow. The five-loss median fell from 12.95 to 9.78 FPS. Twenty and forty losses had worse tail frames despite slightly higher medians. At 100 losses all detail limits were exercised. At most 16 full retrieval scans appeared, with 84 simplified cues. The five-sample peak intervals are noisy. Compare on a physical GPU before retuning these budgets. The mixed simulation coverage case also got slower despite the dense fixed-field improvement. Both combat overruns occurred in the first two ticks, with step/projection times of 73.653/6.680 and 45.187/6.798 ms. This benchmark executes no client visuals.

A production follow-up using Playwright locator actions grew from 7.71 to 12.74 MiB over ten resets with increasing DOM counts. Repeating with in-page clicks, discarding console entries and forcing GC after each reset held DOM nodes at 643 and listeners at 210 on all six resets. The heap snapshot contained no detached canvases. Heap grew from 6.57 to 8.25 MiB with the last increment under 0.05 MiB. The measurement method influences retention. Long-session stability remains unverified.

## Revised order after M04.2.1 acceptance

| Increment | Scope |
|---|---|
| 04.2.2a | Asset pipeline and interactive Shipyard |
| 04.2.2b | Trade Federation Shipyard integration |
| 04.2.2b.1 | Battlefield GLBs and performance monitoring |
| 04.2.2c | Deferred pending explicit scope for battlefield integration |
| 04.2.2d | Machine Cult models and integration |
| 04.2.2e | Star Empire models and integration |
| 04.2.2f | Blob models and integration |
| 04.2.2g | Structural fragmentation and visual consistency |
| 04.2.3 | Battlefield audio |
| 04.2.4 | ARIA fleet advisor and tactical notifications |
| 04.2.5 | Performance optimization and acceptance |
| 04.3 | Fleet Inventory and Machine Cult scrapping |
| 04.4 | Guided Play and Incoming Transmissions (proposed) |

M04.2.2a ends with manual inspection of the original neutral GLBs. No battlefield model replacement is authorized in this increment.
