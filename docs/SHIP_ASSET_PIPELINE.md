# Ship asset pipeline and Shipyard

**M04.2.2c** · See the [complete inventory](FLEET_INVENTORY.md) for original paths, SHA-256, triangle counts, node hierarchies, relative lengths and provisional attachment candidates. All 20 additional files were relocated intact. Seven identical root Federation copies were removed. Each new model faces −X with +Y up. The existing 180° yaw aligns the nose to +X. Center the complete bounds and apply a uniform scale. No per-axis deformation, tail clipping or body-only overrides were applied. Inspect Blob Fighter, Ram, Battle Blob, Blob Carrier, Supply Bot and Imperial Fighter against Scout at both comparison scales before changing any apparent body size.

Add a playable catalog ID and its manifest entry for each new design. The Shipyard derives filters from those entries. Update parade rows and inventory together. The battlefield uses the same normalized geometry and PBR materials. Retain authored emission and colors, including the sealed Mothership prow. Validate launch points against artist sockets before replacing the existing simulation-driven effects. [Battlefield tests](COMPLETE_FLEET.md) cover the live integration.

**M04.2.2b Shipyard baseline** · The [Trade Federation report](TRADE_FEDERATION.md) extends this pipeline to ten designs. Use its updated visual lengths, comparison controls and attachment notes. The neutral measurements and benchmark below describe M04.2.2a.

M04.2.2a provides a local inspection environment in the preview build. It does not replace any live battlefield model. It reads catalog data and effect profiles without creating a match, opening a room or issuing commands.

## Source of truth

The original uploaded binaries from a97e64fa27cd077942101410145eb0e643e7012b moved intact to `apps/client/public/models/neutral/`. Vite copies this tree to `apps/client/dist/models/`. Use case-sensitive paths. A folder named `assets` is ignored in this repository. Keep Blender projects, unused variants and export intermediates outside the public tree.

Use the faction slugs `neutral`, `trade-federation`, `machine-cult`, `star-empire`, `blob` and `pirates` under `public/models/`. Add directories when approved files exist. Use PascalCase file names such as `Scout.glb` and stable catalog IDs such as `scout`. The fleet register lists approved manifest entries. The existing game continues to use its own geometry for every design.

| File | Bytes | SHA-256 |
|---|---:|---|
| Scout.glb | 561392 | `8f7c60f61b95fb1536830e47a700d643fe6d7f98ed9dca80d22d4abbe08822e8` |
| Viper.glb | 348556 | `dbf1d56ccbb5781d6ce754dd544b253cc5fb0a950b67ff269376d089ad46ce7c` |
| Explorer.glb | 886576 | `c4421fb413d1546738e63a249ff2e751c2e8800eaa55293b30c9df5c5ba6206f` |

## Geometry and orientation

These GLBs contain a single scene with named sibling nodes, one mesh per component and multiple material primitives per mesh. GLTFLoader expands primitives into separate Three.js meshes. The diagnostic vertex count sums POSITION entries including split normals, seams and material boundaries. All expected triangle and component counts match.

| Design | Triangles | Vertices | Nodes | Primitive meshes | Materials | Raw XYZ | Visual XYZ |
|---|---:|---:|---:|---:|---:|---|---|
| Scout | 10688 | 20878 | 5 | 30 | 9 | 4.9937 × 1.0902 × 2.7204 | 1 × 0.2183 × 0.5448 |
| Viper | 6620 | 12654 | 9 | 40 | 8 | 5.9906 × 1.3926 × 5.0360 | 1.2 × 0.2790 × 1.0088 |
| Explorer | 17396 | 33864 | 8 | 39 | 8 | 7.9920 × 2.2550 × 2.9310 | 1.6 × 0.4515 × 0.5868 |

Every source nose faces −X, with +Y up. A parent applies 180 degrees of yaw and zero up correction. The local result has +X forward, +Y up, +Z starboard. The loader centers the rotated visual bounds on the origin, then adds the configured visual offset. Uniform scale equals relative length times visual multiplier divided by the rotated X span. The current multipliers are one. Camera fitting is separate. Individual comparison fitting temporarily sets all displayed lengths to one. These dimensions have no bearing on collision radius, movement, formation spacing, range or sensor rules.

