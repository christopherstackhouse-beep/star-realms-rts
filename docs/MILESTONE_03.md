# Milestone 03 combat prototype

The local game and authoritative room use the same 20 Hz simulation. A ship deploys with its catalog Hull as a single pool. The room validates ownership, availability, target visibility and command payloads again when an order executes. Movement and formations continue to use the Milestone 01.2 navigation and arrival rules.

## Combat controls

Select your ships and open **Fleet commands**. Set an engagement stance and targeting priority for the selection or its named fleet. Use **Attack** on a visible hostile, **Escort** on a friendly ship, or **Attack-move**, **Defend**, or **Retreat** on a point. **Hold position** applies immediately. Normal Move uses the existing desktop and touch controls. **Resume auto trade** restores eligible ships' route assignments after a manual order.

Armed combat deployments start Defensive around their spawn near the homeworld. Ordinary Move keeps its destination. Attack-move can interrupt its route to engage and then resume it. Defensive ships return toward their assigned area after pursuit. Aggressive ships can pursue farther. Hold fires in place, and Retreat suppresses fire until the ship arrives and holds at the escape point. Targeting priorities influence acquisition. The simulation retains eligible targets to prevent switching on every tick. Explicit Attack replaces that choice while the designated target remains eligible.

## Prototype balance

The adjustments live in [PROTOTYPE_COMBAT.json](../data/combat/PROTOTYPE_COMBAT.json). [M03.4 profiles](MILESTONE_03_4.md) specify weapon radius by role and ship. Sensors use the greater of twice catalog radius and weapon range plus 85, with a 410-unit Scout override. Homeworlds sense 425 units from their centers. The current pursuit limits are 275 units from a defensive anchor, 550 for aggressive engagement and 1,000 for explicit Attack. Escorts aim to stay within 85 units of their assignment. Automatic gunfire and targeting respect current friendly sensor contacts. Terrain blocks movement. The hitscan prototype has no terrain line-of-sight check, projectile travel time or ammunition.

Each standard shot starts with catalog Combat multiplied by its firing interval divided by the configured combat interval of 10 seconds. Cooldowns use simulation ticks. The full-effectiveness damage below assumes uninterrupted fire against a target that remains eligible throughout the interval. Ship ranges use center distance. Homeworld range measures from the surface of its circular footprint.

| Ship | Effective weapon range | Firing interval | Damage per shot | Damage per 10 seconds |
| --- | ---: | ---: | ---: | ---: |
| Viper | 200 | 1 s | 0.1 | 1 |
| Corvette | 300 | 1.25 s | 0.125 | 1 |
| Battle Blob | 500 | 2.5 s | 2 | 8 |

Ships assigned to trade use friendly sensor contacts to evaluate their current route. Each known armed ship gets a planning buffer of 65 map units beyond its effective weapon range. Traders keep following a clear route and review threatened routes at most once per simulated second during a leg. A detour must fit both budgets, 40% longer than the ordinary route and at most 360 extra map units. The route still uses the regular movement and terrain rules.

When the route is unsafe, a trader heads to its dock or an accessible refuge near home. It is safely blockaded only when its current position is outside all known danger buffers. If a conventional retreat fails inside danger, the emergency planner looks for a terrain-safe course that increases separation. It can cross a known danger buffer when it has no clean exit. The scout reports **Trapped** and retries on the normal one-second review interval when it cannot find improving movement. Losing sensor contact preserves the last observed location until a friendly sensor confirms it is clear or witnesses the ship's disablement. A blockaded trader can move to a safe sensor vantage after six simulated seconds to recheck a remembered threat. It stays suspended while waiting there. When range or terrain leaves no safe vantage, clearance depends on other friendly sensors. Resumption requires three simulated seconds of viable routing. Moving threats can still force another route review.

The simulation checks distance to the current waypoint during route reviews. After three seconds without meaningful progress, it records the failed approach and tries an alternative. A failed heading is avoided locally for eight seconds. Loading, arrival and intentional stationary waiting have no active waypoint and are excluded from stall detection. The emergency planner samples a bounded set of headings, so a difficult layout can still require more room, different enemy positions or recon support.

Automatic evasion preserves cargo. A loaded ship that reaches its dock deposits the load once, including when the next outbound trip is blocked. Manual movement cancels the trade run and retains the existing manual cargo-discard behavior. Resume Auto Trade begins a fresh trip and checks any known threats. Disabled ships stop all active behavior and lose their cargo and sensor contribution. Their stable contract, ownership and named fleet membership remain. The player HUD tracks active and contracted capacity separately.

