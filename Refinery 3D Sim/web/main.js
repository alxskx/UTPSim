import {
  SCENARIOS,
  EQUIPMENT_META,
  createSimulation,
  stepSimulation,
  applyControl,
  triggerFault,
  startStandbyPump,
  startPump,
  stopPump,
  resetStandbyFan,
  triggerESD,
  acknowledgeAlarms,
  resetSimulation,
  jumpWorldTime,
  setRandomFaults,
  exportSnapshot,
  applySnapshot,
} from './sim.js';
import { createRefineryScene } from './scene.js';
import { createCoopClient } from './coop.js';
import { createCrewComms } from './crewchat.js';

const CONTROL_DEFS = [
  { key: 'feedValve',    tag: 'FV-101', label: 'Crude Feed Valve' },
  { key: 'fuelValve',    tag: 'FV-102', label: 'Furnace Fuel Gas' },
  { key: 'refluxValve',  tag: 'FV-103', label: 'Overhead Reflux' },
  { key: 'bottomsValve', tag: 'LV-101', label: 'Bottoms Draw' },
  { key: 'flareValve',   tag: 'PV-101', label: 'Flare Blowdown' },
  { key: 'condenserFan', tag: 'E-102',  label: 'Condenser Fan Setpoint' },
];

const KPI_DEFS = [
  { key: 'cot',          tag: 'TI-101',  label: 'Furnace COT',   unit: '°C',   fmt: (v) => v.toFixed(1), warn: (v) => v >= 385 || v <= 330, crit: (v) => v >= 395 },
  { key: 'colPressure',  tag: 'PI-101',  label: 'Col Pressure',  unit: 'barg', fmt: (v) => v.toFixed(2), warn: (v) => v >= 1.75 || v <= 0.45, crit: (v) => v >= 1.95 },
  { key: 'topTemp',      tag: 'TI-102',  label: 'Top Vapor T',   unit: '°C',   fmt: (v) => v.toFixed(1), warn: (v) => v >= 135 || v <= 95, crit: () => false },
  { key: 'colDeltaP',    tag: 'PDI-101', label: 'Tray ΔP Flood', unit: 'bar',  fmt: (v) => v.toFixed(2), warn: (v) => v >= 0.65, crit: (v) => v >= 0.75 },
  { key: 'bottomsLevel', tag: 'LI-101',  label: 'Bottoms Level', unit: '%',    fmt: (v) => v.toFixed(1), warn: (v) => v >= 75 || v <= 25, crit: (v) => v >= 82 || v <= 18 },
  { key: 'feedFlow',     tag: 'FI-101',  label: 'Crude Charge',  unit: 'm³/h', fmt: (v) => v.toFixed(1), warn: (v) => v <= 80, crit: (v) => v <= 60 },
];

// DOM elements
const viewport = document.getElementById('viewport');
const labelsLayer = document.getElementById('labels-layer');
const scenarioSelect = document.getElementById('scenario-select');
const scenarioSub = document.getElementById('scenario-subtitle');
const shiftTimerEl = document.getElementById('shift-timer');
const simStatusDot = document.getElementById('sim-status-dot');
const topAlarmCountEl = document.getElementById('top-alarm-count');
const topScoreValEl = document.getElementById('top-score-val');
const btnAlarmPill = document.getElementById('btn-alarm-pill');

const dcsOverlay = document.getElementById('dcs-computer-overlay');
const btnOpenDcs = document.getElementById('btn-open-dcs');
const btnCloseDcs = document.getElementById('btn-close-dcs');
const kpiGrid = document.getElementById('kpi-grid');
const slidersList = document.getElementById('sliders-list');
const alarmList = document.getElementById('alarm-list');
const alarmCountEl = document.getElementById('alarm-count');
const eventLogEl = document.getElementById('event-log');
const scoreValEl = document.getElementById('score-val');
const scoreSubEl = document.getElementById('score-sub');
const trendCanvas = document.getElementById('trend-canvas');
const trendCtx = trendCanvas.getContext('2d');

const inspectorToast = document.getElementById('inspector-toast');
const inspTitle = document.getElementById('insp-title');
const inspDesc = document.getElementById('insp-desc');
const inspTags = document.getElementById('insp-tags');
const inspActions = document.getElementById('insp-actions');
const inspClose = document.getElementById('insp-close');

const proximityHint = document.getElementById('proximity-hint');
const walkHint = document.getElementById('walk-hint');

const modalOverlay = document.getElementById('modal-overlay');
const modalTag = document.getElementById('modal-tag');
const modalTitle = document.getElementById('modal-title');
const modalBody = document.getElementById('modal-body');
const modalList = document.getElementById('modal-list');
const modalStart = document.getElementById('modal-start');
const modalRetry = document.getElementById('modal-retry');

const btnPause = document.getElementById('btn-pause');
const btnSpeed = document.getElementById('btn-speed');
const btnCoop = document.getElementById('btn-coop');
const btnTime = document.getElementById('btn-time');
const btnRandomFaults = document.getElementById('btn-random-faults');
const btnLabels = document.getElementById('btn-labels');
const btnSound = document.getElementById('btn-sound');
const btnBriefing = document.getElementById('btn-briefing');
const btnReset = document.getElementById('btn-reset');
const btnEsd = document.getElementById('btn-esd');
const btnStandbyPump = document.getElementById('btn-standby-pump');
const btnBackupFan = document.getElementById('btn-backup-fan');
const btnAck = document.getElementById('btn-ack');
const btnWalk = document.getElementById('btn-walk');
const sandboxFaultsBlock = document.getElementById('sandbox-faults-block');

const coopOverlay = document.getElementById('coop-overlay');
const coopClose = document.getElementById('coop-close');
const coopSetupView = document.getElementById('coop-setup-view');
const coopActiveView = document.getElementById('coop-active-view');
const coopNameInput = document.getElementById('coop-name');
const coopRoleSelect = document.getElementById('coop-role');
const coopRoomInput = document.getElementById('coop-room-input');
const btnCoopHost = document.getElementById('btn-coop-host');
const btnCoopJoin = document.getElementById('btn-coop-join');
const btnCoopLeave = document.getElementById('btn-coop-leave');
const btnCoopCopy = document.getElementById('btn-coop-copy');
const coopRoomBadge = document.getElementById('coop-room-badge');
const coopRoleBadge = document.getElementById('coop-role-badge');
const coopRosterEl = document.getElementById('coop-roster');
const coopChatLogEl = document.getElementById('coop-chat-log');
const coopChatInput = document.getElementById('coop-chat-input');
const btnCoopSend = document.getElementById('btn-coop-send');
const radioToastEl = document.getElementById('radio-toast');

