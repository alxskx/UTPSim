---
title: "Refinery 3D Sim Dashboard"
created: 2026-11-29
updated: 2026-11-29
tags:
  - project
  - refinery-sim
  - threejs
  - chemical-engineering
type: project
aliases:
  - Refinery 3D Sim
  - Refinery 3D Sim Dashboard
status: active
---

# Refinery 3D Sim Dashboard

Vault map: [[VAULT_INDEX]]. Writer rules: [[AGENTS]].

## Goal
Interactive 3D browser-based Crude Distillation Unit (`CDU-101`) operations simulator built around real-life refinery operating scenarios, featuring a controllable 3D field process engineer (`OP-01`) and a realistic Control Room DCS Computer (`CR-101` / `DCS-01`).

> [!IMPORTANT] Engineering Scope Disclaimer
> `web/sim.js` is a **simplified lumped-parameter educational/game process model** using representative atmospheric crude distillation operating bands (`120 m³/h` crude charge, `360 °C` furnace COT, `1.20 barg` overhead pressure, `115 °C` top vapor temperature). It is **not** a rigorous Aspen HYSYS or tray-by-tray thermodynamic simulation.

---

## Architecture & Files
Files live in `01 Projects/Refinery 3D Sim/` (zero `node_modules` inside OneDrive):
- `web/sim.js`: Pure ES module CDU process physics core (coupled flows, furnace COT/tube skin, overhead condensation, PSV-101 lift, flooding ΔP, mass-balance levels, ISA alarms, trips, ESD, 24h-in-20-min world clock, unexpected upsets director, Co-op snapshot sync, and 6 scenarios including `live_plant`).
- `web/scene.js`: Three.js procedural 3D refinery with continuous 24h Earth sky/sun/moon/floodlights (`WORLD_HOURS_PER_SEC = 24 / 1200`), grass terrain, rolling distant hills, trees, perimeter steel fence, asphalt road, concrete pad, yellow pedestrian walkways, `T-101A/B`, `P-101A/B`, `E-101`, `F-101`, `C-101`, `E-102`, `V-101`, `FL-101`, pipe rack, **three fully enterable rooms** with automatic roof cutaways (`CR-101` with `DCS-01`, `MCC-101`, `LAB-101`), articulated local engineer `OP-01`, and Co-op remote teammate avatars (`OP-02+`).
- `web/coop.js`, `web/index.html`, `web/styles.css`, `web/main.js`: Uncluttered plant viewport with proximity prompts (`[E]`), `🤝 Co-op` room + Walkie-Talkie radio modal, live 24h Earth clock (`☀ 08:00`, click `+4h`), and Control Room DCS Computer overlay (`[Tab]`) containing all KPIs, live P&ID schematic, 6 control sliders, motor switches, Unexpected Upsets toggle, HTML5 Canvas trend recorder, ISA alarm annunciator, event log, and guarded ESD.
- `run_sim.py`, `Start Refinery Sim.cmd`, `Start Refinery Sim (LAN Co-op).cmd`: Python 3 standard-library `ReusableThreadingHTTPServer` serving `web/`, `/healthz`, and `/api/coop/*` multiplayer rooms (supports `$PORT`/`$HOST` and `--lan`).
- `app.py`, `render.yaml`, `Dockerfile`, `requirements.txt`, `[[DEPLOY_GUIDE]]`: Free cloud deployment entrypoints & configs for Hugging Face Spaces (`sdk: gradio`, no Docker needed) and Render Free Web Services.
- `tests/sim_test.mjs` & `tests/test_coop_api.py`: Zero-dependency Node CDU physics unit tests (9 tests) and Python Co-op HTTP integration test.

## How to Run
1. **Local Solo:** Double-click `Start Refinery Sim.cmd` (or run `py -3 "01 Projects/Refinery 3D Sim/run_sim.py"`), then open `http://127.0.0.1:8780/`.
2. **LAN Co-op (same Wi-Fi):** Double-click `Start Refinery Sim (LAN Co-op).cmd` and share the printed `http://<lan-ip>:8780/` URL.
3. **Free Cloud Co-op (Render / Hugging Face Spaces):** Follow [[DEPLOY_GUIDE]].

