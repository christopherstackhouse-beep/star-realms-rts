# Star Realms RTS | Milestone 00
Private fan prototype. Desktop-first browser RTS with touch support planned. Milestone 00 includes a local browser placeholder and an authoritative room for testing the shared foundation.

Start with AGENTS.md, docs/GAME_DESIGN.md and docs/MILESTONE_00.md. Use the milestone roadmap in order. The unit JSON is the existing design database, not executable ability definitions. The spreadsheet is a reference copy. Do not distribute original card artwork or other protected assets without permission; use placeholders and local asset overrides.

The standalone balance JSON is canonical for runtime configuration; the embedded copy in the legacy unit database is archival and must not be loaded independently. The map JSON is an initial test layout, not a finalized art asset.

## Run locally

Use Node.js 24.22.3 (pinned in `.nvmrc`) and npm 11.19.1. From the repository root:

```sh
npm ci
npm run dev
```

Open `http://localhost:5173`. **Run simulation probe** sends a test command through the local adapter and displays the result after a simulation tick. The Colyseus server listens at `127.0.0.1:2567` by default. Its `GET /health` returns the validated catalog size and configured tick rate. Use `npm run dev -w @star-realms/client` to run the local browser demo by itself. For a production build, run `npm run build`, then `npm run start -w @star-realms/server` for the built server and `npm run preview -w @star-realms/client` for the built browser client. The server accepts `HOST` and `PORT` overrides.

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
| `apps/client` | Vite, React and Three.js placeholder with local match status and catalog validation |
| `apps/server` | Node and Colyseus server, room scheduling and addressed player snapshots |
| `packages/protocol` | Validated command envelope, message names and projection contract |
| `packages/simulation` | Catalog validation, fixed-tick match, seeded RNG and local adapter |
| `packages/ai` | View-only interface and one probe producer for exercising the local command path |
| `tests/unit`, `tests/e2e` | Data, simulation, WebSocket integration and browser checks |

## Milestone 00 decisions and open design items

- The only command is a probe. It records a deterministic value in the addressed player's private fixture state. The local demo uses a fixed seed. The server chooses its own seed and binds player identity to the Colyseus session. The in-memory replay record carries the seed, accepted commands with their receipt ticks, and the current tick. Replays use the same catalog and balance as the original match.
- The probe accepts one command per player per tick, with consecutive sequences and scheduling from the current tick through four ticks ahead. Commands at the same tick execute in player-ID order. This policy applies to the foundation probe. Gameplay command ordering and latency policy still need design review.
- The room assigns two seats. After a departure it closes to new joins, which prevents another session from inheriting a prior player's projection. Private lobby access and reconnection are future milestone work.
- The inherited balance copy inside the unit database lacks fields from the standalone balance file. Validation uses the standalone file. The catalog contains 50 designs including Command Relay, while the roadmap's “Core roster” wording leaves the counting convention open. The 80-card total comes from the 46 finite market designs.
- Blob World has a blank printed-defense field and a provisional hull of 7. Legacy weapon ranges and prose effects, including Junkyard's superseded scrap text, remain design inputs. The map schema accepts the current empty terrain list until terrain geometry is specified.