// App State
const sim = createSimulation('live_plant');
let paused = true; // Paused until Begin Watch
let simSpeed = 1;
let showLabels = true;
let soundEnabled = false;
let esdArmedUntil = 0;
let outcomeShown = false;
let dcsOpen = false;
const trendHistory = [];
let trendSampleAccum = 0;

// Web Audio alarm tone (off by default)
let audioCtx = null;
let alarmBeepCooldown = 0;
function playAlarmTone(isCrit) {
  if (!soundEnabled) return;
  try {
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = isCrit ? 'sawtooth' : 'triangle';
    osc.frequency.value = isCrit ? 780 : 540;
    gain.gain.setValueAtTime(0.04, audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + 0.18);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start();
    osc.stop(audioCtx.currentTime + 0.19);
  } catch {
    // Ignore browser audio restrictions
  }
}

// ---- Pump motor sounds (always on: contactor clunk + motor run-up / run-down) ----
function ensureAudio() {
  try {
    if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    if (audioCtx.state === 'suspended') audioCtx.resume();
  } catch {
    return null;
  }
  return audioCtx;
}
window.addEventListener('pointerdown', ensureAudio, { once: true });
window.addEventListener('keydown', ensureAudio, { once: true });

function noiseBurst(ctx, when, dur, vol, freq) {
  const len = Math.floor(ctx.sampleRate * dur);
  const buf = ctx.createBuffer(1, len, ctx.sampleRate);
  const data = buf.getChannelData(0);
  for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 3);
  const src = ctx.createBufferSource();
  src.buffer = buf;
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = freq;
  const g = ctx.createGain();
  g.gain.value = vol;
  src.connect(lp).connect(g).connect(ctx.destination);
  src.start(when);
}

function playPumpSound(starting, loudness = 1) {
  const ctx = ensureAudio();
  if (!ctx) return;
  const t0 = ctx.currentTime + 0.02;
  const vol = 0.5 * loudness;
  noiseBurst(ctx, t0, 0.09, 0.9 * vol, 900); // contactor clunk
  const out = ctx.createGain();
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 900;
  lp.connect(out).connect(ctx.destination);
  const hum = ctx.createOscillator();
  hum.type = 'sawtooth';
  const whine = ctx.createOscillator();
  whine.type = 'sine';
  const whineGain = ctx.createGain();
  whineGain.gain.value = 0.25;
  hum.connect(lp);
  whine.connect(whineGain).connect(lp);
  const dur = starting ? 2.6 : 3.4;
  if (starting) {
    hum.frequency.setValueAtTime(18, t0);
    hum.frequency.exponentialRampToValueAtTime(100, t0 + 1.8);
    whine.frequency.setValueAtTime(140, t0);
    whine.frequency.exponentialRampToValueAtTime(980, t0 + 1.8);
    out.gain.setValueAtTime(0.0001, t0);
    out.gain.exponentialRampToValueAtTime(0.16 * vol, t0 + 0.35);
    out.gain.setValueAtTime(0.16 * vol, t0 + 1.8);
    out.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  } else {
    hum.frequency.setValueAtTime(100, t0);
    hum.frequency.exponentialRampToValueAtTime(14, t0 + dur);
    whine.frequency.setValueAtTime(980, t0);
    whine.frequency.exponentialRampToValueAtTime(80, t0 + dur);
    out.gain.setValueAtTime(0.14 * vol, t0);
    out.gain.exponentialRampToValueAtTime(0.0001, t0 + dur);
  }
  hum.start(t0);
  whine.start(t0);
  hum.stop(t0 + dur + 0.05);
  whine.stop(t0 + dur + 0.05);
}

// Continuous running hum, louder as OP-01 walks closer to a running pump
let pumpHum = null;
function updatePumpHum() {
  if (!audioCtx || audioCtx.state !== 'running' || !sceneCtrl) return;
  if (!pumpHum) {
    const osc = audioCtx.createOscillator();
    osc.type = 'sawtooth';
    osc.frequency.value = 99;
    const osc2 = audioCtx.createOscillator();
    osc2.type = 'sine';
    osc2.frequency.value = 985;
    const g2 = audioCtx.createGain();
    g2.gain.value = 0.18;
    const lp = audioCtx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 700;
    const gain = audioCtx.createGain();
    gain.gain.value = 0;
    osc.connect(lp);
    osc2.connect(g2).connect(lp);
    lp.connect(gain).connect(audioCtx.destination);
    osc.start();
    osc2.start();
    pumpHum = { gain };
  }
  const ep = sceneCtrl.getEngineerPosition();
  let level = 0;
  for (const p of sceneCtrl.getPumpPositions()) {
    const d = Math.hypot(ep.x - p.x, ep.z - p.z);
    level = Math.max(level, p.spin * Math.max(0, 1 - d / 16));
  }
  pumpHum.gain.gain.setTargetAtTime(0.05 * level * level, audioCtx.currentTime, 0.15);
}

function pumpLoudness(pumpId) {
  if (!sceneCtrl) return 1;
  const ep = sceneCtrl.getEngineerPosition();
  const p = sceneCtrl.getPumpPositions().find((q) => q.id === pumpId);
  if (!p) return 1;
  const d = Math.hypot(ep.x - p.x, ep.z - p.z);
  return Math.max(0.25, 1 - d / 40);
}
let lastPumpState = null;

function updateCamButtons(engineerActive, presetName = null) {
  btnWalk.classList.toggle('active', engineerActive);
  walkHint.classList.toggle('hidden', !engineerActive || dcsOpen);
  document.querySelectorAll('[data-cam]').forEach((b) => {
    b.classList.toggle('active', !engineerActive && b.dataset.cam === presetName);
  });
}

function syncMovementLock() {
  const modalVisible = !modalOverlay.classList.contains('hidden');
  const coopVisible = !coopOverlay.classList.contains('hidden');
  const chatTyping = comms?.isTyping() ?? false;
  sceneCtrl?.setMovementEnabled(!dcsOpen && !modalVisible && !coopVisible && !chatTyping);
}

function executeAction(type, payload) {
  if (type === 'control') applyControl(sim, payload.key, payload.value);
  else if (type === 'start_pump') startStandbyPump(sim);
  else if (type === 'pump_start') startPump(sim, payload);
  else if (type === 'pump_stop') stopPump(sim, payload);
  else if (type === 'reset_fan') resetStandbyFan(sim);
  else if (type === 'ack') acknowledgeAlarms(sim);
  else if (type === 'esd') triggerESD(sim);
  else if (type === 'fault') triggerFault(sim, payload);
  else if (type === 'random_faults') setRandomFaults(sim, payload);
  else if (type === 'jump_time') jumpWorldTime(sim, payload);
  else if (type === 'reset') switchScenario(payload || sim.scenarioId, true);
}

