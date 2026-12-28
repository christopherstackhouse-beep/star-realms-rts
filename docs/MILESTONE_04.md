# Milestone 04 · Ship recovery and fleet capacity

## Increments

- **04.0 (accepted)** implements shared tick-based repairs, instant repair, capacity, automatic launch and ready reserve. The recovery lab is temporary and local.
- **04.1 (current)** adds persistent assignments, fleet reintegration, rally points and the permanent Recovery panel. See [fleet playtesting](#fleet-playtesting).
- **04.2 (planned)** will add disablement visuals, audio and final acceptance. A damaged hull and debris drift briefly and decelerate, then persist through repair and reserve until launch. Wreckage cannot block movement or take damage. Friends can inspect recovery. Enemies within sensor range can identify the wreck but cannot see timers. No salvage.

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
| Stealth Needle | 4 | 2 | 30 | 50 | 1000 | 2 | 1 |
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