Weapons firing on a tick resolve together. Every eligible Last Stand then applies its fixed catalog damage in equal shares across hostile ships and homeworlds within its radius. Simultaneous Last Stand effects apply together, and newly disabled ships can trigger a subsequent wave on that tick. For example, a Battle Blob distributes four total damage within 70 units. Homeworld Authority starts at 50 and stops match progression at zero. Simultaneous homeworld destruction produces a draw.

Visibility is current sensor coverage with no contact history. Each normal room snapshot includes only the receiving player's friendly ships and current enemy contacts. Combat visuals use the same projection. An impact visible to a player can appear without exposing an unseen attacker. Public map landmarks remain visible. This milestone targets ships and homeworlds. Disabled ships remain unavailable through the end of the match.

## Local combat sandbox

Open **Settings → Local combat sandbox** or append `?sandbox=duel` to the client URL. This works in the production client and Vercel preview. Use the scenario picker and **Reset scenario** to replay. A concluded match also offers a restart. **Leave sandbox** opens the normal local game.

| Scenario | URL query |
| --- | --- |
| Opposing Vipers | `?sandbox=duel` |
| Fighter skirmish | `?sandbox=fighters` |
| Mixed economic and combat fleets | `?sandbox=mixed` |
| Battle Blob against smaller ships | `?sandbox=blob` |
| Explorer Last Stand | `?sandbox=lastStand` |
| Active Trade Route Raid | `?sandbox=tradeRaid` |
| Stationary Trade Route Blockade | `?sandbox=tradeBlockade` |
| Homeworld siege | `?sandbox=siege` |
| Engagement Range Comparison | `?sandbox=ranges` |
| Fighter Swarm vs Capital Ship | `?sandbox=swarm` |
| Screened Capital Ship | `?sandbox=screened` |
| Long-Range Harassment | `?sandbox=harassment` |

Scenarios instantiate an independent local simulation. Each opens paused at 1× with a description of its starting fleets and the behavior to watch. **Resume** and **Pause** control playback. Choose 0.25×, 0.5×, 1× or 2×, or use **Advance 1 second** to process 20 fixed ticks while paused. A match that ends during a step stops on its final tick. The camera and inspection remain available while paused. Orders entered while paused are queued until simulation advances.

Select an enemy to inspect its hull and combat stats. **Reveal Battlefield** displays all operational ships, including the three surviving fighters after the Explorer's Last Stand. Inspection is read-only. Sensors and command validation still use normal fog rules. The mixed scenario pairs four full-hull Vipers on each side, with four friendly Scouts still running automatic trade.

Expand **Combat event log** to see up to the latest 200 simulation events, newest first. Weapon hits and Last Stand waves each resolve as a batch per target. A damage entry shows actual hull or Authority loss from that batch and lists the incoming contributions. Incoming damage can exceed the remaining hull when a target is disabled. Last Stand activation separately lists the assigned share for each target. With reveal off, the log omits events on hidden targets and groups hidden attackers into an anonymous contribution. Toggle reveal on to see the complete retained sandbox history. Combat effects continue to use the normal, sensor-filtered event projection. Reset restores tick zero, default controls and an empty log.

Authoritative rooms have no sandbox controls or journal and ignore client-provided scenario options.

### Trade Route Raid and Blockade

Both scenarios start with five Scouts trading unopposed. **Deploy raiders** unlocks after the first 0.25 Trade delivery. **Withdraw raiders** removes the hostiles on the next simulation tick, and **Reset scenario** restores the unopposed setup.

- **Trade Route Raid** deploys three aggressive Blob Fighters that prioritize currently detected trading ships and return to their starting area after losing contact or reaching their normal pursuit limit. They can acquire a new target automatically. Attacks still require the normal weapon range and cooldown. The log reports acquisition, pursuit and resolved weapon damage.
- **Trade Route Blockade** deploys three stationary Blob Fighters that cover the moon approach. Watch for trade suspension, then withdraw the raiders and wait for clearance, resumption and the next delivery. The log distinguishes rerouting, retreat, failed navigation, emergency evasion, trapped ships and safe suspension.

Earlier versions prevented the stationary fighters from pursuing by using Hold Position. The retreat planner also treated an empty route as a safe arrival. A stationary Scout could still be inside overlapping danger buffers or physically unable to reach its next waypoint. Active raids now use the regular combat engine with a sandbox-only mission. Trade avoidance runs in the shared simulation. The raid controls and mission setup are local scenario inputs and are excluded from authoritative room commands.

## Performance measurement

The earlier M03 benchmark used a Node.js run that stepped 100 Imperial Fighters against 100 Blob Fighters for 400 ticks and generated both player projections each tick. Across 380 samples after warm-up, median time was 1.35 ms and p95 was 6.23 ms against a 50 ms tick interval. The battle disabled 140 ships and produced up to 192 combat event records across both projections at one time. These timings cover the simulation and projections on the development host. Browser rendering and transport are separate costs.