function dispatchAction(type, payload) {
  if (coop.isConnected() && !coop.isHost()) {
    coop.sendAction(type, payload);
    if (type === 'control') applyControl(sim, payload.key, payload.value);
  } else {
    executeAction(type, payload);
  }
}

let lastChatCount = 0;
let comms = null;
function escapeHtml(text) {
  return String(text ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
}
let radioToastTimer = null;
function showRadioToast(msg) {
  radioToastEl.textContent = `📻 ${msg.callsign} (${msg.from}): ${msg.text}`;
  radioToastEl.classList.remove('hidden');
  if (radioToastTimer) clearTimeout(radioToastTimer);
  radioToastTimer = setTimeout(() => radioToastEl.classList.add('hidden'), 4500);
}

const coop = createCoopClient({
  getPose: () => sceneCtrl?.getEngineerPose() || { x: 4, z: 12, rotY: 3.14, moving: false },
  getSimSnapshot: () => exportSnapshot(sim),
  onStateSync: (snap) => {
    const prevScenario = sim.scenarioId;
    applySnapshot(sim, snap);
    if (sim.scenarioId !== prevScenario) {
      scenarioSelect.value = sim.scenarioId;
      scenarioSub.textContent = SCENARIOS[sim.scenarioId]?.subtitle || '';
      sandboxFaultsBlock.classList.toggle('hidden', sim.scenarioId !== 'free_ops' && sim.scenarioId !== 'live_plant');
    }
    paused = false;
    renderHud();
  },
  onRemotePlayers: (players, selfId) => {
    sceneCtrl?.syncRemotePlayers(players, selfId);
    comms?.onPlayers(players, selfId);
    coopRosterEl.innerHTML = (players || [])
      .map(
        (p) =>
          `<span class="crew-chip"><i class="crew-dot" style="background:${escapeHtml(p.color)}"></i>${escapeHtml(p.callsign)} · ${escapeHtml(p.name)}${p.isHost ? ' ★' : ''}</span>`
      )
      .join('');
  },
  onHostActions: (actions) => {
    for (const act of actions) {
      executeAction(act.type, act.payload);
    }
    renderHud();
  },
  onChatUpdate: (chat) => {
    coopChatLogEl.innerHTML = (chat || [])
      .map((m) => `<div class="${m.from === 'SYSTEM' ? 'ev-info' : 'ev-ok'}">[${escapeHtml(m.callsign)}] ${escapeHtml(m.from === 'SYSTEM' ? m.text : `${m.from}: ${m.text}`)}</div>`)
      .join('');
    coopChatLogEl.scrollTop = coopChatLogEl.scrollHeight;
    lastChatCount = (chat || []).length;
    comms?.onChat(chat);
  },
  onVoiceClips: (clips) => comms?.onVoice(clips),
  onStatusChange: (status) => {
    comms?.onStatus(status);
    if (status.connected) {
      btnCoop.textContent = `🤝 ${status.room} (${status.players.length})`;
      btnCoop.classList.add('active');
      coopSetupView.classList.add('hidden');
      coopActiveView.classList.remove('hidden');
      coopRoomBadge.textContent = status.room;
      coopRoleBadge.textContent = status.isHost ? `${status.callsign} · Host` : `${status.callsign} · Crew`;
    } else {
      btnCoop.textContent = '🤝 Co-op';
      btnCoop.classList.remove('active');
      coopSetupView.classList.remove('hidden');
      coopActiveView.classList.add('hidden');
      lastChatCount = 0;
    }
  },
});

function openDcsComputer() {
  dcsOpen = true;
  dcsOverlay.classList.remove('hidden');
  btnOpenDcs.classList.add('active');
  walkHint.classList.add('hidden');
  syncMovementLock();
  renderHud();
  renderTrends();
}

function closeDcsComputer() {
  dcsOpen = false;
  dcsOverlay.classList.add('hidden');
  btnOpenDcs.classList.remove('active');
  walkHint.classList.toggle('hidden', !(sceneCtrl?.getEngineerMode() ?? false));
  syncMovementLock();
}

// Initialize 3D scene
let sceneCtrl = null;
function toggleDcs() {
  if (!coopOverlay.classList.contains('hidden')) {
    coopOverlay.classList.add('hidden');
    syncMovementLock();
    return;
  }
  if (dcsOpen) closeDcsComputer();
  else openDcsComputer();
}
comms = createCrewComms({
  coop,
  getScene: () => sceneCtrl,
  ensureAudio,
  labelsLayer,
  onTypingChange: () => syncMovementLock(),
  onTapTab: () => toggleDcs(),
});
try {
  sceneCtrl = createRefineryScene(viewport, {
    onSelectEquipment: (id) => showInspector(id),
    onOpenComputer: () => openDcsComputer(),
    onEngineerModeChange: (active) => updateCamButtons(active),
  });
} catch (err) {
  console.error('3D scene init failed:', err);
  document.getElementById('cdn-banner').classList.remove('hidden');
}

// Populate scenario dropdown
for (const sc of Object.values(SCENARIOS)) {
  const opt = document.createElement('option');
  opt.value = sc.id;
  opt.textContent = sc.title;
  scenarioSelect.appendChild(opt);
}

// Build KPI cards inside DCS Computer
const kpiValueEls = {};
const kpiCardEls = {};
for (const def of KPI_DEFS) {
  const card = document.createElement('div');
  card.className = 'kpi-card';
  card.innerHTML = `
    <div class="kpi-top"><span>${def.tag}</span><span>${def.unit}</span></div>
    <div class="kpi-val" id="kpi-${def.key}">--</div>
    <div class="kpi-top"><span>${def.label}</span></div>
  `;
  kpiGrid.appendChild(card);
  kpiCardEls[def.key] = card;
  kpiValueEls[def.key] = card.querySelector('.kpi-val');
}

// Build control sliders inside DCS Computer
const sliderInputs = {};
const sliderValEls = {};
for (const def of CONTROL_DEFS) {
  const row = document.createElement('div');
  row.className = 'slider-row';
  row.innerHTML = `
    <div class="slider-head">
      <span><span class="slider-tag">${def.tag}</span> ${def.label}</span>
      <span class="slider-tag" id="val-${def.key}">0%</span>
    </div>
    <input type="range" min="0" max="100" step="1" id="ctrl-${def.key}" />
  `;
  slidersList.appendChild(row);
  const input = row.querySelector('input');
  const valEl = row.querySelector(`#val-${def.key}`);
  input.value = sim.controls[def.key];
  valEl.textContent = `${Math.round(sim.controls[def.key])}%`;
  input.addEventListener('input', () => {
    dispatchAction('control', { key: def.key, value: Number(input.value) });
    valEl.textContent = `${Math.round(sim.controls[def.key])}%`;
  });
  sliderInputs[def.key] = input;
  sliderValEls[def.key] = valEl;
}

// Build floating 3D equipment tags
const labelEls = {};
for (const meta of Object.values(EQUIPMENT_META)) {
  const el = document.createElement('div');
  el.className = 'tag-3d';
  if (meta.id === 'OP-01') el.classList.add('engineer');
  if (meta.id === 'DCS-01') el.classList.add('computer');
  el.textContent = meta.id;
  el.addEventListener('click', () => {
    sceneCtrl?.focusEquipment(meta.id);
    showInspector(meta.id);
    if (meta.id === 'DCS-01') {
      openDcsComputer();
    }
  });
  labelsLayer.appendChild(el);
  labelEls[meta.id] = el;
}

function showInspector(equipId) {
  const meta = EQUIPMENT_META[equipId];
  if (!meta) return;
  inspTitle.textContent = meta.name;
  inspDesc.textContent = meta.role;
  inspTags.innerHTML = meta.tags.map((t) => `<span class="insp-pill">${t}</span>`).join('');

  inspActions.innerHTML = '';
  if (equipId === 'CR-101' || equipId === 'MCC-101' || equipId === 'LAB-101') {
    const walkBtn = document.createElement('button');
    walkBtn.className = 'btn btn-primary';
    walkBtn.textContent = 'Walk Inside Room';
    walkBtn.onclick = () => {
      sceneCtrl?.walkToRoom(equipId);
      updateCamButtons(true);
    };
    inspActions.appendChild(walkBtn);
    if (equipId === 'CR-101') {
      const dcsBtn = document.createElement('button');
      dcsBtn.className = 'btn';
      dcsBtn.textContent = 'Open DCS [Tab]';
      dcsBtn.onclick = () => openDcsComputer();
      inspActions.appendChild(dcsBtn);
    }
    inspActions.classList.remove('hidden');
  } else if (equipId === 'DCS-01') {
    const b = document.createElement('button');
    b.className = 'btn btn-primary';
    b.textContent = 'Open DCS Computer [Tab]';
    b.onclick = () => openDcsComputer();
    inspActions.appendChild(b);
    inspActions.classList.remove('hidden');
  } else if (equipId === 'OP-01') {
    const b = document.createElement('button');
    b.className = 'btn btn-primary';
    b.textContent = 'Control Engineer (WASD)';
    b.onclick = () => {
      sceneCtrl?.setEngineerMode(true);
      updateCamButtons(true);
    };
    inspActions.appendChild(b);
    inspActions.classList.remove('hidden');
  } else {
    inspActions.classList.add('hidden');
  }
  inspectorToast.classList.remove('hidden');
}

inspClose.addEventListener('click', () => inspectorToast.classList.add('hidden'));

function syncSliders() {
  for (const def of CONTROL_DEFS) {
    const v = Math.round(sim.controls[def.key]);
    if (document.activeElement !== sliderInputs[def.key]) {
      sliderInputs[def.key].value = v;
    }
    sliderInputs[def.key].disabled = sim.equipment.esdActive || sim.outcome !== 'running';
    sliderValEls[def.key].textContent = `${v}%`;
  }
}

function showBriefingModal() {
  const sc = SCENARIOS[sim.scenarioId];
  modalTag.textContent = 'SHIFT BRIEFING';
  modalTitle.textContent = sc.title;
  modalBody.textContent = sc.briefing;
  modalList.innerHTML = sc.objectives.map((o) => `<li>${o}</li>`).join('');
  modalStart.textContent = sim.time > 0 ? 'Resume Watch' : 'Begin Watch';
  modalRetry.classList.add('hidden');
  modalOverlay.classList.remove('hidden');
  syncMovementLock();
}

function showOutcomeModal() {
  const titles = {
    completed: 'SHIFT COMPLETED',
    safe_esd: 'SAFE ESD COMPLETE',
    trip_failure: 'UNIT SAFETY TRIP',
  };
  modalTag.textContent = titles[sim.outcome] || 'SHIFT ENDED';
  modalTitle.textContent = `${SCENARIOS[sim.scenarioId].title} — Score ${sim.metrics.shiftScore}/100`;
  modalBody.textContent = sim.outcomeReason;
  modalList.innerHTML = [
    `Safety Score: ${Math.round(sim.metrics.safetyScore)}%`,
    `Product Spec Quality: ${Math.round(sim.metrics.specAccum / Math.max(1, sim.metrics.samples))}%`,
    `Total Flared Hydrocarbon: ${sim.metrics.totalFlareTons.toFixed(3)} tonnes`,
  ].map((line) => `<li>${line}</li>`).join('');
  modalStart.textContent = 'Inspect 3D Plant';
  modalRetry.classList.remove('hidden');
  modalOverlay.classList.remove('hidden');
  syncMovementLock();
}

function switchScenario(scenarioId, skipModal = false) {
  resetSimulation(sim, scenarioId);
  trendHistory.length = 0;
  outcomeShown = false;
  paused = !skipModal;
  esdArmedUntil = 0;
  btnEsd.classList.remove('armed');
  btnEsd.textContent = 'ESD';
  scenarioSelect.value = scenarioId;
  scenarioSub.textContent = SCENARIOS[scenarioId].subtitle;
  sandboxFaultsBlock.classList.toggle('hidden', scenarioId !== 'free_ops' && scenarioId !== 'live_plant');
  closeDcsComputer();
  sceneCtrl?.resetEngineerPosition();
  syncSliders();
  renderHud();
  if (!skipModal) showBriefingModal();
}

function renderTrends() {
  const w = trendCanvas.width;
  const h = trendCanvas.height;
  trendCtx.clearRect(0, 0, w, h);

  trendCtx.strokeStyle = 'rgba(148,163,184,0.14)';
  trendCtx.lineWidth = 1;
  for (let y = 0.25; y < 1; y += 0.25) {
    trendCtx.beginPath();
    trendCtx.moveTo(0, h * y);
    trendCtx.lineTo(w, h * y);
    trendCtx.stroke();
  }
  if (trendHistory.length < 2) return;

  const series = [
    { key: 'cot',   color: '#fb923c', min: 250, max: 430 },
    { key: 'press', color: '#38bdf8', min: 0.2, max: 2.5 },
    { key: 'top',   color: '#a78bfa', min: 70,  max: 160 },
    { key: 'lvl',   color: '#34d399', min: 0,   max: 100 },
  ];

  for (const s of series) {
    trendCtx.strokeStyle = s.color;
    trendCtx.lineWidth = 1.7;
    trendCtx.beginPath();
    trendHistory.forEach((pt, idx) => {
      const x = (idx / Math.max(1, trendHistory.length - 1)) * w;
      const norm = (pt[s.key] - s.min) / (s.max - s.min);
      const y = h - Math.max(0.04, Math.min(0.96, norm)) * h;
      if (idx === 0) trendCtx.moveTo(x, y);
      else trendCtx.lineTo(x, y);
    });
    trendCtx.stroke();
  }
}

function updatePidStrip() {
  const pv = sim.pvs;
  const eq = sim.equipment;
  document.getElementById('pid-pump').textContent = `${pv.feedFlow.toFixed(0)} m³/h`;
  document.getElementById('pid-preheat').textContent = `${pv.preheatTemp.toFixed(0)} °C`;
  document.getElementById('pid-cot').textContent = `${pv.cot.toFixed(0)} °C`;
  document.getElementById('pid-col').textContent = `${pv.colPressure.toFixed(2)} b`;
  document.getElementById('pid-fan').textContent = `${pv.fanRpmPct.toFixed(0)}%`;
  document.getElementById('pid-drum').textContent = `${pv.refluxDrumLevel.toFixed(0)}%`;
  document.getElementById('pid-flare').textContent = `${pv.flareLoad.toFixed(1)} t/h`;

  const setNodeState = (elId, warn, crit) => {
    const el = document.getElementById(elId);
    el.classList.toggle('crit', crit);
    el.classList.toggle('warn', !crit && warn);
  };
  setNodeState('pid-node-pump', !eq.pumpARunning && !eq.pumpBRunning, !eq.pumpARunning && !eq.pumpBRunning);
  setNodeState('pid-node-furnace', pv.cot >= 385, pv.cot >= 395);
  setNodeState('pid-node-col', pv.colPressure >= 1.75 || pv.colDeltaP >= 0.65, pv.colPressure >= 1.95 || pv.colDeltaP >= 0.75);
  setNodeState('pid-node-cond', eq.condenserTripped, eq.condenserTripped && !eq.standbyFanReady);
  setNodeState('pid-node-flare', pv.flareLoad > 2.0, pv.psvLift > 0.01);
}

function updateProximityPrompt() {
  if (dcsOpen || !sceneCtrl || !sceneCtrl.getEngineerMode()) {
    proximityHint.classList.add('hidden');
    return;
  }
  const near = sceneCtrl.getNearbyEquipment();
  if (!near) {
    proximityHint.classList.add('hidden');
    return;
  }
  if (near.id === 'CR-101' || near.id === 'DCS-01') {
    proximityHint.textContent = near.inside
      ? 'Inside CR-101 Control Room · [E] Open DCS Computer (DCS-01)'
      : 'At CR-101 Doorway · Walk in or press [E] for DCS Computer';
    proximityHint.dataset.action = 'open_dcs';
  } else if (near.id === 'MCC-101') {
    const pumpTripped = !sim.equipment.pumpARunning && !sim.equipment.pumpBRunning;
    const fanTripped = sim.equipment.condenserTripped && !sim.equipment.standbyFanReady;
    if (pumpTripped) {
      proximityHint.textContent = `${near.inside ? 'Inside MCC-101 · ' : ''}[E] Close Standby Breaker P-101B`;
      proximityHint.dataset.action = 'start_pump';
    } else if (fanTripped) {
      proximityHint.textContent = `${near.inside ? 'Inside MCC-101 · ' : ''}[E] Reset E-102 Backup Fan Breaker`;
      proximityHint.dataset.action = 'reset_fan';
    } else {
      proximityHint.textContent = `${near.inside ? 'Inside MCC-101 Substation' : 'At MCC-101 Door'} · Breakers Normal · [E] Inspect`;
      proximityHint.dataset.action = 'inspect:MCC-101';
    }
  } else if (near.id === 'LAB-101') {
    proximityHint.textContent = `${near.inside ? 'Inside LAB-101 QC Lab' : 'At LAB-101 Door'} · Spec ${Math.round(sim.metrics.specQuality)}% · [E] Lab Report`;
    proximityHint.dataset.action = 'lab_report';
  } else if (near.kind === 'pump_lcs') {
    const running = near.pump === 'A' ? sim.equipment.pumpARunning : sim.equipment.pumpBRunning;
    proximityHint.textContent = `P-101${near.pump} Local Station · ${running ? 'RUNNING' : 'STOPPED'} · [E] ${running ? 'STOP' : 'START'} pump`;
    proximityHint.dataset.action = `pump_toggle:${near.pump}`;
  } else if (near.id === 'FV-101') {
    proximityHint.textContent = `FV-101 Crude Flow Control Valve · ${Math.round(sim.controls.feedValve)}% open · set from DCS [Tab]`;
    proximityHint.dataset.action = 'open_dcs';
  } else if (near.id === 'FT-101') {
    proximityHint.textContent = `FT-101 Flow Meter · FI-101 = ${sim.pvs.feedFlow.toFixed(1)} m³/h`;
    proximityHint.dataset.action = 'inspect:P-101';
  } else if (near.id === 'P-101' && !sim.equipment.pumpARunning && !sim.equipment.pumpBRunning) {
    proximityHint.textContent = '[E] Field Start: Standby Charge Pump P-101B';
    proximityHint.dataset.action = 'start_pump';
  } else if (near.id === 'E-102' && sim.equipment.condenserTripped && !sim.equipment.standbyFanReady) {
    proximityHint.textContent = '[E] Field Reset: Backup Condenser Fan E-102';
    proximityHint.dataset.action = 'reset_fan';
  } else {
    const pvSummary =
      near.id === 'F-101' ? `COT ${sim.pvs.cot.toFixed(1)} °C` :
      near.id === 'C-101' ? `${sim.pvs.colPressure.toFixed(2)} barg` :
      near.id === 'P-101' ? `${sim.pvs.feedFlow.toFixed(1)} m³/h` :
      near.id === 'E-102' ? `Fan ${sim.pvs.fanRpmPct.toFixed(0)}%` :
      near.id === 'FL-101' ? `Flare ${sim.pvs.flareLoad.toFixed(1)} t/h` :
      'Unit Ready';
    proximityHint.textContent = `Near ${near.id} (${pvSummary}) · [E] Inspect`;
    proximityHint.dataset.action = `inspect:${near.id}`;
  }
  proximityHint.classList.remove('hidden');
}

function triggerProximityAction() {
  if (proximityHint.classList.contains('hidden')) return;
  const act = proximityHint.dataset.action || '';
  if (act === 'open_dcs') openDcsComputer();
  else if (act === 'start_pump') { dispatchAction('start_pump'); renderHud(); }
  else if (act === 'reset_fan') { dispatchAction('reset_fan'); renderHud(); }
  else if (act.startsWith('pump_toggle:')) {
    const pid = act.split(':')[1];
    const running = pid === 'A' ? sim.equipment.pumpARunning : sim.equipment.pumpBRunning;
    sceneCtrl?.pressPumpButton(pid, running ? 'stop' : 'start');
    dispatchAction(running ? 'pump_stop' : 'pump_start', pid);
    renderHud();
  }
  else if (act === 'lab_report') {
    showInspector('LAB-101');
    inspDesc.textContent = `Live ASTM Cut Quality: ${Math.round(sim.metrics.specQuality)}% | Throughput: ${Math.round(sim.metrics.throughputBph)} bbl/h | Crude Slate Factor: ${sim.equipment.crudeHeaviness.toFixed(2)}× | Flare Header: ${sim.pvs.flareLoad.toFixed(2)} t/h.`;
  } else if (act.startsWith('inspect:')) showInspector(act.split(':')[1]);
}

  let lastAlarmHtml = '';
  let lastEventHtml = '';

function renderHud() {
  const pv = sim.pvs;
  const sc = SCENARIOS[sim.scenarioId];

  const sec = Math.floor(sim.time);
  const mm = String(Math.floor(sec / 60)).padStart(2, '0');
  const ss = String(sec % 60).padStart(2, '0');
  if (sc.durationSec > 0) {
    const rem = Math.max(0, sc.durationSec - sec);
    const rm = String(Math.floor(rem / 60)).padStart(2, '0');
    const rs = String(rem % 60).padStart(2, '0');
    shiftTimerEl.textContent = `T+ ${mm}:${ss} (-${rm}:${rs})`;
  } else {
    shiftTimerEl.textContent = `T+ ${mm}:${ss}`;
  }

  btnPause.textContent = paused ? 'Paused' : 'Run';
  btnPause.classList.toggle('active', !paused);
  btnSpeed.textContent = `${simSpeed}×`;
  btnSpeed.classList.toggle('active', simSpeed === 2);

  // Format 24h world clock (24h per 20 real minutes)
  const hFloat = ((sim.worldTimeHours % 24) + 24) % 24;
  const hh = String(Math.floor(hFloat)).padStart(2, '0');
  const mn = String(Math.floor((hFloat - Math.floor(hFloat)) * 60)).padStart(2, '0');
  const icon = hFloat >= 19.0 || hFloat < 5.8 ? '🌙' : hFloat >= 16.8 || hFloat < 7.2 ? '🌇' : '☀';
  btnTime.textContent = `${icon} ${hh}:${mn}`;
  btnTime.title = `Day ${sim.dayCount} · 24h cycle in 20 min · Click to advance +4h`;

  btnRandomFaults.textContent = `Upsets: ${sim.randomFaultsEnabled ? 'ON' : 'OFF'}`;
  btnRandomFaults.classList.toggle('active', sim.randomFaultsEnabled);

  const activeAlarms = sim.alarms.filter((a) => a.active);
  const hasCrit = activeAlarms.some((a) => a.severity === 'CRIT') || sim.outcome === 'trip_failure';
  const hasWarn = activeAlarms.length > 0;
  simStatusDot.classList.toggle('crit', hasCrit);
  simStatusDot.classList.toggle('warn', !hasCrit && hasWarn);

  topAlarmCountEl.textContent = String(activeAlarms.length);
  btnAlarmPill.classList.toggle('has-crit', hasCrit);
  btnAlarmPill.classList.toggle('has-warn', !hasCrit && hasWarn);

  const scoreColor =
    sim.metrics.shiftScore >= 80 ? 'var(--ok)' : sim.metrics.shiftScore >= 55 ? 'var(--warn)' : 'var(--crit)';
  topScoreValEl.textContent = String(sim.metrics.shiftScore);
  topScoreValEl.style.color = scoreColor;

  if (dcsOpen) {
    for (const def of KPI_DEFS) {
      const val = pv[def.key];
      kpiValueEls[def.key].textContent = def.fmt(val);
      const isCrit = def.crit(val);
      const isWarn = !isCrit && def.warn(val);
      kpiCardEls[def.key].classList.toggle('crit', isCrit);
      kpiCardEls[def.key].classList.toggle('warn', isWarn);
    }

    btnStandbyPump.disabled = sim.equipment.pumpBRunning || sim.equipment.esdActive || sim.outcome !== 'running';
    btnStandbyPump.textContent = sim.equipment.pumpBRunning ? 'P-101B Running' : 'Start Standby P-101B';

    btnBackupFan.disabled = !sim.equipment.condenserTripped || sim.equipment.standbyFanReady || sim.equipment.esdActive || sim.outcome !== 'running';
    btnBackupFan.textContent = sim.equipment.standbyFanReady ? 'E-102 Spinning Up...' : 'Engage Backup E-102 Fan';

    alarmCountEl.textContent = String(activeAlarms.length);
    const nextAlarmHtml = sim.alarms.length === 0
      ? '<div class="empty-msg">No active process alarms</div>'
      : sim.alarms
          .map((a) => `<div class="alarm-item ${a.severity === 'CRIT' ? 'crit' : ''} ${a.acked ? 'acked' : ''}">[${a.tag}] ${a.message}</div>`)
          .join('');
    if (nextAlarmHtml !== lastAlarmHtml) {
      lastAlarmHtml = nextAlarmHtml;
      alarmList.innerHTML = nextAlarmHtml;
    }

    scoreValEl.textContent = String(sim.metrics.shiftScore);
    scoreValEl.style.color = scoreColor;
    scoreSubEl.textContent = `· Safety ${Math.round(sim.metrics.safetyScore)}% · Spec ${Math.round(sim.metrics.specQuality)}% · ${Math.round(sim.metrics.throughputBph)} bbl/h`;

    const nextEventHtml = sim.eventLog
      .slice(0, 18)
      .map((ev) => `<div class="ev-${ev.level}">[${ev.time.toFixed(0)}s] ${ev.message}</div>`)
      .join('');
    if (nextEventHtml !== lastEventHtml) {
      lastEventHtml = nextEventHtml;
      eventLogEl.innerHTML = nextEventHtml;
    }

    updatePidStrip();
    syncSliders();
  }

  updateProximityPrompt();
}

// Event bindings
scenarioSelect.addEventListener('change', (e) => {
  if (coop.isConnected() && !coop.isHost()) {
    dispatchAction('reset', e.target.value);
  } else {
    switchScenario(e.target.value);
  }
});
btnPause.addEventListener('click', () => { paused = !paused; renderHud(); });
btnSpeed.addEventListener('click', () => { simSpeed = simSpeed === 1 ? 2 : 1; renderHud(); });
btnTime.addEventListener('click', () => {
  dispatchAction('jump_time', 4.0);
  renderHud();
});
btnRandomFaults.addEventListener('click', () => {
  dispatchAction('random_faults', !sim.randomFaultsEnabled);
  renderHud();
});
btnCoop.addEventListener('click', () => {
  coopOverlay.classList.toggle('hidden');
  syncMovementLock();
});
coopClose.addEventListener('click', () => {
  coopOverlay.classList.add('hidden');
  syncMovementLock();
});
btnCoopHost.addEventListener('click', async () => {
  await coop.join({
    name: coopNameInput.value.trim() || 'Operator',
    role: coopRoleSelect.value,
  });
  paused = false;
  modalOverlay.classList.add('hidden');
  syncMovementLock();
});
btnCoopJoin.addEventListener('click', async () => {
  const code = coopRoomInput.value.trim().toUpperCase();
  if (!code) return;
  await coop.join({
    room: code,
    name: coopNameInput.value.trim() || 'Operator',
    role: coopRoleSelect.value,
  });
  paused = false;
  modalOverlay.classList.add('hidden');
  syncMovementLock();
});
btnCoopLeave.addEventListener('click', () => coop.leave());
btnCoopCopy.addEventListener('click', async () => {
  const room = coop.getSession()?.room;
  if (!room) return;
  const shareUrl = `${window.location.origin}${window.location.pathname}?room=${room}`;
  try {
    await navigator.clipboard.writeText(shareUrl);
    btnCoopCopy.textContent = 'Copied!';
    setTimeout(() => { btnCoopCopy.textContent = 'Copy Join Link'; }, 1600);
  } catch {
    btnCoopCopy.textContent = shareUrl;
  }
});
btnCoopSend.addEventListener('click', () => {
  if (coop.sendChat(coopChatInput.value)) {
    coopChatInput.value = '';
  }
});
coopChatInput.addEventListener('keydown', (e) => {
  if (e.key === 'Enter') {
    e.preventDefault();
    btnCoopSend.click();
  }
});
btnLabels.addEventListener('click', () => {
  showLabels = !showLabels;
  labelsLayer.classList.toggle('hidden', !showLabels);
  btnLabels.classList.toggle('active', showLabels);
});
btnLabels.classList.toggle('active', showLabels);

btnSound.addEventListener('click', () => {
  soundEnabled = !soundEnabled;
  btnSound.textContent = soundEnabled ? 'Sound: On' : 'Sound: Off';
  btnSound.classList.toggle('active', soundEnabled);
});
btnBriefing.addEventListener('click', () => { paused = true; showBriefingModal(); renderHud(); });
btnReset.addEventListener('click', () => dispatchAction('reset', sim.scenarioId));

btnOpenDcs.addEventListener('click', () => (dcsOpen ? closeDcsComputer() : openDcsComputer()));
btnAlarmPill.addEventListener('click', () => openDcsComputer());
btnCloseDcs.addEventListener('click', () => closeDcsComputer());
proximityHint.addEventListener('click', () => triggerProximityAction());

btnEsd.addEventListener('click', () => {
  const now = performance.now();
  if (now < esdArmedUntil) {
    dispatchAction('esd');
    esdArmedUntil = 0;
    btnEsd.classList.remove('armed');
    btnEsd.textContent = 'ESD';
    renderHud();
  } else {
    esdArmedUntil = now + 4500;
    btnEsd.classList.add('armed');
    btnEsd.textContent = 'CONFIRM ESD?';
  }
});

btnStandbyPump.addEventListener('click', () => { dispatchAction('start_pump'); renderHud(); });
btnBackupFan.addEventListener('click', () => { dispatchAction('reset_fan'); renderHud(); });
btnAck.addEventListener('click', () => { dispatchAction('ack'); renderHud(); });

document.querySelectorAll('[data-fault]').forEach((btn) => {
  btn.addEventListener('click', () => {
    dispatchAction('fault', btn.dataset.fault);
    renderHud();
  });
});

document.querySelectorAll('[data-cam]').forEach((btn) => {
  btn.addEventListener('click', () => {
    sceneCtrl?.setPreset(btn.dataset.cam);
    updateCamButtons(false, btn.dataset.cam);
  });
});

btnWalk.addEventListener('click', () => {
  const on = sceneCtrl?.setEngineerMode(true) ?? true;
  updateCamButtons(on);
});

modalStart.addEventListener('click', () => {
  modalOverlay.classList.add('hidden');
  if (sim.outcome === 'running') paused = false;
  syncMovementLock();
  renderHud();
});
modalRetry.addEventListener('click', () => switchScenario(sim.scenarioId));

window.addEventListener('keydown', (e) => {
  if (e.target && (e.target.tagName === 'INPUT' || e.target.tagName === 'SELECT' || e.target.tagName === 'TEXTAREA')) return;
  if (e.code === 'Tab') {
    e.preventDefault();
    // In co-op: tap Tab = DCS computer, hold Tab = walkie-talkie push-to-talk
    if (comms.isActive() && coopOverlay.classList.contains('hidden')) {
      comms.tabDown(e.repeat);
      return;
    }
    if (!e.repeat) toggleDcs();
    return;
  }
  if (e.code === 'Enter' && comms.isActive() && !dcsOpen && coopOverlay.classList.contains('hidden')) {
    e.preventDefault();
    comms.startTyping();
    return;
  }
  if (e.code === 'Escape') {
    if (!coopOverlay.classList.contains('hidden')) {
      coopOverlay.classList.add('hidden');
      syncMovementLock();
      return;
    }
    if (dcsOpen) {
      closeDcsComputer();
      return;
    }
  }
  if (e.code === 'Space') { e.preventDefault(); paused = !paused; renderHud(); }
  if (e.code === 'KeyA') { dispatchAction('ack'); renderHud(); }
  if (dcsOpen || !coopOverlay.classList.contains('hidden')) return;

  if (e.code === 'KeyE') { triggerProximityAction(); }
  if (e.code === 'KeyV') {
    const on = sceneCtrl?.setEngineerMode(!sceneCtrl.getEngineerMode()) ?? true;
    updateCamButtons(on, on ? null : 'overview');
  }
  const camKeys = {
    Digit1: 'overview',
    Digit2: 'pumps',
    Digit3: 'furnace',
    Digit4: 'column',
    Digit5: 'condenser',
    Digit6: 'flare',
    Digit7: 'controlroom',
    Digit8: 'utility',
  };
  if (camKeys[e.code]) {
    document.querySelector(`[data-cam="${camKeys[e.code]}"]`)?.click();
  }
});

window.addEventListener('keyup', (e) => {
  if (e.code === 'Tab') {
    e.preventDefault();
    comms.tabUp();
  }
});

// Initialize default scenario & handle ?room=XXXX invite links
const urlRoom = new URLSearchParams(window.location.search).get('room');
switchScenario('live_plant');
updateCamButtons(true);
if (urlRoom) {
  coopRoomInput.value = urlRoom.toUpperCase();
  coopOverlay.classList.remove('hidden');
  syncMovementLock();
}

// Test hook, only with ?debug in the URL
if (new URLSearchParams(window.location.search).has('debug')) {
  window.__cdu = { sim, sceneCtrl, triggerProximityAction, coop, comms, fps: () => lastFps };
}

const remoteLabelEls = new Map();
let lastTime = performance.now();
let hudAccum = 0;

// Adaptive resolution: keep the frame rate smooth on slower PCs/laptops
const PR_MAX = Math.min(window.devicePixelRatio || 1, 1.25);
const PR_MIN = 0.6;
let pixelRatio = PR_MAX;
let fpsTime = 0;
let fpsFrames = 0;
let lastFps = 60;
function adaptQuality(dtReal) {
  if (!sceneCtrl || document.hidden) return;
  fpsTime += dtReal;
  fpsFrames += 1;
  if (fpsTime < 2) return;
  lastFps = fpsFrames / fpsTime;
  fpsTime = 0;
  fpsFrames = 0;
  let next = pixelRatio;
  // Below ~18 fps the browser is usually throttling a hidden/background window,
  // not the GPU struggling, so only scale down in the 18-40 fps band.
  if (lastFps >= 18 && lastFps < 40) next = Math.max(PR_MIN, pixelRatio - 0.15);
  else if (lastFps > 55) next = Math.min(PR_MAX, pixelRatio + 0.1);
  if (Math.abs(next - pixelRatio) > 0.001) {
    pixelRatio = next;
    sceneCtrl.setPixelRatio(pixelRatio);
  }
}
let dcsSkipAccum = 0;
let dcsFrame = 0;

function animate(now) {
  requestAnimationFrame(animate);
  const dtReal = Math.max(0, Math.min((now - lastTime) / 1000, 0.25));
  lastTime = now;

  if (esdArmedUntil > 0 && now >= esdArmedUntil) {
    esdArmedUntil = 0;
    btnEsd.classList.remove('armed');
    btnEsd.textContent = 'ESD';
  }

  const isClientOnly = coop.isConnected() && !coop.isHost();
  if (!paused && sim.outcome === 'running') {
    if (!isClientOnly) {
      stepSimulation(sim, dtReal * simSpeed);
    }
    trendSampleAccum += dtReal * simSpeed;
    if (trendSampleAccum >= 0.5) {
      trendSampleAccum = 0;
      trendHistory.push({
        cot: sim.pvs.cot,
        press: sim.pvs.colPressure,
        top: sim.pvs.topTemp,
        lvl: sim.pvs.bottomsLevel,
      });
      if (trendHistory.length > 160) trendHistory.shift();
      if (dcsOpen) renderTrends();
    }
  }

  if (sim.outcome !== 'running' && !outcomeShown) {
    outcomeShown = true;
    renderHud();
    showOutcomeModal();
  }

  hudAccum += dtReal;
  if (hudAccum >= 0.15) {
    hudAccum = 0;
    renderHud();
  }

  const pumpState = `${sim.equipment.pumpARunning ? 1 : 0}${sim.equipment.pumpBRunning ? 1 : 0}`;
  if (lastPumpState !== null && pumpState !== lastPumpState) {
    if (pumpState[0] !== lastPumpState[0]) playPumpSound(pumpState[0] === '1', pumpLoudness('A'));
    if (pumpState[1] !== lastPumpState[1]) playPumpSound(pumpState[1] === '1', pumpLoudness('B'));
  }
  lastPumpState = pumpState;
  updatePumpHum();

  alarmBeepCooldown -= dtReal;
  const unacked = sim.alarms.filter((a) => a.active && !a.acked);
  if (unacked.length > 0 && alarmBeepCooldown <= 0) {
    alarmBeepCooldown = 1.6;
    playAlarmTone(unacked.some((a) => a.severity === 'CRIT'));
  }

  adaptQuality(dtReal);

  if (sceneCtrl) {
    // While the DCS computer covers the screen, redraw the 3D plant at ~1/3 rate
    dcsFrame += 1;
    dcsSkipAccum += dtReal;
    if (dcsOpen && dcsFrame % 3 !== 0) return;
    const sceneDt = dcsSkipAccum;
    dcsSkipAccum = 0;
    sceneCtrl.update(sim, sceneDt, now / 1000);
    const projected = sceneCtrl.getProjectedLabels();
    comms.updateBubbles(projected, dcsOpen);
    if (showLabels && !dcsOpen) {
      const alarmTags = new Set(sim.alarms.filter((a) => a.active).map((a) => a.tag));
      const activeRemoteIds = new Set();
      for (const item of projected) {
        if (item.isRemote) {
          activeRemoteIds.add(item.id);
          let rel = remoteLabelEls.get(item.id);
          if (!rel) {
            rel = document.createElement('div');
            rel.className = 'tag-3d engineer';
            rel.style.borderColor = item.color || '#fb923c';
            labelsLayer.appendChild(rel);
            remoteLabelEls.set(item.id, rel);
          }
          rel.textContent = item.label;
          const inView = item.visible && item.x >= 24 && item.x <= window.innerWidth - 24 && item.y >= 60 && item.y <= window.innerHeight - 60;
          rel.classList.toggle('hidden', !inView);
          if (inView) {
            rel.style.transform = `translate3d(${item.x.toFixed(0)}px, ${item.y.toFixed(0)}px, 0) translate(-50%, -100%)`;
          }
          continue;
        }
        const el = labelEls[item.id];
        if (!el) continue;
        const inView = item.visible && item.x >= 24 && item.x <= window.innerWidth - 24 && item.y >= 60 && item.y <= window.innerHeight - 60;
        if (!inView) {
          el.classList.add('hidden');
        } else {
          el.classList.remove('hidden');
          el.style.transform = `translate3d(${item.x.toFixed(0)}px, ${item.y.toFixed(0)}px, 0) translate(-50%, -100%)`;
          const metaTags = EQUIPMENT_META[item.id]?.tags || [];
          const hasAlarm = metaTags.some((t) => alarmTags.has(t));
          el.classList.toggle('alarm', hasAlarm);
        }
      }
      for (const [rid, rel] of remoteLabelEls.entries()) {
        if (!activeRemoteIds.has(rid)) {
          rel.remove();
          remoteLabelEls.delete(rid);
        }
      }
    } else if (dcsOpen) {
      for (const el of Object.values(labelEls)) el.classList.add('hidden');
      for (const rel of remoteLabelEls.values()) rel.classList.add('hidden');
    }
  }
}

requestAnimationFrame(animate);
