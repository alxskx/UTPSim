---
title: "CDU-101 3D Refinery Sim — Free Cloud Co-op Deployment Guide"
created: 2026-11-29
updated: 2026-11-29
tags:
  - project
  - refinery-sim
  - deployment
type: project
aliases:
  - Refinery 3D Sim Deploy Guide
status: active
---

# Free Cloud Co-op Deployment Guide (Option 2)

Back to [[Refinery_3D_Sim_Dashboard]].

Because `run_sim.py` uses Python 3's standard library only (zero external `pip` packages) and serves both the `web/` frontend and `/api/coop/*` multiplayer API, you can host it free online via **Render** or **Hugging Face Spaces**.

> [!WARNING] Keep Your Private Vault Separate
> Never push your entire `Second Brain` vault to a public GitHub repository. Copy **only** the `01 Projects/Refinery 3D Sim/` folder (at minimum `run_sim.py`, `requirements.txt`, `render.yaml`, `Dockerfile`, and `web/`) into a dedicated standalone repository or upload those files directly.

---

## Path A: Hugging Face Spaces — Free Gradio SDK (No Docker, No Git CLI)
Hugging Face's free **Gradio** Space automatically runs `app.py` on port `7860` (`0.0.0.0`), which launches `run_sim.py` directly — no paid Docker required!
1. Create a free account on Hugging Face (`huggingface.co/spaces`) and click **Create new Space**.
2. Set **Space name** (e.g. `cdu-refinery-3d`), choose **Gradio** → **Blank** template, and **CPU basic (Free)**.
3. In the Space's **Files** tab, upload:
   - `app.py`
   - `run_sim.py`
   - the `web/` folder (`index.html`, `styles.css`, `sim.js`, `scene.js`, `coop.js`, `main.js`)
4. Hugging Face runs `app.py` on port `7860` and gives you a public HTTPS URL (`https://<user>-cdu-refinery-3d.hf.space/`).
5. Open the URL, click **`🤝 Co-op`** → **`Host New Shift Room`**, and click **`Copy Join Link`** (`?room=XXXX`) to invite friends.

> [!NOTE] If Hugging Face Shows a Blank Frame or Only Wants Static
> If Hugging Face's free Gradio runner expects a Gradio UI instead of a direct `http.server` root, use **Path B (Render Free Web Service)** below — Render's free Python runtime runs `run_sim.py` natively with no Docker and no credit card.

---

## Path B: Render Free Web Service (GitHub Repo)
1. Create a new GitHub repository containing **only** the contents of `01 Projects/Refinery 3D Sim/`.
2. Sign in to Render (`render.com`), click **New +** → **Blueprint** (auto-reads `render.yaml`) or **Web Service**:
   - **Runtime:** Python 3
   - **Build Command:** `python --version`
   - **Start Command:** `python run_sim.py --lan --no-browser`
   - **Health Check Path:** `/healthz`
   - **Instance Type:** Free
3. Open your live `https://<service>.onrender.com/` URL and invite teammates using **`🤝 Co-op`** → **`Copy Join Link`**.

> [!NOTE] Free-Tier Sleep Behavior
> Free Render services spin down after ~15 minutes of inactivity (taking ~30–50 seconds to wake up on the first visit), and in-memory Co-op rooms reset when a container restarts.