## Controls & Scenarios
- **3D Field Engineer (`OP-01`):** `W/A/S/D` or Arrow keys to walk (`Shift` sprint), drag mouse to orbit camera, scroll wheel to zoom, click open ground or room floors to walk there, click any 3D asset/room (`CR-101`, `MCC-101`, `LAB-101`) to inspect or click `Walk Inside Room`, and press `E` near units or inside rooms to interact (`DCS-01` in `CR-101`, breaker resets in `MCC-101`, live spec report in `LAB-101`).
- **24h Earth Cycle (20 min):** Advances continuously at `24 hours / 20 real minutes`; click the topbar clock (`☀ 08:00`) to jump `+4h`.
- **Cooperative Multiplayer:** Click `🤝 Co-op` in the topbar to host or join a room, copy the `?room=XXXX` invite link, see teammates walking in 3D, and use the shift Walkie-Talkie radio.
- **Control Room DCS Computer (`DCS-01`):** Press `Tab`, click `DCS Computer [Tab]`, or click `DCS-01` in 3D to operate `FV-101`, `FV-102`, `FV-103`, `LV-101`, `PV-101`, `E-102` fan speed, standby motors, `Upsets: ON/OFF`, and guarded `ESD`.
- **Scenarios:**
  1. `live_plant` *(Default)*: Live Refinery Shift (24h/20m cycle + unannounced unexpected real-life upsets).
  2. `free_ops`: Normal Shift (Sandbox) with manual fault injection (`Trip P-101A`, `Trip E-102 Fan`, `Heavy Crude`, `Fuel Surge`, `E-101 Fouling`).
  3. `condenser_trip`: Scenario 1 — Overhead Condenser Fan Trip (`E-102` breaker trips at `t = 5 s`).
  4. `pump_trip`: Scenario 2 — Crude Charge Pump Trip (`P-101A` mechanical seal failure at `t = 5 s`).
  5. `heavy_crude`: Scenario 3 — Heavy Crude Switch & Column Flooding (`t = 5 s`).
  6. `shift_exam`: Scenario 4 — 4-Min Graded Shift Exam (`240 s`, two sequential upsets).

## Verification
- `node --check` on `sim.js`, `scene.js`, `coop.js`, `main.js`, `sim_test.mjs`: PASS (exit 0).
- `node "01 Projects/Refinery 3D Sim/tests/sim_test.mjs"`: 9/9 tests PASS (steady-state equilibrium, condenser trip/recovery, pump trip overheat/recovery, heavy crude flooding/stabilization, ESD depressurization, extreme 0%–100% finite-value sweep, 24h-in-20-min world clock, unexpected upset director, fuel surge/fouling/snapshot sync).
- `python -m py_compile` on `run_sim.py` and `tests/test_coop_api.py`: PASS (exit 0).
- `GET /healthz`, `GET /`, and `tests/test_coop_api.py`: PASS against both `run_sim.py` (`PORT=8781`) and `app.py` (`PORT=8782`).
- Earlier live browser WebGL verification (`http://127.0.0.1:8780/`): 0 console errors, 0 page errors, WebGL canvas rendered cleanly across `Day`, `Sunset`, and `Night` modes, `OP-01` clickable & controllable with WASD + mouse, `CR-101`, `MCC-101`, and `LAB-101` entered cleanly with roof cutaways, and DCS Computer overlay verified. *(Note: the latest Co-op UI, continuous 24h sky arc, and `/healthz` updates were verified via unit tests and HTTP API tests, not yet re-run in a live two-tab browser session.)*

## Limitations
- Three.js (`three@0.170.0`) is loaded via `<script type="importmap">` from `unpkg.com`, requiring internet access on first page load.
- Audio alarm tones are synthesized via Web Audio API and muted by default until toggled on.

## Next Steps
- [ ] Optional: bundle a local copy of `three.module.js` and `OrbitControls.js` inside `web/vendor/` for fully offline operation.
- [ ] Add additional real-life refinery scenarios (e.g., Hydrotreater / Tank Farm transfer or H2S gas leak field response).
- Session log: [[2026-11-29_Session_DevLog]].