| Design | Engine outlet XYZ, mirrored pair | Cannon muzzle XYZ, mirrored pair |
|---|---|---|
| Scout | −0.5000, −0.0050, ±0.1682 | Unarmed |
| Viper | −0.6000, −0.0618, ±0.0881 | +0.3015, −0.0438, ±0.2484 |
| Explorer | −0.8000, −0.0936, ±0.1582 | Unarmed, separate Last Stand preview |

The aft face of the Ion primitive in each Drive supplies the engine center and diameter. Exhaust tapers toward −X. The foremost face of each Viper cannon's Carbon tip supplies a muzzle. Both fire toward +X. The nose extends beyond the muzzles. Component names containing decimal points come from the original GLTFLoader user data because Three.js sanitizes runtime names. See the [manifest](../apps/client/src/yard/ships.json) for the full node lists. Scout has two cargo containers and two drives. Viper has two wings, cannons, fins and drives. Explorer has four containers, two drives and a dish. Breakup moves those assemblies away from a recognizable hull.

## Loading and ownership

The strict Zod manifest maps catalog ID, faction, file, version, checksum, normalization, material and component names, attachment hints and future LOD paths. The loader fetches one binary per cached design and version. It verifies SHA-256 when Web Crypto is available, checks the binary header and resolves the actual nodes and surfaces. Insecure contexts without Web Crypto report node validation only. The test suite always checks the hashes. Failed requests leave the cache available for retry. Selection generations discard late results.

ModelPool leases clone the hierarchy, share geometry and keep the source alive. Read-only batches share materials. Editable instances get independent material copies, and the inspector clones primitive materials for independent highlighting. The scene owns temporary overlays, helpers, lights, environment and instanced buffers. Switching drops the previous leases and temporary resources. Unmount cancels the frame loop, disconnects observers and controls, then retires the pool. A late parse releases its source on closure. Lost WebGL contexts stop drawing and offer reload. The normal game's tactical renderer is unchanged.

The renderer uses sRGB output, ACES filmic tone mapping and a procedurally generated room environment. Presets adjust key, fill, rim and environment intensity. Thrusters use additive tapered geometry. The previews reuse size timing, neutral colors and retrieval duration from M04.2.1. The existing battlefield effects operate on projected 2D hulls, so the Shipyard uses independent 3D meshes for flashes, sparks, structural movement and retrieval. No new simulation event or damage is generated.

## Export and validation checklist

1. Export an approved self-contained binary glTF 2.0 file. Apply nonuniform transforms, check normals and pivots, triangulate predictably, use consistent physical axes and preserve separate rigid component nodes. Give every structural node a unique stable name such as `Design_Hull`, `Design_Drive_Left` or `Design_Cannon_Right`. Avoid external URLs, animations requiring a skeleton and unsupported compression.
2. Reuse named PBR materials. Current shared names include Porcelain, Ash, Carbon, Titanium, Silver, Glass, Ochre and Ion. Scout also has Lamp. Keep the engine outlet emissive surface separate from forward glass. A weapon tip needs an identifiable muzzle primitive. Locate future sparks, fractures and sensors by component name. New socket conventions should be defined in presentation metadata.
3. Confirm authorization and binary SHA-256 independently. Compare exported mesh, material, triangle and vertex counts with the review record. Add the case-correct file and one manifest entry. Specify a positive length, forward and up corrections, center offset, hull, detachable parts, material names and optional LOD paths. Increment the version when bytes change. Register the catalog entry first. Update faction grouping and comparison selection when adding a new approved set.
4. Run `npm ci`, `npm run lint`, `npm run typecheck`, `npm test`, `npm run build` and `npm run test:e2e -- --workers=1`. Check `sha256sum apps/client/{public,dist}/models/neutral/*.glb` and fetch each exact path from the preview server. A fallback HTML response is a failure. Verify the GLB header, digest and actual WebGL geometry.
5. Review all eight presets and both projections. Check markers, highlights, hidden parts, rapid switching, orbit, pan and refocus. Compare materials under all four light rigs. Inspect the underside. Check thrust from behind, twin fire from the side, detached parts at quarter speed, Last Stand and retrieval. Test reset, landscape touch and Escape from presentation mode.

