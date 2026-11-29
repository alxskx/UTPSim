---
title: "Session DevLog - 2026-11-29 (Refinery 3D Sim)"
created: 2026-11-29
updated: 2026-11-29
tags:
  - devlog
  - session-sync
  - refinery-sim
type: note
project: "[[Refinery_3D_Sim_Dashboard|Refinery 3D Sim]]"
status: completed
---

# 🛠️ Session DevLog: 2026-11-29

> [!NOTE] Project: [[Refinery_3D_Sim_Dashboard|Refinery 3D Sim]]
> Session tracking by Antigravity.

### ⏱️ Session: 15:06
- **Summary:** Created the CDU-101 3D Refinery Operations Simulator in `01 Projects/Refinery 3D Sim/` featuring a coupled CDU physics core, a real-plant 3D Three.js scene with a WASD+mouse controllable 3D field engineer (`OP-01`), and a Control Room DCS Computer workstation (`CR-101` / `DCS-01`).
- **Route:** T2 Complex (local Antigravity writer, live browser WebGL verification + Node unit tests)

#### Technical Achievements & Decisions
- **Process Model (`web/sim.js`):** Implemented an educational lumped-parameter CDU simulation (`120 m³/h` crude charge, `360 °C` COT, `1.20 barg` column overhead pressure, `115 °C` top temp, `0.35 bar` tray ΔP, `50%` bottoms/drum levels) with 5 scenarios, ISA alarms, safety trips, and ESD depressurization. Verified via `tests/sim_test.mjs` (6/6 PASS).
- **3D Plant & Controllable Engineer (`web/scene.js`):** Built `T-101A/B` tank farm with concrete bund, `P-101A/B`, `E-101`, `F-101`, `C-101`, `E-102`, `V-101`, `FL-101`, multi-level pipe rack, glass-front `CR-101` with 3-screen `DCS-01`, animated pipe flow beads, and articulated 3D engineer `OP-01` (WASD + mouse orbit + scroll zoom + click-ground-to-walk + collision avoidance + `[E]` proximity prompts).
- **Control Room DCS Computer (`web/index.html`, `styles.css`, `main.js`):** Consolidated all valves (`FV-101`, `FV-102`, `FV-103`, `LV-101`, `PV-101`, `E-102`), live P&ID schematic strip, Canvas trend recorder, ISA alarm annunciator, event log, and guarded `ESD` inside the `DCS-01` workstation monitor (`[Tab]` / click `CR-101`), keeping the 3D plant unobstructed.
- **Browser & Unit Verification:** Fixed a first-frame `dtReal < 0` Three.js `CurvePath.getPointAt` TypeError; browser verification confirmed 0 console/page errors, clean WebGL rendering, clickable/controllable `OP-01`, and functional DCS Computer UI. Added a CSS topbar overflow-ellipsis polish afterward.
- **Local Server (`run_sim.py`, `Start Refinery Sim.cmd`):** Stdlib `ThreadingHTTPServer` on `127.0.0.1:8780` with explicit `.js`/`.mjs` MIME types; kept running in background for the user's open browser tab (`http://127.0.0.1:8780/`).

#### Next Steps
- [ ] Optional: vendor Three.js locally if offline play without `unpkg.com` is desired.
- [ ] Decide whether to commit the new `01 Projects/Refinery 3D Sim/` files and vault index updates.

#### Gotchas
- `requestAnimationFrame` timestamps can slightly precede an earlier `performance.now()` on the very first frame; clamping `dtReal >= 0` and normalizing curve `t` prevented `CurvePath.getPointAt` from returning `null`.
- Python's Windows `SimpleHTTPRequestHandler` can inherit `text/plain` for `.js` from the registry; explicitly overriding `extensions_map` in `run_sim.py` ensures ES modules load cleanly.

---

### ⏱️ Session: 15:29
- **Summary:** Upgraded the 3D scene to a sunlit Earth environment (`Day / Sunset / Night`) and made all three refinery buildings (`CR-101`, `MCC-101`, `LAB-101`) fully enterable with per-wall colliders, interiors, and automatic roof cutaways.
- **Route:** T2 Complex (local Antigravity writer, live browser WebGL verification + Node unit tests)

#### Technical Achievements & Decisions
- **Earth Environment (`web/scene.js`, `index.html`, `main.js`):** Added a procedural sky dome + sun disc + 11 drifting clouds, grass/meadow Earth terrain, 20 distant rolling hills, perimeter steel fence with south entrance gate, trees, asphalt road with white dashed lane markings, concrete plant pad, yellow pedestrian walkways, and a `#btn-time` (`Day → Sunset → Night`) toggle.
- **Three Enterable Rooms (`web/scene.js`, `sim.js`, `main.js`):** Replaced solid building blocks with per-wall AABB colliders and wide (`≥ 2.2 m`) open doorways for `CR-101` Control Room (with `DCS-01` desk, cabinets, wall board), `MCC-101` Electrical Substation (with 4 switchgear cabinets and live `P-101A/B` + `E-102` breaker LEDs), and `LAB-101` QC Lab & HSE Office (with sample bench, flasks, analyzer, and safety shower). Added indoor roof cutaways, room-aware `[E]` proximity actions, and multi-waypoint corridor routing in `walkToRoom` plus `resetEngineerPosition` on reset.
- **Verification:** `node --check` and `tests/sim_test.mjs` (6/6 PASS); browser check confirmed 0 console/page errors, clean topbar layout, `Day/Sunset/Night` visuals, and walking inside `CR-101`, `MCC-101`, and `LAB-101`. Multi-waypoint `walkToRoom` and `resetEngineerPosition` were added right after the browser check and verified via `node --check`.

