# Star Realms RTS | Milestone 04.2.2c

[Play the complete fleet parade](https://star-realms-rts-git-milestone-ccbfcc-christopherstackhouse-beep.vercel.app/?sandbox=approvedFleet&performance=1) · [Compare all 30 in the Shipyard](https://star-realms-rts-git-milestone-ccbfcc-christopherstackhouse-beep.vercel.app/?shipyard=true&compare=all) · [Ten scenarios and benchmarks](docs/COMPLETE_FLEET.md) · [Model inventory](docs/FLEET_INVENTORY.md)

Choose **Fleet tools** to place friendly or enemy ships. Select **Resume** to fly or fight. F3 toggles the overlay. The regular Trade Row keeps its prototype deck.

Private fan prototype. Ships now recover automatically at home and share a capacity gate with new deployments. Milestone 03 adds automatic combat, tactical fleet orders, sensor visibility, and ship disablement to the Frontier battlefield. The local demo and authoritative Colyseus room use the same simulation.

Start with AGENTS.md, docs/GAME_DESIGN.md and docs/MILESTONE_04.md. Use the milestone roadmap in order. The unit JSON is the existing design database, not executable ability definitions. The spreadsheet is a reference copy. Do not distribute original card artwork or other protected assets without permission; use placeholders and local asset overrides.

The standalone balance JSON is canonical for runtime configuration; the embedded copy in the legacy unit database is archival and must not be loaded independently. The map JSON is an initial test layout, not a finalized art asset.

## Run locally

Use Node.js 24.22.3 (pinned in `.nvmrc`) and npm 11.19.1. From the repository root:

```sh
npm ci
npm run dev
```

Open `http://localhost:5173` to play the local battlefield. The Colyseus server listens at `127.0.0.1:2567` by default. Its `GET /health` returns the validated catalog size and configured tick rate. Use `npm run dev -w @star-realms/client` to run the local browser demo by itself. For a production build, run `npm run build`, then `npm run start -w @star-realms/server` for the built server and `npm run preview -w @star-realms/client` for the built browser client. The server accepts `HOST` and `PORT` overrides.

## Battlefield controls

| Action | Desktop | Touch |
| --- | --- | --- |
| Pan, zoom and turn | WASD or middle drag to pan, wheel or supported trackpad pinch to zoom, Q/E to rotate, Alt + middle drag or Alt + wheel to tilt | Drag to pan, pinch to zoom, use the distance presets for tilt and distance |
| Select | Click one ship, Shift-click to toggle, or drag a box | Tap a ship, or use **Multi-select** and tap ships to toggle them |
| Move | Right-click a destination | Select ships, choose **Tap move**, and tap the destination |
| Fleets and formations | Create a named fleet from a selection, choose it in **Named fleets**, and apply any pattern in **Fleet formations**. Selecting a pattern reorganizes the current selection even while holding position. **Add selected** and **Remove selected** update membership. Orders from **Select fleet** use its membership. | The same controls work by tapping |
| Control groups | Ctrl + 0–9 assigns the current selection. Press the number again to recall it. The HUD also shows buttons for assigned groups. | Tap an assigned group button |
| Camera shortcuts | Home or **Homeworld** returns to your starting fleet. Click the minimap to pan there. **Hide HUD** enters cinematic mode. **Exit cinematic** or Esc restores the interface. | Tap **Homeworld**, the minimap, or the cinematic buttons |

The upper-left toolbar opens the **Fleet commands**, **Fleet formations**, **Camera controls**, and **Settings** panels. In Vite development mode, open **Settings** and enable **Show both sides (local dev)** to inspect both fleets. Add `?stress=1` to start with 200 ships and automatically order both sides to move after two simulation seconds. The development display reports rendered FPS, configured tick rate, visible entity count and the longest simulation step. The production client omits these controls, and the room projects friendly ships and currently detected hostile ships to each player.

## Economy playtest

Eight Scouts automatically fly to the safe moon and back. Each completed Scout route deposits 0.25 Trade. The initial eight returns yield 2 Trade in about 27 simulated seconds. Select a Scout and open **Fleet commands** to inspect its route, cargo, and earnings. A movement order takes over from auto trade. Use **Resume auto trade** to restart the route.

Select a card in the **Trade Row** to inspect its stats and buy it when affordable. Five shared offers draw from a seeded, finite prototype deck. Explorer costs 2 Trade and can be bought repeatedly. Purchased ships reserve contracted capacity as soon as the order succeeds. The floating queue shows progress until launch, when active capacity increases. The Command Relay card shows its future +10 capacity benefit and is disabled pending construction.

See [Milestone 02 economy rules](docs/MILESTONE_02.md) for the prototype deck, tie ordering, and deployment assumptions.

## Combat playtest

Open **Settings → Local combat sandbox** or visit `http://localhost:5173/?sandbox=duel`. The scenario picker offers twelve recovery trials and twelve repeatable combat engagements, including four [M03.4 combat trials](docs/MILESTONE_03_4.md). Select a ship and open **Fleet commands** to see its hull, choose stances and priorities, or issue combat orders. The same sandbox entry works on a Vercel preview. For all scenarios and combat rules, see [Milestone 03 combat](docs/MILESTONE_03.md).

## Recovery playtest

Open `?sandbox=recovery`, `?sandbox=massRecovery`, `?sandbox=instantRepair`, `?sandbox=capacityCrisis` or `?sandbox=readyReserve`. See [Milestone 04](docs/MILESTONE_04.md) for the repair and capacity table, scenario walkthrough and configuration. Run `npx tsx tests/combat-benchmark.ts` and `npx tsx tests/recovery-benchmark.ts` for headless timings including both projections.

### Fleet reintegration

Open **Recovery** on the left toolbar or tap the active capacity number. Select a repair to revisit its loss location. In **Fleet commands**, select a named fleet to set its **Reinforcement Orders** and rally flag. Select the homeworld to set a separate home flag. Escape cancels placement.

Try [Fleet Reintegration](?sandbox=fleetReintegration), [Reinforcement Orders](?sandbox=reinforcementOrders), [Complete Fleet Loss](?sandbox=fleetLoss), [Blocked Reinforcement Route](?sandbox=reinforcementRoute), [Rally Point Management](?sandbox=rallyPoints) and [Recovery Interface](?sandbox=recoveryUI) on the running client. Each opens paused. Choose **Resume** to run the clock. See [M04.1 playtesting](docs/MILESTONE_04.md#fleet-playtesting) for steps and screenshots. Run `npx tsx tests/reinforcement-benchmark.ts` to measure ten fleets and 100 simultaneous returns.

## Checks

```sh
npx playwright install chromium
npm run lint
npm run typecheck
npm test
npm run build
npm run test:e2e
```

`npm test` includes a real two-client Colyseus test on an ephemeral loopback port. `npm run test:e2e` builds and serves the browser client before running Playwright. If the browser download is restricted, point `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` at an installed Chromium binary.

## Workspace layout

| Location | Responsibility |
| --- | --- |
| `apps/client` | Vite/React battlefield, Three.js presentation, camera, HUD and touch input |
| `apps/server` | Node and Colyseus server, room scheduling and addressed player snapshots |
| `packages/protocol` | Validated command envelope, message names and projection contract |
| `packages/simulation` | Catalog validation, fixed-tick movement, economy, combat, sensor visibility, seeded RNG and local adapter |
| `packages/ai` | View-only interface and one probe producer for exercising the local command path |
| `tests/unit`, `tests/e2e` | Data, simulation, WebSocket integration and browser checks |

## Milestone 01 implementation assumptions

- The map's game coordinates remain unchanged. The terrain schema accepts the old empty list and optional explicit `asteroid_field` records with a center, radius and `blocksMovement` flag. When the list is empty, each mine gets a provisional 155-unit field partway toward the map center. Homeworlds and the stronghold also get temporary circular navigation footprints. Moons, mines, stations and relays are visual landmarks.
- Ship speed comes from the unit database. Placeholder radius and acceleration derive from hull, and turn rate from ship class. Ships route independently at their own speed to the selected formation’s arrival slots. The commanded destination anchors those slots, with adjustments for obstacles and map boundaries. Changing formations while underway keeps the destination and existing approach waypoints. A new movement order replaces the previous route immediately. Formation spacing and movement constants are provisional.
- Each ship belongs to at most one named fleet. Adding a ship to another fleet transfers it. Empty fleets remain selectable in the fleet list. Control groups are per-player snapshots of ship IDs and survive selection and fleet edits.
- At Milestone 01, normal projections contained friendly ships and public landmarks. Milestone 03 adds current sensor visibility. Enemy contact history, multiplayer browser matchmaking and connection recovery remain deferred. The local browser demo uses the same validated orders as the room.
- The current order limit is one accepted command per player per tick with consecutive sequences and a four-tick lookahead. A command scheduled ahead is checked again before execution because fleet membership can change. Fleet edits and movement remain deterministic in player-ID order.

## Milestone 00 decisions and open design items

- The foundation probe remains available in Settings and controls. It records a deterministic value in the addressed player's private fixture state. The local demo uses a fixed seed. The server chooses its own seed and binds player identity to the Colyseus session. The in-memory replay record carries the seed, accepted commands with their receipt ticks, and the current tick. Replays use the same catalog and balance as the original match.
- The room assigns two seats. After a departure it closes to new joins, which prevents another session from inheriting a prior player's projection. Private lobby access and reconnection are future milestone work.
- The inherited balance copy inside the unit database lacks fields from the standalone balance file. Validation uses the standalone file. The catalog contains 50 designs including Command Relay, while the roadmap's “Core roster” wording leaves the counting convention open. The 80-card total comes from the 46 finite market designs.
- Blob World has a blank printed-defense field and a provisional hull of 7. Legacy weapon ranges and prose effects, including Junkyard's superseded scrap text, remain design inputs.

### M04.1.1 · Forward staging

Select a member and open **Fleet commands**. Change the whole fleet’s reinforcement setting at the top while preserving individual movement selection. Rejoin Fleet follows active members, Rally at Fleet Point holds at the forward flag, and Rally at Homeworld waits at home. New staging orders require a flag. Cancel placement to keep the previous setting.

On the running client try `?sandbox=reinforcementOrders`, `?sandbox=rallyPoints` and `?sandbox=forwardRally`. In the forward trial disable two members, use Instant once twice and resume at 5×. Compare the gold fleet point and mint home flag. See the [manual checklist](docs/MILESTONE_04.md#retest).

### M04.1.2 playtest

Reinforcement Orders apply to future successful deployments. A ship in repair or reserve takes the latest order when it launches. Deployed ships keep their orders. Move a rally flag to move the automatic ships assigned to it.

Try [forward staging](?sandbox=forwardRally), [repair and reserve](?sandbox=reinforcementOrders) and [flag relocation](?sandbox=rallyPoints) on the running client. See the [manual checks](docs/MILESTONE_04.md#future-deployment-orders).

### M04.2.0 · Battlefield wreckage

Start with [Basic Wreckage](?sandbox=wreckage). Disable a ship and click or tap its damaged hull. Open Recovery to highlight friendly losses. Ships waiting for a berth or capacity keep their wreckage until they launch. Enemy wreckage is sensor-limited and carries no repair data. Settings controls detail, strategic symbols and motion.

Try [Mass Wreckage](?sandbox=massWreckage), [Capacity](?sandbox=wreckageCapacity), [Visibility](?sandbox=wreckageVisibility) and [Navigation](?sandbox=wreckageNavigation). See the [checklist and measurements](docs/MILESTONE_04.md#persistent-wreckage).

### M04.2.1 · Destruction and retrieval

Run the client and open a sandbox using one of the query strings below. Start paused, disable a ship, then step by 0.05 or 0.25 seconds or resume at 0.25× through 5×. Reset scenario clears the effects. Settings → Wreckage detail and Reduce wreckage motion apply to both persistent hulls and effects.

- `?sandbox=destructionScale` compares six sizes.
- `?sandbox=factionEffects` compares five visual styles.
- `?sandbox=capitalDestruction` shows the full Dreadnaught sequence.
- `?sandbox=massDestruction` supports groups of 5, 10, 20 or 48.
- `?sandbox=retrieval` tests repair and capacity.
- `?sandbox=lastStandEffects` compares an ordinary loss with the Explorer.
- `?sandbox=effectsVisibility` tests enemy sensors.

See the [playtest guide and performance report](docs/MILESTONE_04.md#m0421-playtest) and [capital sequence](docs/playtest/capital421.mp4).

### M04.2.2a · Interactive Shipyard

Open `?shipyard=true` on the client to inspect the approved Scout, Viper and Explorer GLBs. Use `&ship=viper`, `&compare=neutral` or `&stress=neutral&count=25` for direct access. This preview tool runs independently of gameplay. The battlefield continues to use its existing models. See [Ship assets and inspection controls](docs/SHIP_ASSET_PIPELINE.md) for file validation, attachment locations and performance guidance.

### M04.2.2b · Trade Federation Shipyard

[Inspect the Command Ship](https://star-realms-rts-git-milestone-ccbfcc-christopherstackhouse-beep.vercel.app/?shipyard=true&ship=command_ship) or [compare all ten ships](https://star-realms-rts-git-milestone-ccbfcc-christopherstackhouse-beep.vercel.app/?shipyard=true&compare=all). In Compare, pick a faction and use its Compare button, choose a role pair or toggle individual ships. Switch Scale between Relative and Normalized. View includes tactical zoom presets. See the [fleet report](docs/TRADE_FEDERATION.md) for links, screenshots, asset validation and performance limits. All visual lengths are provisional. Only the isolated Shipyard loads these models.

### M04.2.2b.1 · Battlefield GLBs

[Play a normal match](https://star-realms-rts-git-milestone-ccbfcc-christopherstackhouse-beep.vercel.app/) or [inspect a paused mixed fleet](https://star-realms-rts-git-milestone-ccbfcc-christopherstackhouse-beep.vercel.app/?sandbox=destructionScale&performance=1). The active fleet loads on demand. Open Settings for ship scale, full models at strategic zoom and the performance overlay (F3). [Controls, performance investigation and validation](docs/BATTLEFIELD_MODELS.md).