## Playtest routes

Append these queries to the client origin. For a production build use `npm run preview -w @star-realms/client -- --host 127.0.0.1 --port 4173`.

- `?shipyard=true&ship=scout` opens the default ship. Compare Idle and Maximum from Rear.
- `?shipyard=true&ship=viper` exposes Fire and Repeat. Check both cannon markers.
- `?shipyard=true&ship=explorer` exposes Last Stand. Inspect the dish and four containers.
- `?shipyard=true&compare=neutral` shows the three ships at approved relative lengths. Compare Top and Front in orthographic mode, then try Fit individually.
- `?shipyard=true&stress=neutral&count=25` accepts 1, 10, 25, 50, 100 and 200. Choose a single design or Mixed neutral. Compare Off and Cruise. Diagnostics report actual renderer counters.

Left drag or one finger orbits. Right or middle drag pans. The wheel zooms. Pinch and two-finger drag zoom and pan on touch. Double click or use Reset View to refocus. The footer can scroll horizontally on compact screens. Present hides the HUD. Escape or the upper-right exit control restores it. Reduced motion suppresses automatic spin, camera easing, animated thrust variation and spark travel. Quality limits pixel density and particle counts.

## Proposed production detail budgets

These targets are for future profiling. No lower-detail binaries have been authored in this increment.

| View | Suggested triangles per ship | Material groups / draw calls per batch |
|---|---:|---:|
| Cinematic inspection | 6,000–20,000 | Preserve approved detail and separate parts for close-ups |
| Command | 800–2,000 | 2–4, atlas shared surfaces and merge rigid pieces |
| Strategic | 50–200 | 1 opaque batch per design |
| Tactical | 2–24 | Shared silhouettes, team tint per instance |

For future LOD exports keep the origin, axes and sockets invariant. Select by projected size with hysteresis. Reuse an instanced batch per visible design and primitive, switching only nearby damaged ships to editable sections. Budget translucent effects separately. Instancing reduces submission overhead but leaves the same full-detail triangle workload. Retain the existing tactical path until lower detail variants have passed physical device tests.

## Production captures

- [Scout](playtest/yard-scout.jpg) · [Viper](playtest/yard-viper.jpg) · [Explorer](playtest/yard-explorer.jpg)
- [Rear outlets](playtest/yard-engines.jpg) · [Paused breakup](playtest/yard-breakup.jpg) · [Persistent hull](playtest/yard-wreckage.jpg)
- [Lineup](playtest/yard-compare.jpg) · [Top orthographic](playtest/yard-top.jpg) · [Landscape viewport](playtest/yard-landscape.jpg) · [25 ships](playtest/yard-stress.jpg)

All three HTTP responses from the local Vite production preview returned 200 with model/gltf-binary and matched the approved files byte for byte. The first Scout frame with idle engines used 36 calls, 11,088 rendered triangles, 33 geometries and two textures. The equivalent Viper and Explorer scenes used 46 and 45 calls. Three-ship comparison used 127 calls and 35,904 triangles including effects. Four Viper → Explorer → Scout cycles with disablement and reset ended on the same 36 calls, 11,088 triangles, 137 geometries and two textures each time. The extra geometries include cached sources and temporary sparks rendered during breakup. These counts measure WebGL resources tracked by the renderer. They cannot establish a bound on whole-process memory.

Both full page exits through the game and re-entries into Scout returned to 36 calls, 11,088 triangles, 33 geometries and two textures.

## Fleet benchmark