#### Next Steps
- [ ] Refresh `http://127.0.0.1:8780/` in the browser to try walking directly between `CR-101`, `MCC-101`, and `LAB-101`.

#### Gotchas
- Straight-line `walkToRoom` can snag on exterior walls if `OP-01` is on the opposite side of a building; routing via clear N–S corridors (`x = -0.2` and `x = 18.0`) and the main walkway (`z = 11.2`) resolves cross-plant room transitions cleanly.

---

### ⏱️ Session: 15:52
- **Summary:** Added Cooperative Multiplayer (`/api/coop/*`, `web/coop.js`, remote 3D engineer avatars, Walkie-Talkie radio), 24h-in-20-min Earth sky/sun/moon/floodlights cycle, unexpected upsets director (`live_plant`), and Option 2 cloud deployment configs (`render.yaml`, `Dockerfile`, `requirements.txt`, `[[DEPLOY_GUIDE]]`).
- **Route:** T2 Complex (local Antigravity writer, Node + HTTP integration tests)

#### Technical Achievements & Decisions
- **Cooperative Multiplayer & LAN/Cloud Server (`run_sim.py`, `web/coop.js`, `web/scene.js`, `web/main.js`):** Added thread-safe room management (`/api/coop/join`, `/api/coop/sync`, `/api/coop/leave`), `/healthz` health probe, `$PORT`/`$HOST`/`--lan` support, `ReusableThreadingHTTPServer`, remote 3D engineer avatars with floating nameplates, host-authoritative snapshot sync, client action relay, and shift Walkie-Talkie chat.
- **24h-in-20-Min Cycle & Unexpected Upsets (`web/sim.js`, `web/scene.js`):** Added `WORLD_HOURS_PER_SEC = 24 / 1200`, continuous 24h sky/sun/moon/floodlight interpolation, `live_plant` default scenario with randomized surprise faults (`trip_pump`, `trip_condenser`, `heavy_crude`, `fuel_regulator_surge`, `exchanger_fouling`), and maintenance auto-recovery timers.
- **Free Cloud Deployment Prep (`render.yaml`, `Dockerfile`, `requirements.txt`, `[[DEPLOY_GUIDE]]`):** Configured zero-dependency deployment for Render Free Web Services and Hugging Face Docker Spaces.

#### Next Steps
- [ ] Copy `01 Projects/Refinery 3D Sim/` into a standalone public/private repo (separate from the Second Brain vault) and deploy via Hugging Face Spaces or Render (`[[DEPLOY_GUIDE]]`).

#### Gotchas
- Live two-tab browser WebGL check for the new Co-op UI & continuous 24h sky arc was skipped after earlier task cancellation; JS syntax, 9/9 physics tests, `/healthz`, and `tests/test_coop_api.py` all verified passing.

---

### ⏱️ Session: 16:25
- **Summary:** Diagnosed and fixed 3D WebGL/DOM frame lag after Render deployment (`https://cdu-101-refinery-sim.onrender.com`).
- **Route:** T1 Standard (targeted shader, shadow, light, and DOM optimizations + syntax/unit checks)

#### Technical Achievements & Decisions
- **GPU & Shader Reduction (`web/scene.js`):** Reduced dynamic `PointLight` count from 10 down to 2 (`furnaceLight`, `flareLight`), replacing 5 yard floodlight PointLights + 3 room interior PointLights with emissive lamp/ceiling strips and night-boosted hemisphere fill. Capped DPR to `1.25`, switched to `PCFShadowMap` (`1024×1024`) updated at ~12 Hz (`autoUpdate = false`), converted matte environment/terrain/glass/cloud materials to `MeshLambertMaterial` / `MeshBasicMaterial`, pre-sampled `buildFlowBeads` points (`48` samples) for `O(1)` lookup, and skipped `selectBox.update()` for static assets.
- **DOM & Co-op Polling (`web/styles.css`, `web/main.js`, `web/coop.js`):** Switched floating 3D tags to GPU `translate3d`, gated hidden DCS DOM updates behind `dcsOpen`, cached `alarmList`/`eventLog` HTML diffs, and increased Co-op sync interval from `160 ms` to `250 ms`.

#### Next Steps
- [ ] Push the 4 updated `web/` files (`scene.js`, `main.js`, `styles.css`, `coop.js`) to `alxskx/UTPSim` so Render redeploys the optimized build.

#### Gotchas
- None.

---
