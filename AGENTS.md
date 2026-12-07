# Instructions for development agents
- Read docs/GAME_DESIGN.md, ARCHITECTURE.md, MAP_DESIGN.md, UI_DESIGN.md, DECISION_LOG.md and the active milestone before changing code.
- Implement only the requested milestone. Preserve approved mechanics; do not silently invent or change rules. Record unresolved decisions and testing assumptions.
- Use strict TypeScript, npm workspaces, reusable simulation systems and schema-validated JSON. No DOM, rendering, wall clock or unseeded randomness in simulation. All player and AI commands share validation. Server controls multiplayer results and visibility.
- Keep gameplay independent of frame rate and UI. Use stable entity IDs, deterministic ordering and seeded RNG; record seed and commands for debugging.
- Write unit tests for rules and regression tests for fixes. Run lint, typecheck, tests and build before reporting completion. Report exact commands, failures and remaining work. Never claim a test passed if not run.
- Use placeholder artwork; keep copyrighted assets local and ignored by git. No external asset scraping or public deployment without explicit instruction.
- Preserve accessible touch controls, responsive layout, and reduced graphics settings. Do not introduce unrelated frameworks or paid services without approval.