Run `npx tsx tests/shipyard-benchmark.ts` against the built preview on port 4173 or set YARD_URL to the preview origin. The measurement used a 1152 × 720 Chromium viewport, High quality, Studio lighting and top perspective on the four-CPU Linux cloud host with SwiftShader software rendering. No mobile hardware or physical GPU was tested. The mixed stress route requests each approved file once. It uses round-robin Scout, Viper and Explorer order, so one mixed instance is a Scout. Initial decode, validation and normalization times were 65.9, 28.8 and 27.4 ms respectively in this run. They exclude download and hashing. Shader compilation and first display take additional time.

Frames are requestAnimationFrame intervals after five warm-up frames. Nearest-rank tail times on 12–24 samples are indicative only. P99 here equals the maximum. The three trailing resource counts are the renderer's current calls, live geometry and texture counts. Previously used source meshes remain cached. Cruise uses two tapered exhausts per ship and animated emission. Off removes the plumes.

| Fleet | Ships | Thrust | Samples | Median FPS | P95 ms | P99 ms | Triangles | Calls | Geometries | Textures |
|---|---:|---|---:|---:|---:|---:|---:|---:|---:|---:|
| Mixed | 1 | Off | 24 | 1.67 | 783.3 | 1016.6 | 10688 | 30 | 30 | 2 |
| Mixed | 1 | Cruise | 24 | 1.46 | 766.6 | 766.6 | 10752 | 34 | 31 | 2 |
| Mixed | 10 | Off | 24 | 0.74 | 1516.7 | 1800 | 114800 | 109 | 110 | 2 |
| Mixed | 10 | Cruise | 24 | 0.71 | 1633.3 | 1716.5 | 115440 | 121 | 110 | 2 |
| Mixed | 25 | Off | 24 | 0.38 | 3066.5 | 3299.9 | 288320 | 109 | 110 | 2 |
| Mixed | 25 | Cruise | 24 | 0.38 | 3216.5 | 3316.6 | 289920 | 121 | 110 | 2 |
| Mixed | 50 | Off | 24 | 0.21 | 5133.1 | 5166.5 | 572572 | 109 | 110 | 2 |
| Mixed | 50 | Cruise | 24 | 0.2 | 6183.1 | 6399.8 | 575772 | 121 | 110 | 2 |
| Mixed | 100 | Off | 12 | 0.11 | 10699.5 | 10699.5 | 1155920 | 109 | 110 | 2 |
| Mixed | 100 | Cruise | 12 | 0.11 | 11516.2 | 11516.2 | 1162320 | 121 | 110 | 2 |
| Mixed | 200 | Off | 12 | 0.06 | 20549.1 | 20549.1 | 2307772 | 109 | 110 | 2 |
| Mixed | 200 | Cruise | 12 | 0.05 | 26815.5 | 26815.5 | 2320572 | 121 | 110 | 2 |
| Scout | 25 | Off | 24 | 0.43 | 2599.9 | 2633.3 | 267200 | 30 | 110 | 2 |
| Viper | 25 | Off | 24 | 0.65 | 1799.9 | 1916.6 | 165500 | 40 | 109 | 2 |
| Explorer | 25 | Off | 24 | 0.24 | 4649.8 | 5283.1 | 434900 | 39 | 109 | 2 |

The browser recorded exactly three GLB responses across the 15 cases. From 10 to 200 mixed ships the static calls stayed at 109, versus 7,264 individual primitive submissions at 200 without instancing. Cruise added 12 calls because each design has two double-sided translucent plumes. At 200 ships, full geometry still exceeded 2.3 million triangles. The software renderer took seconds per frame even for much smaller groups. Keep large stress counts for measurement only. For practical review start with one ship on hardware WebGL. Compare real devices before choosing battlefield thresholds. The next useful experiment is a merged command LOD with fewer vertices and material groups, retaining these original files for close inspection.

## Battlefield use from M04.2.2b.1

The [battlefield renderer](BATTLEFIELD_MODELS.md) now shares this manifest, validation, normalization and source cache implementation. Add future approved designs with their catalog IDs, material and component metadata, integrity checks and geometry fixtures. Confirm per-material merging, axis alignment, team identification, scale, frustum edges and lifecycle in the battlefield. The Shipyard keeps its independent editable component hierarchy.
