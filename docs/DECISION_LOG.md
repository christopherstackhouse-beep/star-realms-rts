# Decision log v0.1
Approved direction: real-time 2.5D, 15–25 minutes, neutral homeworlds, shared marketplace, hybrid economy, automatic abilities and limited micromanagement, recoverable ships and faction bases, proximity ally effects, localized outposts, capacity infrastructure, weakest-target jamming, random instant repair, automatic distributed Last Stand, Frontier, UI/camera/fleets and advisor, proposed technical stack. All values provisional for testing. Campaign phase 2. Private fan only.

Superseded: manual offensive self-scrap; unconditional redeployment after capacity loss; random forced discard target; faction bases producing ships. No general owned-card scrapping.

Implementation assumptions requiring validation: map coordinates, construction/sensor/range units, exact route loading times, capture reset on departure, same-tick command tie ordering, ready queue order, fallback if assigned fleet deleted, base regeneration rate, station passive income, non-offensive self-scrap semantics and typed exceptional ability details. Resolve before affected milestone, not by silently guessing. Original card data is inherited from prior draft, not independently reverified in this package; Blob World defense flagged in prior work. Legacy database contains descriptions and numeric fields that may not fully reflect later approved rules; design docs take priority and discrepancies must be reported. Weapon ranges labeled as relative in prior discussion but numeric in database; normalize before M3. No gameplay or performance benchmarks yet.

## M03.4 approved decisions

Use separate physical sizes and combat roles, soft spacing, preferred engagement distances and continuous close-range effectiveness for standard weapons. [Provisional assignments and tests](MILESTONE_03_4.md) remain subject to manual balance review.

### Original wreckage direction

A disabled ship will leave a damaged hull, debris and effects at its disablement site. Wreckage persists through repair and any wait for fleet capacity until the ship redeploys from its owner's homeworld. It respects sensor visibility, cannot be targeted and never blocks movement. Friendly wreckage should support inspection of recovery progress. Recovery and persistent wreckage have since shipped for testing. Destruction animation remains deferred.

## M04.0 recovery

Adopt the compressed physical-size capacity scale and standard-cost repair times in [Milestone 04](MILESTONE_04.md). Pending and recovering contracts share a completion-ordered launch gate with stable ID ties. Skip ships too large for current headroom. Active overages survive source loss. Recurring instant repair retains one charge per eligible source. One-shot effects with no target expire. Retained charges provisionally expire if the source becomes inactive. Reinforcement orders and wreckage remain planned.

## M04.1 · Fleet returns

Keep the named roster as the sole membership source. Only established active ships contribute to the return destination. Do not steer the rest of the fleet to accommodate arrivals. Fleet reinforcement settings apply to future successful launches only (revised in M04.1.2). A direct order takes over immediately. Preserve the independent home flag for new unassigned combat contracts. Keep loss coordinates private to support camera focus. Defer wreckage, audio, construction and salvage.

Provisional choices include a one-second review, a 22-unit arrival radius, 36-unit retarget threshold, a two-sided detour and a maximum travel distance of 1.6 times the direct distance plus 100. Treat a point-defense assignment as home defense on recovery while the homeworld is the only persistent friendly structure. A future base system must resolve a stable friendly structure ID and check its eligibility before resuming defense.

## M04.1.1 · Forward assembly

Add Rally at Fleet Point alongside Rejoin Fleet and Rally at Homeworld. The fleet flag is the final automatic destination in forward mode, including during an active offensive. Keep the default Rejoin Fleet. Reuse existing sensors, route limits, launch eligibility, formation slots and one-second retries. Use provisional home fallback if the flag is cleared or temporarily unreachable. Require a valid flag for first activation and commit placement and activation together. Review this interaction after manual testing.

## M04.1.2 · Future deployment orders

Manual testing confirmed that changing future orders could pull assembled ships away from a forward position. Supersede immediate redirection. Each successful launch captures the fleet order after that tick’s accepted commands. Changing the order leaves existing routes alone. Moving the actual flag still relocates assigned automatic ships. A second loss ends the assignment and the next launch samples again. This lets one fleet maintain a forward group while later returns gather at home.

## M04.2.0 · Wreckage inspection

M04.1.2 passed manual playtesting. Keep the disabled contract as the only source of wreckage. Successful launch ends the loss, even during the disablement tick. A completed repair can still leave a hull on the map. The owner's visual uses recovery data. An opponent sees only a currently sensed silhouette. Enemy orientation animates on the shared clock at the loss point to avoid transmitting a private timestamp.

Use the existing original hull outlines and the shared canvas effects layer for both renderers. The sensor grid, weapons and navigation never receive a new entity. The provisional motion profiles and graphics choices are client presentation only. Cinematic destruction and retrieval, sound, advisor messages, final performance tuning and permanent scrapping remain separate increments.

### M04.2.1 · Bounded client effects

- Drive presentation from consecutive authorized snapshots and existing loss, Last Stand and redeployment evidence. Prefer missing a transient over replaying history. Enemy retrieval is omitted because loss of coverage and departure are ambiguous.
- Use projected, reusable paths on the existing combat canvas. This keeps the fallback functional and avoids a material, physics body or light per particle. Spend detail first on larger, central visible hulls. Excess losses get immediate local cues without a playback queue.
- Use the existing sensor predicate with early exit for public wreckage. Profiling identified unnecessary neighborhood arrays. Outliers remain under investigation. See the [measurements](MILESTONE_04.md#m0421-playtest).

### M04.2.2a · Approved neutral assets before audio

M04.2.1 passed manual gameplay review. The owner approved inspecting the three original GLBs before battlefield integration. Preserve binary hashes and normalize through parent transforms. Reuse the installed Three.js stack and keep presentation state separate from gameplay. Full detail is for inspection until fleet profiling and LOD approval. The [revised sequence](MILESTONE_04.md#revised-order-after-m0421-acceptance) moves faction models and fragmentation ahead of audio, ARIA and performance acceptance. Fleet Inventory and scrapping remain separately scheduled.

## M04.2.2b · Trade Federation inspection

The approved 04.2.2b request supersedes the earlier plan for neutral battlefield integration. Keep the seven original binaries from 167f5b7 intact in the client public tree. All ten designs use one loader and provisional Scout-relative lengths. Viper and Explorer now measure 1.15 and 1.65. No simulation sizes, capabilities or prices follow from these values. The Cutter has lance geometry and zero catalog combat. Its markers are visual references only. Review inferred effect points with the artist and profile physical hardware before any battlefield work. See the [fleet report](TRADE_FEDERATION.md).

## M04.2.2b.1 · Full-quality battlefield ships

Following approval of 861f5d4, use the ten approved GLBs for live ships. Keep strategic silhouettes as a user-overridable view and continue supporting missing designs and Canvas 2D. Keep all triangles and authored materials. Choose 26 world units for a 1× Scout as a provisional display reference, independent of physical radius. SwiftShader results inform profiling. Physical GPU testing remains open. No new faction or gameplay changes.

## M04.2.2c · Complete fleet

The owner excluded Stealth Needle. Keep the source record intact and use isPlayableShip for the playable roster. No copying mechanic. Preserve the prototype deck, multiplayer protocol and all normal gameplay values. Ship choice, accelerated queues, ceasefire, capacity grants and scripted raids belong to local fleet scenarios only. Use the shared manifest and instanced renderer for all factions. Keep ownership rings separate from authored materials. Retain original GLBs at full quality and treat software rendering measurements as diagnostic. See [results and limits](COMPLETE_FLEET.md).
