/**
 * CDU Unit 11 — 3D plant game.
 *
 * The process is the CDU Unit 11 DCS simulator (web/dcs) running in this page through
 * cdubridge.js. The 3D world shows its live state; field actions (pump START/STOP,
 * MCC restarts, lab samples) send normal CDU commands; Q opens the real DCS pages.
 */
import { EQUIPMENT_META, FIELD_MOTORS } from './equipment.js';
import { createRefineryScene } from './scene.js';
import { HEATER_DRILL, DRILL_STEPS, HEATER_TRANSFER, heaterTransferTemperature, streamTemperature, surfaceTemperature } from './fieldwork.js';
import { createCoopClient } from './coop.js';
import { createCrewComms } from './crewchat.js';
import { createCduBridge } from './cdubridge.js';
import { createTaskPanel } from './taskpanel.js';
import { PUMP_STEPS, canUseHeaterPermit, shiftSummary, workAllowed } from './shiftwork.js';
import { createShiftPanel, handoverDetails } from './shiftpanel.js';
import { createPlantDocs } from './plantdocs.js';
import { GATE } from './site.js';
import {
  ROLES, ROLE_KEYS, SKIN_TONES, HAIR_STYLES, HAIR_COLORS, BUILDS, canSendDcs, canDoField, loadProfile, saveProfile,
} from './roles.js';

const $ = (id) => document.getElementById(id);
const IS_TOUCH = window.matchMedia('(pointer: coarse)').matches || 'ontouchstart' in window;
if (IS_TOUCH) document.body.classList.add('touch');

// DOM
const viewport = $('viewport');
const labelsLayer = $('labels-layer');
const scenarioSelect = $('scenario-select');
const scenarioSub = $('scenario-subtitle');
const shiftTimerEl = $('shift-timer');
const simStatusDot = $('sim-status-dot');
const topAlarmCountEl = $('top-alarm-count');
const topScoreValEl = $('top-score-val');
const btnAlarmPill = $('btn-alarm-pill');
const btnPause = $('btn-pause');
const btnSpeed = $('btn-speed');
const btnCoop = $('btn-coop');
const btnTime = $('btn-time');
const btnLabels = $('btn-labels');
const btnSound = $('btn-sound');
const btnBriefing = $('btn-briefing');
const btnReset = $('btn-reset');
const btnOpenDcs = $('btn-open-dcs');
const btnViewTablet = $('btn-view-tablet');
const btnStowTablet = $('btn-stow-tablet');
const btnCloseDcs = $('btn-close-dcs');
const btnWalk = $('btn-walk');
const dcsOverlay = $('dcs-overlay');
const dcsFrame = $('dcs-frame');
const dcsRoleEl = $('dcs-role');
const inspectorToast = $('inspector-toast');
const inspTitle = $('insp-title');
const inspDesc = $('insp-desc');
const inspLive = $('insp-live');
const inspTags = $('insp-tags');
const inspActions = $('insp-actions');
const proximityHint = $('proximity-hint');
const walkHint = $('walk-hint');
const plantAlertEl = $('plant-alert');
const modalOverlay = $('modal-overlay');
const modalTag = $('modal-tag');
const modalTitle = $('modal-title');
const modalBody = $('modal-body');
const modalList = $('modal-list');
const modalStart = $('modal-start');
const coopOverlay = $('coop-overlay');
const coopSetupView = $('coop-setup-view');
const coopActiveView = $('coop-active-view');
const coopNameInput = $('coop-name');
const coopRoomInput = $('coop-room-input');
const coopRoomBadge = $('coop-room-badge');
const coopRoleBadge = $('coop-role-badge');
const coopRosterEl = $('coop-roster');
const coopChatLogEl = $('coop-chat-log');

function escapeHtml(text) {
  return String(text ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
}
const fmt = (v, d = 1) => (v == null || !isFinite(v) ? '—' : Number(v).toFixed(d));

// ---------------------------------------------------------------------------
// App state
// ---------------------------------------------------------------------------
let worldHours = 8.0;            // 24 h plant day in 20 real minutes
const WORLD_HOURS_PER_SEC = 24 / 1200;
let showLabels = true;
let soundEnabled = false;
let dcsOpen = false;
let sceneCtrl = null;
let taskPanel = null;   // procedure & task panel (T)
const lastInspectAt = {};
let plantDocs = null;   // plant map (M), P&ID (P), PFD (O)
let comms = null;
let lastAlertShown = 0;
const profile = loadProfile();
const isSolo = () => !coop.isConnected();
const fieldAllowed = () => canDoField(profile.role, isSolo());
const shiftMenu = $('shift-menu');
const fieldNotice = $('field-notice');
const fieldReport = $('field-report');
const backpack = $('backpack');
const reducedMotionInput = $('reduced-motion');
reducedMotionInput.checked = matchMedia('(prefers-reduced-motion: reduce)').matches;
let drill = false;
let shiftId = '';
let previousHandover = null;
let stationUnit = null;
const heaterPermit = () => S()?.gp?.heaterPermit;
const heaterHeld = () => ['held', 'expired'].includes(heaterPermit()?.status);
const crewId = () => coop.getSession()?.callsign || 'SOLO';
const heaterPermitted = () => canUseHeaterPermit(heaterPermit(), crewId(), S()?.t ?? 0);
let fieldEvents = [];
let sampleRequest = null;
let selectedSample = null;
let lastBurnLabel = '';
let reportKind = null;

function newRequestId() {
  return Array.from(crypto.getRandomValues(new Uint8Array(16)), (byte) => byte.toString(16).padStart(2, '0')).join('');
}

function logField(message) {
  fieldEvents.push({ time: S()?.t ?? 0, message });
  if (fieldEvents.length > 150) fieldEvents.shift();
}

function setShiftMenu(open) {
  shiftMenu.classList.toggle('hidden', !open);
  $('btn-more').setAttribute('aria-expanded', String(open));
  if (open) sceneCtrl?.releaseMouseLook();
  syncMovementLock();
}

function resetFieldRun() {
  if (dcsOpen) closeDcs();
  if (backpack.open) backpack.close();
  fieldEvents = [];
  sampleRequest = null;
  selectedSample = null;
  lastBurnLabel = '';
  sceneCtrl?.resetFieldState();
  sceneCtrl?.resetEngineerPosition();
}

function startShift(value) {
  previousHandover = shiftSummary(S());
  resetFieldRun();
  drill = value === HEATER_DRILL;
  shiftId = newRequestId();
  bridge.startSession(drill ? 'steady:BACH HO' : value);
  setShiftMenu(false);
  if (drill) sceneCtrl?.setEngineerMode(true);
  showBriefingModal();
}

function shiftWorkContext() {
  const pose = sceneCtrl?.getEngineerPose();
  const near = sceneCtrl?.getNearbyEquipment();
  const field = sceneCtrl?.getFieldState();
  const available = sceneCtrl?.getEngineerMode() && field?.health > 0 && !pose?.vehicle?.driving && pose?.seat !== 'clinic-rest' && !sceneCtrl.getRescue().carry;
  return {
    role: dcsRole(), crewId: crewId(), solo: isSolo(), inPlant: available && pose.z < GATE.z,
    inControl: available && sceneCtrl.canUseDcs(),
    pump: available && near?.kind === 'pump_lcs' ? near.pump : null,
    atHeater: available && near?.id === 'heater-platform',
    harness: Boolean(field?.harness),
  };
}

function sendShiftWork(op, data = {}) {
  const context = shiftWorkContext();
  if (!workAllowed(op, context)) return;
  const callsign = coop.getSession()?.callsign;
  bridge.shiftWork(op, { ...data, unit: context.pump, fromControl: context.inControl && (context.solo || context.role === 'hse'), crewId: context.crewId, solo: context.solo, by: callsign ? `${callsign} ${profile.name}` : profile.name });
}

// ---------------------------------------------------------------------------
// Audio: alarm horn, pump motor start/stop, running hum
// ---------------------------------------------------------------------------
let audioCtx = null;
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

let alarmBeepCooldown = 0;
function playAlarmTone(isCrit) {
  if (!soundEnabled) return;
  const ctx = ensureAudio();
  if (!ctx) return;
  const osc = ctx.createOscillator();
  const gain = ctx.createGain();
  osc.type = isCrit ? 'sawtooth' : 'triangle';
  osc.frequency.value = isCrit ? 780 : 540;
  gain.gain.setValueAtTime(0.04, ctx.currentTime);
  gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.18);
  osc.connect(gain).connect(ctx.destination);
  osc.start();
  osc.stop(ctx.currentTime + 0.19);
}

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
  src.connect(lp).connect(g).connect(plantNoiseInput(ctx));
  src.start(when);
}

function playPumpSound(starting, loudness = 1) {
  const ctx = ensureAudio();
  if (!ctx) return;
  const t0 = ctx.currentTime + 0.02;
  const vol = 0.5 * loudness;
  noiseBurst(ctx, t0, 0.09, 0.9 * vol, 900);
  const out = ctx.createGain();
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.value = 900;
  lp.connect(out).connect(plantNoiseInput(ctx));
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

// ---- Fire, explosion and flare sounds (follow the DCS: incidents and flare load) ----
let noiseBuf = null;
function getNoise(ctx) {
  if (noiseBuf) return noiseBuf;
  const len = ctx.sampleRate * 2;
  noiseBuf = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0);
  let last = 0;
  for (let i = 0; i < len; i++) { last = (last + 0.04 * (Math.random() * 2 - 1)) / 1.04; d[i] = last * 3.5; }   // brown-ish noise
  return noiseBuf;
}
let plantNoise = null;
function plantNoiseInput(ctx) {
  if (!plantNoise) {
    const filter = ctx.createBiquadFilter();
    filter.type = 'highshelf';
    filter.frequency.value = 650;
    const room = ctx.createBiquadFilter();
    room.type = 'lowpass';
    room.frequency.value = 16000;
    const volume = ctx.createGain();
    filter.connect(room).connect(volume).connect(ctx.destination);
    plantNoise = { filter, room, volume, protected: false, indoors: false };
  }
  return plantNoise.filter;
}

function loopNoise(ctx, type, freq, q) {
  const src = ctx.createBufferSource();
  src.buffer = getNoise(ctx);
  src.loop = true;
  const f = ctx.createBiquadFilter();
  f.type = type;
  f.frequency.value = freq;
  if (q) f.Q.value = q;
  const g = ctx.createGain();
  g.gain.value = 0;
  src.connect(f).connect(g).connect(plantNoiseInput(ctx));
  src.start();
  return { g, f };
}
function playExplosion(dist) {
  const ctx = ensureAudio();
  if (!ctx) return;
  const vol = Math.max(0.18, 1 - dist / 160);
  const delay = Math.min(0.5, dist / 343);                 // sound travels ~343 m/s
  const t0 = ctx.currentTime + 0.02 + delay;
  const src = ctx.createBufferSource();
  src.buffer = getNoise(ctx);
  const lp = ctx.createBiquadFilter();
  lp.type = 'lowpass';
  lp.frequency.setValueAtTime(2400, t0);
  lp.frequency.exponentialRampToValueAtTime(140, t0 + 2.8);
  const g = ctx.createGain();
  g.gain.setValueAtTime(0.0001, t0);
  g.gain.exponentialRampToValueAtTime(1.4 * vol, t0 + 0.03);
  g.gain.exponentialRampToValueAtTime(0.0001, t0 + 4.2);
  src.connect(lp).connect(g).connect(plantNoiseInput(ctx));
  src.start(t0);
  src.stop(t0 + 4.3);
  const thump = ctx.createOscillator();
  thump.type = 'sine';
  thump.frequency.setValueAtTime(90, t0);
  thump.frequency.exponentialRampToValueAtTime(28, t0 + 1.2);
  const tg = ctx.createGain();
  tg.gain.setValueAtTime(0.0001, t0);
  tg.gain.exponentialRampToValueAtTime(0.9 * vol, t0 + 0.02);
  tg.gain.exponentialRampToValueAtTime(0.0001, t0 + 1.6);
  thump.connect(tg).connect(plantNoiseInput(ctx));
  thump.start(t0);
  thump.stop(t0 + 1.7);
}
let fireSnd = null;
let flareSnd = null;
let fanSnd = null;
const FLARE_GAIN = { 'PILOT ONLY': 0.012, 'SMALL FLARE': 0.05, FLARING: 0.14, 'HEAVY FLARING': 0.32, 'MAJOR FLARING': 0.6 };
function updateHazardSounds(v) {
  if (!audioCtx || audioCtx.state !== 'running' || !sceneCtrl || !v) return;
  if (!fireSnd) {
    fireSnd = { roar: loopNoise(audioCtx, 'lowpass', 520), crackle: loopNoise(audioCtx, 'bandpass', 2600, 1.4) };
    fanSnd = { air: loopNoise(audioCtx, 'bandpass', 300, 0.7), blade: loopNoise(audioCtx, 'bandpass', 950, 1.8) };
    flareSnd = { roar: loopNoise(audioCtx, 'bandpass', 380, 0.7), jet: loopNoise(audioCtx, 'bandpass', 1500, 2.0) };
  }
  const cam = sceneCtrl.getCameraPosition();
  const ep = sceneCtrl.getEngineerPosition();
  const listener = sceneCtrl.getEngineerMode() ? ep : cam;
  const near = (p) => Math.hypot(p.x - listener.x, p.z - listener.z);
  let fire = 0;
  for (const f of sceneCtrl.getFireSources()) fire = Math.max(fire, Math.min(1, f.level) * Math.max(0, 1 - near(f) / 90));
  const now = audioCtx.currentTime;
  fireSnd.roar.g.gain.setTargetAtTime(0.55 * fire, now, 0.25);
  fireSnd.crackle.g.gain.setTargetAtTime(0.12 * fire * (0.6 + 0.4 * Math.random()), now, 0.05);
  const tip = sceneCtrl.getFlareTip();
  const dFlare = near(tip);
  const lvl = FLARE_GAIN[v.flareLevel] ?? 0;
  const fanLevel = Math.max(
    v.fanPct / 100 * Math.max(0, 1 - near({ x: 21.8, z: -3.2 }) / 27),
    Number(v.S.eq.E1112) * Math.max(0, 1 - near({ x: 4, z: -14 }) / 22),
    Number(v.cwRunning) * Math.max(0, 1 - near({ x: 50, z: -27 }) / 25),
  );
  fanSnd.air.g.gain.setTargetAtTime(0.14 * fanLevel * fanLevel, now, 0.25);
  fanSnd.blade.g.gain.setTargetAtTime(0.045 * fanLevel, now, 0.25);
  const atten = Math.max(0, 1 - dFlare / 130) ** 1.3;
  flareSnd.roar.g.gain.setTargetAtTime(lvl * atten * (v.flareSmoking ? 1.15 : 1), now, 0.4);
  flareSnd.jet.g.gain.setTargetAtTime((v.flareSmoking ? 0.02 : 0.08) * lvl * atten, now, 0.4);   // steam-assist hiss
  for (const ex of sceneCtrl.consumeExplosions()) {
    const d = near(ex);
    playExplosion(d);
    const field = sceneCtrl.getFieldState?.();
    if (field && d < 70) field.shakeUntil = performance.now() / 1000 + 0.34 + 0.5 * (1 - d / 70);
    fieldToast(`💥 EXPLOSION — ${ex.where}. Evacuate upwind, account for all crew.`);
  }
}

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
    lp.connect(gain).connect(plantNoiseInput(audioCtx));
    osc.start();
    osc2.start();
    pumpHum = { gain };
  }
  const wearingEarmuffs = sceneCtrl.getEngineerMode() && sceneCtrl.getFieldState().earmuffs;
  const indoors = sceneCtrl.getEngineerMode() && Boolean(sceneCtrl.getActiveRoom());
  if (wearingEarmuffs !== plantNoise.protected || indoors !== plantNoise.indoors) {
    plantNoise.protected = wearingEarmuffs;
    plantNoise.indoors = indoors;
    const now = audioCtx.currentTime;
    plantNoise.filter.gain.setTargetAtTime(wearingEarmuffs ? -18 : 0, now, 0.1);
    plantNoise.room.frequency.setTargetAtTime(indoors ? 760 : 16000, now, 0.18);
    plantNoise.volume.gain.setTargetAtTime((wearingEarmuffs ? 0.45 : 1) * (indoors ? 0.32 : 1), now, 0.18);
  }
  const ep = sceneCtrl.getEngineerPosition();
  let level = 0;
  for (const p of sceneCtrl.getPumpPositions()) {
    const d = Math.hypot(ep.x - p.x, ep.z - p.z);
    level = Math.max(level, p.spin * Math.max(0, 1 - d / 18));
  }
  pumpHum.gain.gain.setTargetAtTime(0.05 * level * level, audioCtx.currentTime, 0.15);
}

function pumpLoudness(pumpId) {
  if (!sceneCtrl) return 1;
  const ep = sceneCtrl.getEngineerPosition();
  const p = sceneCtrl.getPumpPositions().find((q) => q.id === pumpId);
  if (!p) return 1;
  return Math.max(0.25, 1 - Math.hypot(ep.x - p.x, ep.z - p.z) / 40);
}

// ---------------------------------------------------------------------------
// CDU plant (your DCS simulator) + co-op
// ---------------------------------------------------------------------------
const bridge = await createCduBridge();
const CDU = bridge.CDU;
const S = () => bridge.getS();
CDU.heaterOccupants = () => {
  const here = sceneCtrl?.getEngineerPose();
  const session = coop.getSession();
  const elevated = p => p && p.y > 0.42 && p.x >= -4.85 && p.x <= 3.6 && p.z >= -1.45 && p.z <= 0.85;
  const others = (session?.players || []).filter(player => player.playerId !== session.playerId && elevated(player.pose));
  return [...others.map(player => player.callsign), ...(elevated(here) ? [crewId()] : [])];
};
/** Co-op: one shared live plant. Any crew member can return a frozen plant to RUN. */
function coopAllows(c) {
  if (isSolo() || !c || c.type !== 'freeze' || !c.on) return true;
  fieldToast('Freeze is off in co-op — the plant runs live for the whole crew.');
  return false;
}
const cmd = (c) => { if (coopAllows(c)) bridge.cmd(c); };

let isCoopClient = false;
let lastRosterKey = '';
let lastStatusKey = '';
const coop = createCoopClient({
  getPose: () => {
    const pose = sceneCtrl?.getEngineerPose() ?? { x: 4, z: 12, rotY: 3.14, moving: false };
    const field = sceneCtrl?.getFieldState();
    return { ...pose, health: field?.health ?? 100, harness: field?.harness ?? false,
      earmuffs: field?.earmuffs ?? false, attached: Boolean(field?.attached) };
  },
  onPulse: () => bridge.pulse(),
  getSimSnapshot: () => {
    const cdu = bridge.getHostState();
    return cdu ? { cdu, worldHours, drill, shiftId } : null;
  },
  onStateSync: (snap) => {
    if (!snap) return;
    if (typeof snap.worldHours === 'number') worldHours = snap.worldHours;
    if (typeof snap.shiftId === 'string' && shiftId !== snap.shiftId) {
      previousHandover = shiftSummary(S());
      resetFieldRun();
      shiftId = snap.shiftId;
    }
    drill = snap.drill === true;
    if (typeof snap.cdu === 'string') bridge.deliverState(snap.cdu);
  },
  onRemotePlayers: (players, selfId) => {
    sceneCtrl?.syncRemotePlayers(players, selfId);
    const before = sceneCtrl?.getRescue().recovery ?? 0;
    const self = (players ?? []).find((person) => person.playerId === selfId);
    sceneCtrl?.syncRescue(self);
    if (self?.recovery > before && self.pose?.activeRoom === 'CL-101') {
      lastBurnLabel = '';
      fieldToast('Treatment complete · Health restored');
      logField('Recovered at CL-101');
    }
    comms?.onPlayers(players, selfId);
    const rosterKey = (players || []).map((p) => `${p.playerId}|${p.name}|${p.role}|${p.isHost}|${p.pose?.health}|${p.pose?.harness}|${p.pose?.attached}|${p.pose?.earmuffs}`).join(',');
    if (rosterKey === lastRosterKey) return;
    lastRosterKey = rosterKey;
    bridge.setNames(Object.fromEntries((players || []).map((p) => [p.callsign, p.name])));
    coopRosterEl.innerHTML = (players || [])
      .map((p) => `<span class="crew-chip"><i class="crew-dot" style="background:${escapeHtml(p.color)}"></i>${escapeHtml(p.callsign)} · ${escapeHtml(p.name)}${p.isHost ? ' · Host' : ''}${p.pose?.attached ? ' · Clipped in' : p.pose?.harness ? ' · Harness' : ''}${p.pose?.earmuffs ? ' · Earmuffs' : ''}${p.pose?.health < 100 ? ` · Health ${p.pose.health}%` : ''}</span>`)
      .join('');
  },
  onHostActions: (actions) => {
    for (const act of actions) {
      if (act.type === 'cdu') bridge.deliverCmd(act.payload, act.from);
    }
  },
  onChatUpdate: (chat) => {
    coopChatLogEl.innerHTML = (chat || [])
      .map((m) => `<div class="${m.from === 'SYSTEM' ? 'ev-info' : 'ev-ok'}">[${escapeHtml(m.callsign)}] ${escapeHtml(m.from === 'SYSTEM' ? m.text : `${m.from}: ${m.text}`)}</div>`)
      .join('');
    coopChatLogEl.scrollTop = coopChatLogEl.scrollHeight;
    comms?.onChat(chat);
  },
  onVoiceClips: (clips) => comms?.onVoice(clips),
  onRtcSignals: (signal) => comms?.onRadioSignal(signal),
  onConnectionNotice: (message, room) => {
    const notice = $('coop-connection');
    notice.textContent = message;
    notice.classList.toggle('hidden', !message);
    if (room) coopRoomInput.value = room;
  },
  onProfileError: (msg) => {
    fieldToast(msg);
    const me = (coop.getSession()?.players || []).find((p) => p.playerId === coop.getSession()?.playerId);
    if (me?.roleKey && me.roleKey !== profile.role) { profile.role = me.roleKey; applyProfile(); }
  },
  onSiteCorrection: (correction) => {
    sceneCtrl?.correctSitePose(correction);
    fieldToast(correction.message);
  },
  onStatusChange: (status) => {
    const statusKey = `${status.connected}|${status.isHost}|${status.room}|${status.players.length}|${status.callsign}`;
    if (statusKey === lastStatusKey) return;
    lastStatusKey = statusKey;
    comms?.onStatus(status);
    isCoopClient = status.connected && !status.isHost;
    bridge.setRole(status.connected ? (status.isHost ? 'host' : 'op') : 'solo');
    document.body.classList.toggle('coop-on', status.connected);
    document.body.classList.toggle('coop-client', isCoopClient);
    if (status.connected) {
      btnCoop.textContent = `Crew ${status.room} · ${status.players.length}`;
      btnCoop.classList.add('active');
      coopSetupView.classList.add('hidden');
      coopActiveView.classList.remove('hidden');
      coopRoomBadge.textContent = status.room;
      coopRoleBadge.textContent = status.isHost ? `${status.callsign} · Host` : `${status.callsign} · Crew`;
    } else {
      btnCoop.textContent = 'Crew radio';
      btnCoop.classList.remove('active');
      coopSetupView.classList.remove('hidden');
      coopActiveView.classList.add('hidden');
    }
  },
});
bridge.attachCoop(coop);
function dcsRole() {
  const session = coop.getSession();
  return session?.players.find((player) => player.playerId === session.playerId)?.roleKey ?? profile.role;
}
bridge.setRoleFilter((c) => {
  if (dcsFrame.dataset.mode === 'tablet') return false;
  if (c?.type === 'spot' && c.src === 'LAB-101') return true;
  if (['fieldValve', 'motor'].includes(c?.type) && String(c.src).startsWith('FIELD')) return true;
  if (!dcsOpen || !sceneCtrl?.canUseDcs()) return false;
  if (!coopAllows(c)) return false;
  if (c && c.type === 'freeze' && !c.on) return true;   // anyone may put the plant back to RUN
  const role = dcsRole();
  const ok = canSendDcs(role, c, isSolo());
  if (!ok) fieldToast(`${ROLES[role].label}: the DCS is view-only for your role — ask a board operator or engineer.`);
  return ok;
});

// ---------------------------------------------------------------------------
// DCS overlay (iframe with your DCS pages)
// ---------------------------------------------------------------------------
function syncMovementLock() {
  const modalVisible = !modalOverlay.classList.contains('hidden');
  const coopVisible = !coopOverlay.classList.contains('hidden') || !$('crew-overlay').classList.contains('hidden');
  const typing = comms?.isTyping() ?? false;
  sceneCtrl?.setMovementEnabled(!dcsOpen && !modalVisible && !coopVisible && !typing && !fieldReport.open && !backpack.open && shiftMenu.classList.contains('hidden'));
}

function openDcsFromField(page, target) {
  if (!sceneCtrl?.canUseDcs()) return openDcs(page);
  const open = () => openDcs(page);
  if (!sceneCtrl?.playInteraction('terminal', target, open)) open();
}

function openDcs(page = 'index', mode = 'console') {
  if (mode === 'console' && !sceneCtrl?.canUseDcs()) {
    fieldToast('DCS access requires an operator inside CR-101');
    return;
  }
  setShiftMenu(false);
  dcsOpen = true;
  sceneCtrl?.releaseMouseLook();
  document.body.classList.add('dcs-open');
  const url = bridge.dcsUrl(page);
  const changeMode = dcsFrame.dataset.mode !== mode;
  dcsFrame.dataset.mode = mode;
  if (changeMode || !dcsFrame.src.endsWith(url)) dcsFrame.src = url;
  dcsOverlay.classList.remove('hidden');
  btnOpenDcs.classList.toggle('active', mode === 'console');
  btnViewTablet.classList.toggle('active', mode === 'tablet');
  walkHint.classList.add('hidden');
  $('dcs-title').textContent = mode === 'tablet' ? 'HANDHELD TABLET · CDU UNIT 11' : 'CR-101 · DCS-01 — CDU UNIT 11';
  const r = ROLES[dcsRole()];
  dcsRoleEl.textContent = mode === 'tablet' ? 'READ ONLY' :
    isSolo() ? '' : `${r.short}${r.dcs ? '' : ' · VIEW ONLY'}${isCoopClient ? ' · host runs the plant' : ''}`;
  syncMovementLock();
  setTimeout(() => dcsFrame.focus(), 50);
}

function closeDcs() {
  dcsOpen = false;
  document.body.classList.remove('dcs-open');
  dcsOverlay.classList.add('hidden');
  btnOpenDcs.classList.remove('active');
  btnViewTablet.classList.remove('active');
  dcsFrame.src = 'about:blank';   // unload: saves CPU/GPU, especially on phones
  delete dcsFrame.dataset.mode;
  walkHint.classList.toggle('hidden', IS_TOUCH || !(sceneCtrl?.getEngineerMode() ?? false));
  syncMovementLock();
  window.focus();
}

function openTablet(page = 'index') {
  if (backpack.open || fieldReport.open || !modalOverlay.classList.contains('hidden') ||
      !coopOverlay.classList.contains('hidden') || !$('crew-overlay').classList.contains('hidden')) return;
  if (!sceneCtrl?.canHoldTablet()) {
    fieldToast('Stop and free your hands to use the tablet');
  } else if (sceneCtrl.isTabletStowed()) {
    fieldToast('Draw your tablet first [Z]');
  } else {
    openDcs(page, 'tablet');
  }
}

function openDcsAccess(page = 'index') {
  if (sceneCtrl?.canUseDcs()) openDcs(page);
  else openTablet(page);
}

const toggleDcs = () => (dcsOpen ? closeDcs() : openDcsAccess());

function updateTabletButtons() {
  const stowed = sceneCtrl?.isTabletStowed() ?? false;
  const unavailable = !sceneCtrl?.canHoldTablet();
  btnViewTablet.disabled = unavailable || stowed;
  btnStowTablet.disabled = unavailable;
  btnStowTablet.setAttribute('aria-pressed', String(stowed));
  $('tablet-stow-label').textContent = stowed ? 'Draw tablet' : 'Stow tablet';
}

function toggleTablet() {
  if (dcsOpen || backpack.open || fieldReport.open || !modalOverlay.classList.contains('hidden') ||
      !coopOverlay.classList.contains('hidden') || !$('crew-overlay').classList.contains('hidden')) return;
  if (!sceneCtrl?.toggleTablet()) return;
  updateTabletButtons();
  coop.pushPose();
}

function refreshBackpack() {
  const pack = sceneCtrl.getBackpack();
  const atLocker = sceneCtrl.atOwnLocker();
  const field = sceneCtrl.getFieldState();
  $('backpack-room').textContent = 'Assigned room · ' + sceneCtrl.getRoomAssignment();
  $('backpack-help').textContent = atLocker ? 'Pack your staff ID before heading to the gate.' : 'Pack or store items at your assigned hostel locker.';
  $('pack-id-status').textContent = pack.id ? 'Staff ID · Packed' : 'Staff ID · In locker';
  $('pack-water-status').textContent = pack.water ? 'Water flask · Packed' : 'Water flask · At locker';
  $('pack-id').textContent = pack.id ? 'Store ID' : 'Pack ID';
  $('pack-id').disabled = !atLocker;
  $('pack-water').textContent = pack.water ? (atLocker ? 'Store flask' : 'Drink water') : 'Pack water';
  $('pack-water').disabled = !atLocker && !pack.water;
  const ppe = [field.harness && 'Harness', field.earmuffs && 'Earmuffs'].filter(Boolean);
  $('backpack-ppe').textContent = ppe.length ? 'Worn PPE · ' + ppe.join(' · ') : '';
  $('hostel-decor').classList.toggle('hidden', !atLocker);
  const style = sceneCtrl.getRoomStyle();
  $('hostel-wall').value = style.wall;
  $('hostel-floor').value = style.floor;
  $('hostel-lamp').checked = style.desk;
}

function openBackpack() {
  if (!sceneCtrl || sceneCtrl.getFieldState().health <= 0 || sceneCtrl.isDriving() ||
      dcsOpen || fieldReport.open || !modalOverlay.classList.contains('hidden') ||
      !coopOverlay.classList.contains('hidden') || !$('crew-overlay').classList.contains('hidden')) return;
  setShiftMenu(false);
  $('hostel-save').textContent = '';
  refreshBackpack();
  if (!backpack.open) backpack.showModal();
  sceneCtrl.releaseMouseLook();
  syncMovementLock();
}

window.addEventListener('message', (e) => {
  if (e.origin !== location.origin || !e.data || e.data.type !== 'cdu-key') return;
  const { kind, code } = e.data;
  if (code === 'Tab') {
    if (!comms?.isActive()) return;
    if (kind === 'keydown') comms.tabDown(false);
    else comms.tabUp();
  } else if (kind === 'keydown' && (code === 'KeyQ' || code === 'Escape')) {
    closeDcs();
  }
});

// ---------------------------------------------------------------------------
// 3D scene
// ---------------------------------------------------------------------------
function updateCamButtons(engineerActive, presetName = null) {
  btnWalk.classList.toggle('active', engineerActive);
  walkHint.classList.toggle('hidden', IS_TOUCH || !engineerActive || dcsOpen);
  document.querySelectorAll('[data-cam]').forEach((b) => {
    b.classList.toggle('active', !engineerActive && b.dataset.cam === presetName);
  });
}

try {
  sceneCtrl = createRefineryScene(viewport, {
    onSelectEquipment: (id, target) => {
      if (id !== 'DCS-01') sceneCtrl?.playInteraction('inspect', target);
      showInspector(id);
    },
    onSelectPipe: (pipe) => showPipeInspector(pipe),
    onOpenComputer: (target) => openDcsFromField('index', target),
    onOpenTablet: () => openTablet(),
    onEngineerModeChange: (active) => updateCamButtons(active),
    onMouseLookChange: (on) => {
      $('crosshair').classList.toggle('hidden', !on);
      $('look-hint').classList.toggle('hidden', !on);
      walkHint.classList.toggle('hidden', on || IS_TOUCH || dcsOpen);
    },
    isWorkStopped: heaterHeld,
    isHeaterPermitted: heaterPermitted,
    reducedMotion: () => reducedMotionInput.checked,
    onBurn: (source, health) => {
      lastBurnLabel = health ? `Burn · ${source}` : `Downed · ${source}`;
      if (!health && dcsOpen) closeDcs();
      logField(`Burn · ${source} · Health ${health}%`);
    },
    mobile: IS_TOUCH,
  });
  sceneCtrl.setLocalLook(profile.role, profile.look);
  const crewName = () => coop.getSession()?.callsign ? `${coop.getSession().callsign} ${profile.name}` : profile.name;
  taskPanel = createTaskPanel({
    bridge, sceneCtrl, getRole: () => profile.role, getName: crewName, isSolo,
    toast: (t) => fieldToast(t), sendChat: (t) => { if (coop.isConnected()) coop.sendChat(t); },
    equipmentIds: Object.keys(EQUIPMENT_META).filter((k) => !['OP-01', 'DCS-01'].includes(k)),
  });
  // read by the DCS Procedure page (dcs/procedure.html) inside the DCS iframe: valve tags and the crew on shift
  window.CDU_GAME = {
    valveLabel: (k) => bridge.valveLabel(k),
    solo: isSolo,
    crew: () => {
      const me = { name: crewName(), roleKey: profile.role, me: true };
      const s = coop.getSession();
      if (!s) return [me];
      return [me, ...(s.players || []).filter((p) => p.playerId !== s.playerId)
        .map((p) => ({ name: `${p.callsign || ''} ${p.name}`.trim(), roleKey: p.roleKey }))];
    },
  };
  plantDocs = createPlantDocs({
    bridge, sceneCtrl, equipment: EQUIPMENT_META,
    getPlayers: () => { const s = coop.getSession(); return s ? (s.players || []).filter((p) => p.playerId !== s.playerId) : []; },
  });
} catch (err) {
  console.error('3D scene init failed:', err);
  $('cdn-banner').classList.remove('hidden');
}

comms = createCrewComms({
  coop,
  getScene: () => sceneCtrl,
  ensureAudio,
  labelsLayer,
  onTypingChange: () => syncMovementLock(),
});

// ---------------------------------------------------------------------------
// Session picker, briefing
// ---------------------------------------------------------------------------
for (const opt of bridge.sessionOptions()) {
  const o = document.createElement('option');
  o.value = opt.value;
  o.textContent = opt.label;
  scenarioSelect.appendChild(o);
}
const heaterOption = new Option('Drill: H-1101 heater inspection', HEATER_DRILL);
scenarioSelect.appendChild(heaterOption);
scenarioSelect.addEventListener('change', () => startShift(scenarioSelect.value));

function showBriefingModal() {
  const s = S();
  modalTag.textContent = 'SHIFT BRIEFING';
  modalTitle.textContent = drill ? 'H-1101 heater inspection' : s?.session?.title || 'CDU Unit 11 — normal operation';
  modalBody.textContent = drill ? 'Verify the heater access route and inspect the first platform. A lab sample closes the round.' : s?.session?.brief || 'Unit lined out at design charge. Walk the plant, check the field equipment and keep the products on spec from the DCS.';
  const steps = s?.proc ? [...(CDU.PROCS[s.proc.id]?.steps || [])] : [];
  if (s?.session?.mode === 'startup') steps.splice(1, 0, ['FIELD: trace the crude line and open the block valves (tank outlet, P-6001 suction + discharge, FV-092 isolations) — the DCS cannot start P-6001 before this']);
  const items = steps.length
    ? steps.slice(0, 6).map((st, i) => `${i + 1}. ${st[0]}`).concat(steps.length > 6 ? [`… ${steps.length - 6} more steps — follow the step tracker in the DCS`] : [])
    : [
      'Walk the plant (WASD or the on-screen stick) and inspect equipment with E',
      'Pack your staff ID at your hostel locker, then present it at the security gate.',
      'Use the CR-101 console or press Q once inside the control room.',
      'Open Shift work & permits from CR-101 to start the pump exercise.',
      'Restart tripped motors from the MCC-101 substation, check samples in LAB-101',
    ];
  const watch = s?.gp?.watch;
  const snapshot = watch?.previous ?? previousHandover;
  const outgoing = snapshot ? `<details><summary>Outgoing watch at ${CDU.fmtT(snapshot.t)}</summary>${handoverDetails(snapshot)}
    ${snapshot.events?.length ? '<ul>' + snapshot.events.map(event => '<li>' + escapeHtml(event.msg) + '</li>').join('') + '</ul>' : ''}</details>` : '';
  $('shift-handover').innerHTML = `<strong>Watch ${watch?.number ?? 1} · Current plant state</strong>${handoverDetails(shiftSummary(s))}${outgoing}`;
  modalList.innerHTML = (drill ? DRILL_STEPS : items).map((o) => `<li>${escapeHtml(o)}</li>`).join('');
  modalOverlay.classList.remove('hidden');
  syncMovementLock();
}
modalStart.addEventListener('click', () => {
  modalOverlay.classList.add('hidden');
  syncMovementLock();
});

// ---------------------------------------------------------------------------
// Inspector & 3D tags
// ---------------------------------------------------------------------------
function liveSummary(id) {
  const s = S();
  if (!s) return '';
  const p = s.p;
  const c = (t) => s.ctl[t];
  switch (id) {
    case 'TK-6001': return `Bach Ho in charge ${fmt(p.xBH * 100, 0)} % (HIC-002) · feed from tankage ${fmt(p.Fin, 0)} t/h`;
    case 'P-6001': {
      const unit = s.fv?.duty || 'A';
      const reading = CDU.pumpReadings(s, unit);
      return `P-6001${unit} ${reading.running ? 'RUNNING' : 'STOPPED'} · PI-6001D ${fmt(reading.discharge)} bar(g) · charge FIC-069 ${fmt(p.F, 0)} t/h`;
    }
    case 'D-1101': return `Desalter PIC-011 ${fmt(p.Pd, 2)} kg/cm²g · ${fmt(p.Tdes, 0)} °C · D-01 ${fmt(p.L1, 0)} % · D-02 ${fmt(p.L2, 0)} % · salt ${fmt(p.salt, 2)} ppm · TR ${s.eq.XFMR ? 'ON' : 'OFF'}`;
    case 'P-1101': return `P-1101 ${s.eq.P1101 ? 'RUNNING' : 'STOPPED'} · P-1118 ${s.eq.P1118 ? 'ON' : 'OFF'} · P-1119 ${s.eq.P1119 ? 'ON' : 'OFF'} · charge ${fmt(p.F, 0)} t/h`;
    case 'T-1102': return `Kero T-1102 ${fmt(p.Lk, 0)} % · LGO T-1103 ${fmt(p.Ll, 0)} % · HGO T-1104 ${fmt(p.Lh, 0)} % · kero ${fmt(p.Fkero, 0)} t/h · LGO ${fmt(p.Flgo, 0)} t/h`;
    case 'P-1102': return ['P1102', 'P1103', 'P1104', 'P1105', 'P1106', 'P1107', 'P1112', 'P1113', 'P1122'].map((k) => `${CDU.EQ[k].tag} ${s.eq[k] ? 'ON' : 'off'}`).join(' · ');
    case 'E-1112': return `Fans ${s.eq.E1112 ? 'RUNNING' : 'STOPPED'} · top PA duty ${fmt(p.Qtpa, 1)} MW · T-1101 top ${fmt(p.Ttop, 1)} °C`;
    case 'T-1107': return `Bottom TIC-060 ${fmt(p.Tst, 0)} °C · top ${fmt(p.Ttst, 0)} °C · D-1104 ${fmt(p.P1104, 2)} kg/cm²g · LPG ${fmt(p.Flpg, 1)} t/h`;
    case 'T-1105': return `Dryer vacuum PIC-049 ${fmt(p.Pdry, 2)} kg/cm²g · ejectors ${s.eq.EJ ? 'ON' : 'OFF'} · LGO ${fmt(p.Flgo, 0)} t/h · HGO ${fmt(p.Fhgo, 0)} t/h`;
    case 'A-1102': return `Ejectors ${s.eq.EJ ? 'ON' : 'OFF'} · dryer vacuum PIC-049 ${fmt(p.Pdry, 2)} kg/cm²g`;
    case 'E-1114': return `Kero product ${fmt(p.Fkero, 0)} t/h at ${fmt(p.Tkero, 0)} °C`;
    case 'E-1101': return `Cold train out ${fmt(p.Tcold, 0)} °C · desalter ${fmt(p.Tdes, 0)} °C · hot train out ${fmt(p.Thot, 0)} °C`;
    case 'H-1101': return `COT TIC-066 ${fmt(heaterTransferTemperature(p))} °C (SP ${fmt(c('TIC-066').sp)}) · skin ${fmt(p.skinMax, 0)} °C · O₂ ${fmt(p.O2)} % · burners ${s.eq.BURN ? 'ON' : 'OFF'}`;
    case HEATER_TRANSFER: return `Stream TIC-066 ${fmt(heaterTransferTemperature(p))} °C · H-1101 outlet to T-1101 feed`;
    case 'T-1101': return `Feed line ${fmt(heaterTransferTemperature(p))} °C · top TIC-076 ${fmt(p.Ttop)} °C · top ${fmt(p.Ptop, 2)} kg/cm²g · bottoms LIC-007 ${fmt(p.Lbot, 0)} % · overflash ${fmt(p.OF)} %`;
    case 'E-1111': return `Fans ${s.eq.E1111 ? (s.fail.e1111Half ? 'HALF (one bay tripped)' : 'RUNNING') : 'STOPPED'} · D-1103 ${fmt(p.P1103, 2)} kg/cm²g`;
    case 'D-1103': return `Naphtha LIC-038 ${fmt(p.L1103, 0)} % · water boot LIC-040 ${fmt(p.Lw, 0)} % · PIC-064 ${fmt(p.P1103, 2)} kg/cm²g`;
    case 'P-1110': return `P-1110 ${s.eq.P1110 ? 'RUNNING' : 'STOPPED'} · stabilizer feed ${fmt(p.Fsf, 0)} t/h`;
    case 'E-1110': return `Kero stripper T-1102 level ${fmt(p.Lk, 0)} % · kero ${fmt(p.Fkero, 0)} t/h`;
    case 'E-1120': return `Residue to storage TIC-111 ${fmt(p.TresSto, 0)} °C · residue ${fmt(p.FresProd, 0)} t/h`;
    case 'FL-901': return `Flare load ${fmt(p.flare || 0.5)} t/h · KO drum ${fmt(p.koLvl || 0, 0)} %`;
    case 'CT-101': return `Cooling water supply ${fmt(p.cwS, 0)} °C`;
    case 'B-101': return `LP ${fmt(p.lpP)} · MP ${fmt(p.mpP)} · HP ${fmt(p.hpP)} kg/cm²g`;
    case 'LAB-101': return 'Spot samples and results are available at the analyzer bench.';
    default: return '';
  }
}

const SAMPLE_TESTS = ['C5', 'C4N', 'KFL', 'FRZ', 'SMK', 'GNK', 'LFL', 'POUR', 'GKL', 'OLH', 'CCR', 'R360'];

const shiftPanel = createShiftPanel({
  CDU, getState: S, getContext: shiftWorkContext, sendWork: sendShiftWork,
  openTrend: (fromField) => {
    fieldReport.close();
    if (fromField) openTablet('trends#chargepump');
    else if (sceneCtrl.canUseDcs()) openDcs('trends#chargepump');
  },
  openBriefing: () => { fieldReport.close(); showBriefingModal(); },
  operatePump: () => {
    const near = sceneCtrl.getNearbyEquipment();
    if (near?.kind !== 'pump_lcs' || near.pump !== stationUnit || !fieldAllowed()) return;
    fieldReport.close();
    operateLocalPump(near.pump, near.target);
  },
});

function showFieldReport(kind) {
  reportKind = kind;
  shiftPanel.reset();
  setShiftMenu(false);
  sceneCtrl?.releaseMouseLook();
  if (!fieldReport.open) fieldReport.showModal();
  renderFieldReport();
  syncMovementLock();
}

function debriefEntries() {
  const s = S();
  const unique = new Map();
  for (const { t, src, msg } of [...(s?.gp?.shiftEvents || []), ...(s?.journal || [])]) {
    unique.set(`${t}:${src}:${msg}`, { time: t, message: `${src} · ${msg}` });
  }
  return [...unique.values(), ...fieldEvents].sort((a, b) => a.time - b.time);
}

function renderFieldReport() {
  if (!fieldReport.open) return;
  const title = $('field-report-title');
  const body = $('field-report-body');
  $('export-debrief').classList.toggle('hidden', reportKind !== 'debrief');
  if (reportKind === 'work' || reportKind === 'pump') {
    title.textContent = reportKind === 'work' ? 'Shift work' : 'Crude charge pump local station';
    shiftPanel.render(body, reportKind === 'pump' ? stationUnit : null);
    return;
  }
  if (reportKind === 'debrief') {
    title.textContent = 'Shift debrief';
    const entries = debriefEntries();
    body.innerHTML = handoverDetails(shiftSummary(S())) + (entries.length ? `<h3>Shift timeline</h3><ol>${entries.map(({ time, message }) =>
      `<li><time>${CDU.fmtT(time)}</time> · ${escapeHtml(message)}</li>`).join('')}</ol>` : '<p>No shift events yet.</p>');
    return;
  }
  title.textContent = 'LAB-101 · Spot sample';
  const s = S();
  const sample = (s?.lab ?? []).find((record) => record.no === selectedSample);
  if (!sample || (sampleRequest && sample.requestId !== sampleRequest.requestId)) {
    body.textContent = sampleRequest ? 'Requesting sample…' : 'This sample is no longer in the field log. Check DCS Quality for the current records.';
    return;
  }
  const ready = s.t >= sample.due;
  const meta = `<p>Sample #${sample.no} · Collected ${CDU.fmtT(sample.t)} · ${escapeHtml(sample.grade)}</p>`;
  if (!ready) {
    body.innerHTML = meta + `<p>Pending · Due at ${CDU.fmtT(sample.due)} simulation time</p>`;
    return;
  }
  const specs = CDU.GRADES[sample.grade]?.spec ?? {};
  const tests = SAMPLE_TESTS.map((key) => {
    const property = CDU.PROPS[key], value = sample.props[key], spec = specs[key];
    const failed = spec && value != null && (value < spec[0] || value > spec[1]);
    const verdict = value == null ? 'Unavailable' : failed ? 'Off spec' : spec ? 'In spec' : '—';
    return { property, value, spec, failed, verdict };
  }).sort((a, b) => Number(Boolean(b.failed)) - Number(Boolean(a.failed)));
  body.innerHTML = meta + '<table><thead><tr><th>Test</th><th>Result</th><th>Spec</th><th>Status</th></tr></thead><tbody>' +
    tests.map(({ property, value, spec, failed, verdict }) =>
      `<tr${failed ? ' class="off-spec"' : ''}><td>${escapeHtml(property.label)}</td><td>${fmt(value, property.dec)}</td><td>${spec ? spec.join(' to ') : '—'}</td><td>${verdict}</td></tr>`).join('') +
    '</tbody></table><button class="btn" id="sample-quality">Open DCS Quality</button>';
  $('sample-quality').onclick = () => { fieldReport.close(); openDcsAccess('quality'); };
  if (!sampleRequest && sceneCtrl?.getNearbyEquipment()?.id === 'sample-bench') {
    const newSample = document.createElement('button');
    newSample.className = 'btn';
    newSample.textContent = 'Take another sample';
    newSample.onclick = () => { fieldReport.close(); collectSample(); };
    body.append(' ', newSample);
  }
}

function collectSample() {
  if (sampleRequest) return;
  sceneCtrl?.playInteraction('sample', sceneCtrl.getNearbyEquipment()?.target);
  const requestId = newRequestId();
  sampleRequest = { requestId, requestedAt: performance.now() };
  cmd({ type: 'spot', sampleRequest: requestId, src: 'LAB-101' });
  fieldToast('Spot sample requested');
}

function updateSample(s) {
  if (!sampleRequest) return;
  const sample = (s.lab ?? []).find((record) => record.requestId === sampleRequest.requestId);
  if (!sample) {
    if (performance.now() - sampleRequest.requestedAt > 10000) {
      sampleRequest = null;
      fieldToast('Sample request was not confirmed. Try again at the bench.');
    }
    return;
  }
  if (selectedSample !== sample.no) {
    selectedSample = sample.no;
    fieldToast(`Sample #${sample.no} collected · Pending`);
    sceneCtrl?.signalSample();
    logField(`Sample #${sample.no} collected at LAB-101`);
    const field = sceneCtrl?.getFieldState();
    if (drill && field?.step === 4) field.step = DRILL_STEPS.length;
  }
  if (s.t >= sample.due) {
    fieldToast(`Sample #${sample.no} ready · Review at the bench or in DCS Quality`);
    logField(`Sample #${sample.no} ready`);
    sampleRequest = null;
  }
}

function updateFieldHud() {
  const field = sceneCtrl?.getFieldState();
  if (!field) return;
  const walking = sceneCtrl.getEngineerMode();
  $('btn-exit-car').classList.toggle('hidden', !sceneCtrl.isDriving());
  const crouched = sceneCtrl.isCrouched();
  if (IS_TOUCH) {
    const crouchButton = $('tb-crouch');
    const pressed = String(crouched);
    if (crouchButton.getAttribute('aria-pressed') !== pressed) {
      crouchButton.setAttribute('aria-pressed', pressed);
      crouchButton.classList.toggle('active', crouched);
    }
  }
  $('field-status').classList.toggle('hidden', !walking && field.health > 0);
  $('health-bar').value = Math.ceil(field.health);
  $('stamina-bar').value = Math.ceil(field.stamina);
  const rescue = sceneCtrl.getRescue();
  const condition = field.health === 0
    ? (rescue.carrier ? 'Being carried to CL-101' : isSolo() ? 'Downed · Restart the shift in solo play' : 'Downed · Wait for a teammate')
    : rescue.carry ? 'Carrying teammate · Take them to CL-101' : field.heat >= 2 ? `${lastBurnLabel ? lastBurnLabel + ' · ' : 'Hot surface · '}Step back` :
    field.heat === 1 ? 'Hot surface nearby' :
      lastBurnLabel || [
        field.attached ? 'Lifeline attached' : crouched ? 'Crouched' : field.harness ? 'Harness equipped' : '',
        field.earmuffs ? 'Earmuffs equipped' : '',
      ].filter(Boolean).join(' · ');
  if ($('field-condition').textContent !== condition) $('field-condition').textContent = condition;
  if (drill && field.step === 0 && field.harness && heaterPermitted()) field.step = 1;
  if (drill && field.step === 1) {
    const { x, y, z } = sceneCtrl.getEngineerPose();
    if (y < 0.6 && x >= -5.1 && x <= -3.7 && z >= -0.4 && z <= 3.3) {
      field.step = 2;
      logField('Reached the marked H-1101 access lane');
    }
  }
  const pump = S()?.gp?.pumpWork;
  if (drill && field.step === 3 && heaterPermit()?.status === 'closed') field.step = 4;
  $('drill-card').classList.toggle('hidden', !drill && !heaterHeld() && !pump);
  const latestRadio = pump && (S()?.gp?.shiftEvents ?? []).findLast(({ src, t }) => src === 'RADIO' && t >= pump.due);
  const radioStatus = $('drill-radio');
  const radioText = latestRadio?.msg || '';
  if (radioStatus.textContent !== radioText) radioStatus.textContent = radioText;
  radioStatus.classList.toggle('hidden', !radioText);
  $('drill-title').textContent = drill || heaterHeld() ? 'Heater inspection' : 'Crude charge pump exercise';
  $('drill-objective').textContent = drill ? DRILL_STEPS[field.step] ?? 'Round complete · Review the shift debrief' : pump ? PUMP_STEPS[pump.stage] : '';
  const workStatus = $('work-status');
  workStatus.classList.toggle('hidden', !heaterHeld());
  workStatus.textContent = heaterHeld() ? `Stop work · ${heaterPermit().heldBy} · Descend if on the ladder` : '';
}

function useFieldStation(id, target) {
  const field = sceneCtrl.getFieldState();
  if (id.startsWith('chair-') || id === 'clinic-rest') {
    if (!sceneCtrl.sitAt(target)) fieldToast(id === 'clinic-rest' ? 'The rest bed is occupied' : 'This chair is occupied');
  } else if (id === 'hostel-locker') {
    if (sceneCtrl.atOwnLocker()) openBackpack();
    else fieldToast('This locker belongs to another resident');
  } else if (id === 'sample-bench') {
    if (selectedSample != null || sampleRequest) {
      const open = () => showFieldReport('sample');
      if (!sceneCtrl.playInteraction('inspect', target, open)) open();
    } else collectSample();
  } else if (id === 'coffee') {
    if (performance.now() / 1000 < field.coffeeUntil) return;
    sceneCtrl.playInteraction('coffee', target);
    field.stamina = Math.min(100, field.stamina + 32);
    field.coffeeUntil = performance.now() / 1000 + 30;
    fieldToast('Coffee taken · Stamina recovery increased');
  } else if (id === 'harness') {
    if (field.harness) return;
    sceneCtrl.playInteraction('harness', target);
    field.harness = true;
    logField('Harness checked and equipped');
    fieldToast('Harness equipped · Clip in at the ladder');
  } else if (id === 'earmuffs') {
    sceneCtrl.playInteraction('earmuffs', target, () => {
      field.earmuffs = !field.earmuffs;
      const message = field.earmuffs ? 'Earmuffs equipped' : 'Earmuffs removed';
      logField(message);
      fieldToast(message);
    });
  } else if (id === 'first-aid') {
    if (field.health <= 0 || field.health === 100) return;
    sceneCtrl.playInteraction('firstAid');
    field.health = 100;
    lastBurnLabel = '';
    logField('First aid used at CR-101');
    fieldToast('First aid complete');
  } else if (id === 'permit-board') {
    showFieldReport('work');
  } else if (id === 'heater-platform' && heaterPermitted()) {
    sceneCtrl.playInteraction('inspect', target);
    sendShiftWork('permitInspect');
    const climb = sceneCtrl.getLastClimb();
    if (drill && field.step === 2 && workAllowed('permitInspect', shiftWorkContext()) && climb?.dir === 1 && climb.name === 'H-1101 platform 4.3 m') {
      field.step = 3;
      logField('H-1101 first platform inspected');
      fieldToast('Platform checked · Descend and collect a lab sample');
    } else fieldToast('H-1101 platform checked');
  }
}

let inspectedPipe = null;

function pipeReading(pipe) {
  const temperature = streamTemperature(S()?.p, pipe.temperaturePoint);
  if (temperature == null) return 'Stream temperature unavailable for this run.';
  const state = sceneCtrl.getFieldState();
  const finishes = {};
  for (const surface of pipe.surfaces || []) {
    const outer = surfaceTemperature(state, surface, S().p);
    finishes[surface.finish] = Math.max(finishes[surface.finish] ?? -Infinity, outer);
  }
  const labels = { bare: 'External steel', jacket: 'Insulation jacket', flange: 'Exposed flange' };
  return [`Fluid ${fmt(temperature)} °C`, ...Object.entries(finishes)
    .map(([finish, outer]) => `${labels[finish]} ${fmt(outer)} °C`)].join(' · ');
}

function showPipeInspector(pipe) {
  inspectedPipe = pipe;
  delete inspLive.dataset.equip;
  inspTitle.textContent = pipe.name;
  inspDesc.textContent = '';
  inspLive.textContent = pipeReading(pipe);
  inspTags.replaceChildren();
  inspActions.classList.add('hidden');
  inspectorToast.classList.remove('hidden');
  placeInspector();
}

function showInspector(equipId) {
  const meta = EQUIPMENT_META[equipId];
  if (!meta) return;
  inspectedPipe = null;
  inspTitle.textContent = meta.name;
  inspDesc.textContent = meta.role;
  inspLive.textContent = liveSummary(equipId);
  inspLive.dataset.equip = equipId;
  inspTags.innerHTML = meta.tags.map((t) => `<span class="insp-pill">${escapeHtml(t)}</span>`).join('');
  inspActions.innerHTML = '';
  const addBtn = (label, fn, primary = false) => {
    const b = document.createElement('button');
    b.className = primary ? 'btn btn-primary' : 'btn';
    b.textContent = label;
    b.onclick = fn;
    inspActions.appendChild(b);
  };
  if (['CR-101', 'MCC-101', 'LAB-101', 'CL-101'].includes(equipId)) {
    addBtn(equipId === 'LAB-101' ? 'Walk to lab' : 'Walk inside', () => { sceneCtrl?.walkToRoom(equipId); updateCamButtons(true); }, true);
  }
  if (equipId === 'LAB-101' && selectedSample != null) addBtn('View spot sample', () => showFieldReport('sample'));
  if (meta.dcsPage && sceneCtrl?.canUseDcs()) addBtn(`DCS: ${meta.dcsPage}`, () => openDcs(meta.dcsPage), !['CR-101', 'MCC-101', 'LAB-101'].includes(equipId));
  else if (meta.dcsPage && sceneCtrl?.canHoldTablet() && !sceneCtrl.isTabletStowed()) addBtn('View on tablet', () => openTablet(meta.dcsPage));
  if (equipId === 'OP-01') addBtn('Walk mode (WASD)', () => { sceneCtrl?.setEngineerMode(true); updateCamButtons(true); }, true);
  inspActions.classList.toggle('hidden', inspActions.children.length === 0);
  inspectorToast.classList.remove('hidden');
  placeInspector();
}
$('insp-close').addEventListener('click', () => inspectorToast.classList.add('hidden'));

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
    if (meta.id === 'DCS-01') openDcs();
  });
  labelsLayer.appendChild(el);
  labelEls[meta.id] = el;
}

// ---------------------------------------------------------------------------
// Field actions (proximity prompt / E key)
// ---------------------------------------------------------------------------
let fieldToastTimer = null;
function fieldToast(text) {
  fieldNotice.textContent = text;
  fieldNotice.classList.remove('hidden');
  clearTimeout(fieldToastTimer);
  fieldToastTimer = setTimeout(() => fieldNotice.classList.add('hidden'), 3500);
}

/** Run a CDU command from the field and report what the plant said back (journal). */
function fieldCmd(c, okText) {
  const before = S()?.journal?.[0];
  cmd({ ...c, src: 'FIELD OP-01' });
  setTimeout(() => {
    const j = S()?.journal?.[0];
    if (j && j !== before && /refused/i.test(j.msg)) fieldToast(`⚠ ${j.msg}`);
    else if (okText) fieldToast(okText);
  }, isCoopClient ? 700 : 60);
}

function trippedMotors() {
  const s = S();
  if (!s) return [];
  return FIELD_MOTORS.filter((k) => !s.eq[k] && s.trip && s.trip[k]);
}

function showProximity(text, action = '') {
  if (proximityHint.textContent !== text) proximityHint.textContent = text;
  proximityHint.dataset.action = action;
  proximityHint.classList.remove('hidden');
}

let rescuePending = false;
async function requestRescue(action, target) {
  if (rescuePending) return;
  if (action === 'pickup' && sceneCtrl.isCrouched()) return;
  rescuePending = true;
  try {
    if (await coop.rescue(action, target)) {
      const message = { pickup: 'Teammate picked up · Head to CL-101', drop: 'Teammate set down', treat: 'Patient treated at CL-101' }[action];
      fieldToast(message);
      logField(message);
    }
  } catch (error) {
    fieldToast(error.message);
  } finally {
    rescuePending = false;
  }
}

function updateProximityPrompt() {
  if (dcsOpen || !sceneCtrl || !sceneCtrl.getEngineerMode()) {
    proximityHint.classList.add('hidden');
    return;
  }
  const near = sceneCtrl.getNearbyEquipment();
  const field = sceneCtrl.getFieldState();
  const rescue = sceneCtrl.getRescue();
  if (field.health <= 0) {
    showProximity(rescue.carrier ? 'Being carried to CL-101' : isSolo() ? 'Downed · Restart from the Shift menu' : 'Downed · Waiting for a teammate');
    return;
  }
  if (sceneCtrl.getSeat()) {
    const seated = sceneCtrl.getSeat();
    showProximity(seated.sleeping ? '[E] Wake up' : sceneCtrl.canUseDcs() ? '[E] Stand up · [Q] Operate DCS' : '[E] Stand up', 'stand');
    return;
  }
  if (near?.kind === 'gate') {
    showProximity(near.opened ? 'Gate open · Proceed' : near.status || (near.inside ? '[E] Open exit gate' : '[E] Present staff ID'), near.opened ? '' : 'gate');
    return;
  }
  if (near?.kind === 'vehicle' || near?.kind === 'driving') {
    showProximity(near.kind === 'driving' ? (IS_TOUCH ? '[E] Exit vehicle · Use stick to steer' : '[E] Exit vehicle · WASD to drive') : '[E] Enter assigned car', near.kind);
    return;
  }
  if (rescue.carry && near?.kind !== 'ladder' && near?.kind !== 'climbing') {
    const atBed = near?.id === 'clinic-bed';
    showProximity(atBed ? '[E] Place patient on treatment bed' : '[E] Set patient down · Clinic CL-101',
      `rescue:${atBed ? 'treat' : 'drop'}:${rescue.carry}`);
    return;
  }
  const patient = !rescue.carry && near?.kind !== 'climbing' && sceneCtrl.nearbyPatient();
  if (patient) {
    if (sceneCtrl.isCrouched()) {
      showProximity(IS_TOUCH ? 'Tap Crouch to stand before carrying' : '[C] Stand before carrying');
    } else {
      showProximity(`[E] Carry ${patient.callsign} to CL-101`, `rescue:pickup:${patient.playerId}`);
    }
    return;
  }
  const s = S();
  if (!near || !s) {
    proximityHint.classList.add('hidden');
    return;
  }
  const v = bridge.view();
  let text = '';
  let action = '';
  if (near.kind === 'climbing') {
    text = `Climbing — ${near.name}`;
    action = '';
  } else if (near.kind === 'ladder') {
    const heaterLadder = near.name.startsWith('H-1101');
    if (near.dir > 0 && heaterHeld() && heaterLadder) text = 'Heater work suspended or permit expired';
    else if (near.dir > 0 && heaterLadder && !heaterPermitted()) {
      text = '[E] H-1101 permit and crew assignment required · Open permit board';
      action = 'permit-board';
    } else if (near.dir > 0 && field.health <= 0) text = 'First aid required before climbing';
    else if (near.requiresHarness && !field.harness) {
      text = '[E] Harness required · Check PPE at CR-101';
      action = 'ppe-notice';
    } else if (near.requiresHarness && field.attached !== near.id) {
      text = '[E] Clip into ladder lifeline';
      action = `clip:${near.id}`;
    } else {
      const movement = IS_TOUCH ? (near.dir > 0 ? 'Stick forward' : 'Stick back') : (near.dir > 0 ? 'W' : 'S');
      text = near.dir > 0 ? `${movement} · Climb ${near.name} · [E] Unclip` : `${movement} · Descend · [E] Unclip`;
      action = 'unclip';
    }
  } else if (near.kind === 'field-station') {
    const actions = {
      coffee: 'Use coffee machine', harness: 'Check and equip harness', 'first-aid': 'Use first aid',
      earmuffs: field.earmuffs ? 'Remove earmuffs' : 'Equip earmuffs',
      'heater-platform': !heaterPermitted() || heaterPermit()?.inspectedAt != null ? 'Review H-1101 access permit' : 'Inspect heater platform',
      'permit-board': 'Open permit board',
      'sample-bench': selectedSample != null || sampleRequest ? 'Review spot sample' : 'Take spot sample',
    };
    if (near.id === 'computer') {
      text = '[E] Operate DCS';
      action = 'dcs:index';
    } else {
      text = near.id.startsWith('chair-') ? (near.inside && sceneCtrl.canUseDcs() ? '[E] Sit down · [Q] Operate DCS' : '[E] Sit down') :
        near.id === 'clinic-rest' ? '[E] Sleep on rest bed' : near.id === 'clinic-bed' ? 'Treatment bed · CL-101' :
        near.id === 'hostel-locker' ? (sceneCtrl.atOwnLocker() ? '[E] Open locker and renovate room' : 'Assigned resident locker') : `[E] ${actions[near.id]}`;
      action = near.id === 'heater-platform' && (!heaterPermitted() || heaterPermit()?.inspectedAt != null) ? 'permit-board' : near.id === 'clinic-bed' || (near.id === 'hostel-locker' && !sceneCtrl.atOwnLocker()) ? '' : `station:${near.id}`;
    }
  } else if (near.id === 'CR-101' || near.id === 'DCS-01') {
    text = sceneCtrl.canUseDcs() ? 'Inside CR-101 · [Q] Operate DCS' : 'CR-101 door · [E] Walk inside';
    action = sceneCtrl.canUseDcs() ? 'dcs:index' : 'walk-control';
  } else if (near.id === 'MCC-101') {
    const tripped = trippedMotors();
    if (tripped.length) {
      text = `${near.inside ? 'MCC-101 · ' : ''}[E] Restart ${CDU.EQ[tripped[0]].tag} (standby unit)`;
      action = `motor:${tripped[0]}`;
    } else {
      text = `${near.inside ? 'Inside MCC-101' : 'MCC-101 door'} · all breakers normal · [E] Inspect`;
      action = 'inspect:MCC-101';
    }
  } else if (near.id === 'CL-101') {
    text = near.inside ? 'CL-101 · Treatment bed at the east side' : '[E] Walk to clinic';
    action = near.inside ? '' : 'walk-clinic';
  } else if (near.id === 'LAB-101') {
    text = near.inside ? 'Spot sampling · Analyzer bench at the east wall' : '[E] Walk to lab';
    action = near.inside ? '' : 'walk-lab';
  } else if (near.kind === 'valve') {
    const open = !!v?.fv?.[near.id];
    const p = Math.round(v?.fv?.pct?.[near.id] ?? (open ? 100 : 0));
    const lbl = bridge.valveLabel(near.id);
    const status = p >= 99 ? 'OPEN' : p <= 1 ? 'SHUT' : open ? 'OPENING' : 'CLOSING';
    text = fieldAllowed()
      ? `${lbl} · ${status} ${p}% · [E] ${open ? 'CLOSE' : 'OPEN'} valve`
      : `${lbl} · ${status} ${p}% · field operators / engineers operate valves`;
    action = fieldAllowed() ? `valve:${near.id}` : '';
  } else if (near.kind === 'local_lcs') {
    // local station + discharge pressure gauge: reflects the real line-up (dead-head / no suction)
    const running = !!s.eq[near.eq];
    const fvp = (k) => v?.fv?.pct?.[`${near.eq}${k}`] ?? 100;
    const pi = !running ? 0.8 : fvp('S') < 50 ? 0.3 : fvp('D') < 50 ? 14.6 : 7.2 + 0.3 * Math.sin(performance.now() / 700);
    const why = running && fvp('S') < 50 ? ' · CAVITATING (suction shut)' : running && fvp('D') < 50 ? ' · DEAD-HEADED (discharge shut)' : '';
    text = `${near.tag} local station · ${running ? 'RUNNING' : 'STOPPED'} · PI discharge ${fmt(pi, 1)} kg/cm²g${why} · ${fieldAllowed() ? `[E] ${running ? 'STOP' : 'START'}` : 'field crew only'}`;
    action = fieldAllowed() ? `llcs:${near.eq}` : '';
  } else if (near.kind === 'pump_lcs') {
    const reading = CDU.pumpReadings(s, near.pump);
    text = `P-6001${near.pump} · ${reading.state} · PI-6001D ${fmt(reading.discharge)} bar(g) · [E] Local station`;
    action = `pump-station:${near.pump}`;
  } else if (near.id === 'FV-092') {
    text = `FV-092 crude feed valve · PIC-011 OP ${fmt(s.ctl['PIC-011'].op, 0)} % · desalter ${fmt(s.p.Pd, 2)} kg/cm²g`;
  } else if (near.id === 'FT-069') {
    text = `FT-069 charge flow · FIC-069 ${fmt(s.p.F, 0)} t/h (SP ${fmt(s.ctl['FIC-069'].sp, 0)})`;
  } else if (near.id.startsWith('HS-')) {
    text = near.id === sceneCtrl.getRoomAssignment() ? `${near.id} · Your hostel room` : `${near.id} · Assigned resident room`;
  } else if (near.id === 'E-1111' && !s.eq.E1111) {
    text = '[E] Field start: E-1111 overhead condenser fans';
    action = 'motor:E1111';
  } else if (near.id === 'P-1110' && !s.eq.P1110) {
    text = '[E] Field start: stabilizer feed pump P-1110';
    action = 'motor:P1110';
  } else {
    const meta = EQUIPMENT_META[near.id];
    const sum = liveSummary(near.id);
    text = `${near.id}${sum ? ` · ${sum.split(' · ').slice(0, 2).join(' · ')}` : ''} · [E] Inspect`;
    action = `inspect:${near.id}`;
    void meta;
  }
  showProximity(text, action);
}

function exitAssignedCar() {
  if (sceneCtrl?.isDriving() && !sceneCtrl.exitCar()) fieldToast('Stop the car and leave room beside a door');
}

function triggerProximityAction() {
  if (dcsOpen || backpack.open || fieldReport.open || !modalOverlay.classList.contains('hidden') || !shiftMenu.classList.contains('hidden') ||
      !coopOverlay.classList.contains('hidden') || !$('crew-overlay').classList.contains('hidden')) return;
  updateProximityPrompt();
  if (proximityHint.classList.contains('hidden')) return;
  const act = proximityHint.dataset.action || '';
  const [kind, arg, arg2] = act.split(':');
  if (!kind) return;
  const s = S();
  const target = sceneCtrl.getNearbyEquipment()?.target;
  if (kind === 'rescue') void requestRescue(arg, arg2);
  else if (kind === 'stand') sceneCtrl.standUp();
  else if (kind === 'gate') {
    if (!sceneCtrl.showId()) fieldToast('Entry denied · Pack your staff ID at your hostel locker');
  } else if (kind === 'vehicle') sceneCtrl.enterCar();
  else if (kind === 'driving') exitAssignedCar();
  else if (kind === 'walk-control') sceneCtrl.walkToRoom('CR-101');
  else if (kind === 'unclip') sceneCtrl.clearLifeline();
  else if (kind === 'clip') {
    if (sceneCtrl.attachLifeline(arg)) {
      sceneCtrl.playInteraction('clip', target);
      logField('Clipped into ladder lifeline');
    }
  } else if (kind === 'ppe-notice') {
    sceneCtrl.playInteraction('inspect');
    fieldToast('Harness required · PPE cabinet in CR-101');
    logField('Climb blocked · Harness required');
  } else if (kind === 'permit-board') showFieldReport('work');
  else if (kind === 'pump-station') {
    stationUnit = arg;
    showFieldReport('pump');
  } else if (kind === 'station') useFieldStation(arg, target);
  else if (kind === 'walk-lab') sceneCtrl?.walkToRoom('LAB-101');
  else if (kind === 'walk-clinic') sceneCtrl?.walkToRoom('CL-101');
  else if (kind === 'dcs') openDcsFromField(arg, arg === 'index' ? sceneCtrl.getDcsPosition() : target);
  else if (kind === 'inspect') {
    sceneCtrl.playInteraction('inspect', target);
    showInspector(arg);
    // a field walk-down counts for the procedure / crew tasks (recorded in the shared state)
    if (fieldAllowed()) {
      const now = performance.now();
      if (!lastInspectAt[arg] || now - lastInspectAt[arg] > 15000) {
        lastInspectAt[arg] = now;
        bridge.game('inspect', { id: arg, by: profile.name });
      }
    }
  }
  else if (kind === 'motor') {
    if (!fieldAllowed()) { fieldToast('Only field operators / engineers restart motors in the field.'); return; }
    const breaker = sceneCtrl.interactWithBreaker(arg);
    sceneCtrl.playInteraction(breaker ? 'breaker' : 'button', breaker ?? target);
    fieldCmd({ type: 'motor', eq: arg, on: true }, `${CDU.EQ[arg].tag} start requested`);
  } else if (kind === 'valve') {
    if (!fieldAllowed()) { fieldToast('Field valves are operated by the field operators / engineers / HSE — call them on the radio.'); return; }
    const open = !!bridge.view()?.fv?.[arg];
    sceneCtrl.playInteraction('valve', target);
    bridge.setValve(arg, !open);
    fieldToast(`${bridge.valveLabel(arg)} ${open ? 'closing' : 'opening'}…`);
  }
  else if (kind === 'llcs' && s) {
    if (!fieldAllowed()) { fieldToast('Local stations are operated by the field crew.'); return; }
    const running = !!s.eq[arg];
    const tag = CDU.EQ[arg]?.tag || arg;
    sceneCtrl.playInteraction('button', target);
    fieldCmd({ type: 'motor', eq: arg, on: !running }, `${tag} local ${running ? 'STOP' : 'START'}`);
  }
}
function operateLocalPump(arg, target) {
  const s = S();
  if (!s) return;
  const v = bridge.view();
  const running = v?.pumps[arg];
  sceneCtrl.playInteraction('button', target);
  sceneCtrl.pressPumpButton(arg, running ? 'stop' : 'start');
  if (running) sendShiftWork('pumpMotor', { on: false });
  else if (s.eq.P6001) fieldToast(`P-6001${v.dutyUnit} is on duty · Verify standby here, then transfer from CR-101`);
  else if (v.pumpReadings[arg].state === 'Tripped') fieldToast(`P-6001${arg} is tripped (out for repair) — start the standby P-6001${arg === 'A' ? 'B' : 'A'}`);
  else sendShiftWork('pumpMotor', { on: true });
}
proximityHint.addEventListener('click', () => triggerProximityAction());

// ---------------------------------------------------------------------------
// HUD
// ---------------------------------------------------------------------------
const SPEEDS = [1, 2, 5, 10];
function renderHud() {
  updateTabletButtons();
  if (fieldReport.open && (reportKind === 'work' || reportKind === 'pump')) renderFieldReport();
  const s = S();
  if (!s) return;
  shiftTimerEl.textContent = CDU.fmtT(s.t);
  const coopLive = !isSolo();
  btnPause.textContent = s.frozen ? 'Resume' : coopLive ? 'Live' : 'Pause';
  btnPause.classList.toggle('active', !s.frozen);
  btnPause.title = coopLive ? 'Co-op: the plant always runs live for the whole crew' : 'Pause / resume the plant (P)';
  btnSpeed.textContent = `${s.speed}×`;
  btnSpeed.classList.toggle('active', s.speed > 1);
  const hFloat = ((worldHours % 24) + 24) % 24;
  const hh = String(Math.floor(hFloat)).padStart(2, '0');
  const mn = String(Math.floor((hFloat % 1) * 60)).padStart(2, '0');
  $('plant-clock').textContent = `${hh}:${mn}`;

  const active = (s.alarms || []).filter((a) => a.active);
  const hasCrit = active.some((a) => a.prio === 1);
  simStatusDot.classList.toggle('crit', hasCrit);
  simStatusDot.classList.toggle('warn', !hasCrit && active.length > 0);
  topAlarmCountEl.textContent = String(active.length);
  const firstAlarm = active.find((alarm) => alarm.prio === 1) ?? active[0];
  $('top-alarm-detail').textContent = firstAlarm ? `· ${firstAlarm.tag}` : '';
  btnAlarmPill.classList.toggle('has-crit', hasCrit);
  btnAlarmPill.classList.toggle('has-warn', !hasCrit && active.length > 0);

  const t = s.tons || { on: 0, off: 0, slop: 0 };
  const tot = t.on + t.off + t.slop;
  const score = tot > 1 ? Math.round((t.on / tot) * 100) : 100;
  topScoreValEl.textContent = String(score);
  topScoreValEl.style.color = score >= 90 ? 'var(--ok)' : score >= 70 ? 'var(--warn)' : 'var(--crit)';

  if (document.activeElement !== scenarioSelect) scenarioSelect.value = drill ? HEATER_DRILL : bridge.currentSessionValue();
  const proc = s.proc && CDU.PROCS[s.proc.id];
  scenarioSub.textContent = drill ? 'H-1101 heater inspection' : proc
    ? `${proc.title}: step ${Math.min(s.proc.i + 1, proc.steps.length)}/${proc.steps.length}${s.proc.complete != null ? ' — COMPLETE' : ''}`
    : (s.session?.title || `Normal operation — ${s.grade}`);
  for (const el of document.querySelectorAll('.host-only button, button.host-only, #scenario-select')) el.disabled = isCoopClient;
  // co-op: "Live" (nothing to press) unless the plant is frozen — then anyone can press Resume
  btnPause.disabled = !isSolo() && !s.frozen;

  // Plant alerts (SIS trips, PSV lifts) as a banner
  const alert = (s.alerts || []).find((a) => !a.closed);
  if (alert && alert.id !== lastAlertShown) {
    lastAlertShown = alert.id;
    plantAlertEl.className = `plant-alert ${alert.kind === 'sis' ? 'sis' : ''}`;
    plantAlertEl.innerHTML = `<b>${escapeHtml(alert.title)}</b><span>${escapeHtml(alert.msg)}</span><button class="btn-mini" data-id="${alert.id}">OK</button>`;
  } else if (!alert && !plantAlertEl.classList.contains('field')) {
    plantAlertEl.classList.add('hidden');
  }
  if (!inspectorToast.classList.contains('hidden')) {
    if (inspectedPipe) inspLive.textContent = pipeReading(inspectedPipe);
    else if (inspLive.dataset.equip) inspLive.textContent = liveSummary(inspLive.dataset.equip);
  }
  renderLineup(s);
  updateSample(s);
  updateFieldHud();
  if (reportKind === 'sample' && fieldReport.open) {
    const record = s.lab?.find((item) => item.no === selectedSample);
    const key = `${selectedSample}:${record ? s.t >= record.due : false}:${Boolean(sampleRequest)}`;
    if (fieldReport.dataset.sampleKey !== key) {
      fieldReport.dataset.sampleKey = key;
      renderFieldReport();
    }
  }
  updateProximityPrompt();
}

/** Field line-up checklist: trace the line tank → pump → FV-092 before starting P-6001. */
function renderLineup(s) {
  renderLineupPanel(s);
  placeInspector();
}
/** The info card sits top-right like the line-up checklist: stack it below the checklist so both stay readable. */
function placeInspector() {
  const lp = $('lineup-panel');
  if (!lp || lp.classList.contains('hidden')) { inspectorToast.style.top = ''; inspectorToast.style.maxHeight = ''; return; }
  const top = Math.round(lp.getBoundingClientRect().bottom + 8);
  inspectorToast.style.top = `${top}px`;
  inspectorToast.style.maxHeight = `calc(100% - ${top + 10}px)`;
  inspectorToast.style.overflowY = 'auto';
}
function renderLineupPanel(s) {
  const panel = $('lineup-panel');
  const v = bridge.view();
  if (!v || dcsOpen) { panel.classList.add('hidden'); return; }
  const ep = sceneCtrl?.getEngineerPosition();
  const nearBay = ep && ep.x < -15 && ep.x > -46 && ep.z > -9 && ep.z < 10;
  const show = !s.eq.P6001 && (v.lineupMissing.length > 0 || nearBay || s.session?.mode === 'startup');
  if (!show && !(nearBay && v.lineupMissing.length)) { panel.classList.add('hidden'); return; }
  const u = v.dutyUnit;
  const f = v.fv;
  const rows = [
    ['Tank outlet XV-TKA or XV-TKB', f.TKA || f.TKB],
    [`P-6001${u} suction HV-${u}1`, f[`SUC${u}`]],
    [`P-6001${u} discharge HV-${u}2`, f[`DIS${u}`]],
    ['FV-092 isolations HV-092A/B (or bypass C)', (f.FVIN && f.FVOUT) || f.FVBYP],
  ];
  const ready = v.lineupMissing.length === 0;
  panel.classList.toggle('ready', ready);
  panel.innerHTML = `<h4>${ready ? '✔ LINE-UP READY' : '⚠ P-6001 LINE-UP'} · duty P-6001${u}</h4>`
    + rows.map(([n, ok]) => `<div class="lu"><span>${n}</span><span class="${ok ? 'ok' : 'no'}">${ok ? 'OPEN' : 'CLOSED'}</span></div>`).join('')
    + `<p>${ready
      ? (s.eq.P6001 ? 'Pump running.' : 'Field: start at the local station, or the board operator starts P-6001 from the DCS (Q) and sets PIC-011 / FV-092.')
      : 'Field operator: walk the line and open the red valves (E). The DCS cannot start P-6001 until the line-up is complete.'}</p>`;
  panel.classList.remove('hidden');
}
plantAlertEl.addEventListener('click', (e) => {
  const id = e.target?.dataset?.id;
  if (id) cmd({ type: 'alertClose', id: Number(id) });
  plantAlertEl.classList.add('hidden');
});

// ---------------------------------------------------------------------------
// Buttons & keys
// ---------------------------------------------------------------------------
btnPause.addEventListener('click', () => cmd({ type: 'freeze', on: !S()?.frozen }));
btnSpeed.addEventListener('click', () => {
  const cur = S()?.speed || 1;
  cmd({ type: 'speed', v: SPEEDS[(SPEEDS.indexOf(cur) + 1) % SPEEDS.length] });
});
btnTime.addEventListener('click', () => { if (!isCoopClient) worldHours = (worldHours + 4) % 24; });
btnLabels.addEventListener('click', () => {
  showLabels = !showLabels;
  labelsLayer.classList.toggle('tags-off', !showLabels);
  btnLabels.classList.toggle('active', showLabels);
});
btnLabels.classList.toggle('active', showLabels);
btnSound.addEventListener('click', () => {
  soundEnabled = !soundEnabled;
  btnSound.textContent = soundEnabled ? 'Alarm sound on' : 'Alarm sound off';
  btnSound.classList.toggle('active', soundEnabled);
});
btnBriefing.addEventListener('click', () => { setShiftMenu(false); showBriefingModal(); });
btnReset.addEventListener('click', () => startShift(drill ? HEATER_DRILL : bridge.currentSessionValue()));
btnOpenDcs.addEventListener('click', () => toggleDcs());
btnViewTablet.addEventListener('click', () => openTablet());
btnStowTablet.addEventListener('click', toggleTablet);
$('btn-backpack').addEventListener('click', openBackpack);
$('btn-exit-car').addEventListener('click', exitAssignedCar);
backpack.addEventListener('close', syncMovementLock);
$('pack-id').addEventListener('click', () => { sceneCtrl.togglePacked('id'); refreshBackpack(); coop.pushPose(); });
$('pack-water').addEventListener('click', () => {
  if (sceneCtrl.atOwnLocker()) sceneCtrl.togglePacked('water');
  else sceneCtrl.drinkWater();
  refreshBackpack();
});
$('hostel-decor').addEventListener('change', () => {
  const saved = sceneCtrl.decorateRoom({ wall: Number($('hostel-wall').value), floor: Number($('hostel-floor').value), desk: $('hostel-lamp').checked });
  $('hostel-save').textContent = saved ? 'Room saved on this device' : 'Room updated for this session';
  coop.pushPose();
});
btnAlarmPill.addEventListener('click', () => openDcsAccess('alarms'));
btnCloseDcs.addEventListener('click', () => closeDcs());
$('btn-more').addEventListener('click', () => setShiftMenu(shiftMenu.classList.contains('hidden')));
$('close-shift').addEventListener('click', () => setShiftMenu(false));
$('btn-debrief').addEventListener('click', () => showFieldReport('debrief'));
$('close-field-report').addEventListener('click', () => fieldReport.close());
fieldReport.addEventListener('close', syncMovementLock);
$('export-debrief').addEventListener('click', () => {
  const data = debriefEntries().map(({ time, message }) => `${CDU.fmtT(time)} · ${message}`).join('\n');
  const url = URL.createObjectURL(new Blob([data], { type: 'text/plain' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = 'utpsim-shift-debrief.txt';
  link.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
});
$('btn-shift-work').addEventListener('click', () => showFieldReport('work'));
$('field-report-body').addEventListener('click', shiftPanel.click);

btnCoop.addEventListener('click', () => { setShiftMenu(false); coopOverlay.classList.toggle('hidden'); syncMovementLock(); });
$('coop-close').addEventListener('click', () => { coopOverlay.classList.add('hidden'); syncMovementLock(); });
async function joinRoom(room) {
  const err = $('coop-error');
  err.classList.add('hidden');
  profile.name = coopNameInput.value.trim() || 'Operator';
  saveProfile(profile);
  try {
    await coop.join({ room, name: profile.name, roleKey: profile.role, look: profile.look });
  } catch (e) {
    err.textContent = `${e.message} Pick another role with “Choose role & look”.`;
    err.classList.remove('hidden');
    return;
  }
  coopOverlay.classList.add('hidden');
  modalOverlay.classList.add('hidden');
  syncMovementLock();
}
coopNameInput.value = profile.name;
$('btn-coop-host').addEventListener('click', () => joinRoom(''));
$('btn-coop-join').addEventListener('click', () => {
  const code = coopRoomInput.value.trim().toUpperCase();
  if (code) joinRoom(code);
});
$('btn-coop-character').addEventListener('click', () => openCrewPicker());

// ---- Role & character picker ----
const crewOverlay = $('crew-overlay');
function renderCrewPicker() {
  const slots = coop.getSession()?.slots;
  $('role-grid').innerHTML = ROLE_KEYS.map((k) => {
    const r = ROLES[k];
    const used = slots?.[k]?.used ?? 0;
    const mine = profile.role === k;
    const full = slots && !mine && used >= r.max;
    return `<button class="role-card${mine ? ' active' : ''}${full ? ' full' : ''}" data-role="${k}" ${full ? 'disabled' : ''}>
      <span class="slots">${slots ? `${used}/${r.max}` : `${r.max} seats`}</span>
      <b><i style="background:${r.outfit.helmet}"></i>${escapeHtml(r.label)}</b><small>${escapeHtml(r.desc)}</small></button>`;
  }).join('');
  $('sw-skin').innerHTML = SKIN_TONES.map((c, i) => `<span class="swatch${profile.look.skin === i ? ' active' : ''}" data-skin="${i}" style="background:${c}"></span>`).join('');
  $('sw-hair').innerHTML = HAIR_COLORS.map((c, i) => `<span class="swatch${profile.look.hairColor === i ? ' active' : ''}" data-hc="${i}" style="background:${c}"></span>`).join('');
  $('sel-hair').innerHTML = Object.entries(HAIR_STYLES).map(([k, n]) => `<option value="${k}"${profile.look.hair === k ? ' selected' : ''}>${n}</option>`).join('');
  $('sel-build').innerHTML = Object.entries(BUILDS).map(([k, n]) => `<option value="${k}"${profile.look.build === k ? ' selected' : ''}>${n}</option>`).join('');
  $('crew-role-label').textContent = ROLES[profile.role].short;
}
function applyProfile() {
  saveProfile(profile);
  sceneCtrl?.setLocalLook(profile.role, profile.look);
  coop.updateProfile({ roleKey: profile.role, look: profile.look });
  renderCrewPicker();
}
function openCrewPicker() {
  setShiftMenu(false);
  sceneCtrl?.releaseMouseLook();
  renderCrewPicker();
  crewOverlay.classList.remove('hidden');
  syncMovementLock();
}
$('role-grid').addEventListener('click', (e) => {
  const b = e.target.closest('[data-role]');
  if (!b || b.disabled) return;
  profile.role = b.dataset.role;
  applyProfile();
});
$('sw-skin').addEventListener('click', (e) => { const i = e.target.dataset.skin; if (i != null) { profile.look.skin = Number(i); applyProfile(); } });
$('sw-hair').addEventListener('click', (e) => { const i = e.target.dataset.hc; if (i != null) { profile.look.hairColor = Number(i); applyProfile(); } });
$('sel-hair').addEventListener('change', (e) => { profile.look.hair = e.target.value; applyProfile(); });
$('sel-build').addEventListener('change', (e) => { profile.look.build = e.target.value; applyProfile(); });
const closeCrew = () => { crewOverlay.classList.add('hidden'); syncMovementLock(); };
$('crew-close').addEventListener('click', closeCrew);
$('crew-done').addEventListener('click', closeCrew);
$('btn-crew').addEventListener('click', () => openCrewPicker());
renderCrewPicker();
$('btn-coop-leave').addEventListener('click', () => coop.leave());
$('btn-coop-copy').addEventListener('click', async (e) => {
  const room = coop.getSession()?.room;
  if (!room) return;
  const shareUrl = `${window.location.origin}${window.location.pathname}?room=${room}`;
  try {
    await navigator.clipboard.writeText(shareUrl);
    e.target.textContent = 'Copied!';
    setTimeout(() => { e.target.textContent = 'Copy Join Link'; }, 1600);
  } catch {
    e.target.textContent = shareUrl;
  }
});

document.querySelectorAll('[data-cam]').forEach((btn) => {
  btn.addEventListener('click', () => {
    sceneCtrl?.setPreset(btn.dataset.cam);
    updateCamButtons(false, btn.dataset.cam);
    $('cam-bar').open = false;
  });
});
btnWalk.addEventListener('click', () => { updateCamButtons(sceneCtrl?.setEngineerMode(true) ?? true); $('cam-bar').open = false; });

window.addEventListener('keydown', (e) => {
  if (backpack.open) {
    if (e.code === 'Escape') {
      e.preventDefault();
      backpack.close();
      syncMovementLock();
    }
    return;
  }
  if (fieldReport.open || (e.target && /INPUT|SELECT|TEXTAREA/.test(e.target.tagName))) return;
  if (e.code === 'Tab') {
    if (!comms.isActive() || !shiftMenu.classList.contains('hidden') || !coopOverlay.classList.contains('hidden') ||
        !$('crew-overlay').classList.contains('hidden') || !modalOverlay.classList.contains('hidden')) return;
    e.preventDefault();
    comms.tabDown(e.repeat);   // Tab = walkie-talkie only
    return;
  }
  if (e.code === 'KeyQ' && !e.repeat && !e.ctrlKey && !e.metaKey) {
    if (!coopOverlay.classList.contains('hidden') || !$('crew-overlay').classList.contains('hidden')) return;
    toggleDcs();
    return;
  }
  if (e.code === 'Escape') {
    if (!shiftMenu.classList.contains('hidden')) { setShiftMenu(false); return; }
    if (!coopOverlay.classList.contains('hidden')) { coopOverlay.classList.add('hidden'); syncMovementLock(); return; }
    if (!$('crew-overlay').classList.contains('hidden')) { closeCrew(); return; }
    if (dcsOpen) { closeDcs(); return; }
    if (!modalOverlay.classList.contains('hidden')) return;
    if (!inspectorToast.classList.contains('hidden')) { inspectorToast.classList.add('hidden'); return; }
    if (sceneCtrl?.isMouseLook()) return;
    setShiftMenu(shiftMenu.classList.contains('hidden'));
    return;
  }
  if (e.code === 'Enter' && comms.isActive() && !dcsOpen && coopOverlay.classList.contains('hidden')) {
    e.preventDefault();
    comms.startTyping();
    return;
  }
  if (dcsOpen || !coopOverlay.classList.contains('hidden') || !shiftMenu.classList.contains('hidden') || !modalOverlay.classList.contains('hidden')) return;
  // Plant documents and the procedure panel (pause / resume is the Pause button in the Shift menu)
  if (!e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) {
    if (e.code === 'KeyT') { taskPanel?.toggle(); return; }
    if (e.code === 'KeyM') { plantDocs?.toggle('map'); return; }
    if (e.code === 'KeyP') { plantDocs?.toggle('pid'); return; }
    if (e.code === 'KeyO') { plantDocs?.toggle('pfd'); return; }
  }
  if (e.code === 'KeyE' && !e.repeat) triggerProximityAction();
  if (!e.repeat && !e.ctrlKey && !e.metaKey && !e.altKey) {
    if (e.code === 'KeyC' && !rescuePending) sceneCtrl?.toggleCrouch();
    if (e.code === 'KeyF') sceneCtrl?.punch();
    if (e.code === 'KeyB') openBackpack();
    if (e.code === 'KeyR') openTablet();
    if (e.code === 'KeyZ') toggleTablet();
    if (e.code === 'KeyX' && sceneCtrl?.isDriving()) exitAssignedCar();
  }
  if (e.code === 'KeyV') {
    const on = sceneCtrl?.setEngineerMode(!sceneCtrl.getEngineerMode()) ?? true;
    updateCamButtons(on, on ? null : 'overview');
  }
  const camKeys = { Digit1: 'overview', Digit2: 'pumps', Digit3: 'furnace', Digit4: 'column', Digit5: 'condenser', Digit6: 'flare', Digit7: 'controlroom', Digit8: 'utility', Digit9: 'clinic' };
  if (camKeys[e.code]) document.querySelector(`[data-cam="${camKeys[e.code]}"]`)?.click();
});
window.addEventListener('keyup', (e) => {
  if (e.code === 'Tab') {
    comms.tabUp();
  }
});

// ---------------------------------------------------------------------------
// Touch controls
// ---------------------------------------------------------------------------
if (IS_TOUCH) {
  $('touch-ui').classList.remove('hidden');
  walkHint.classList.add('hidden');
  const joy = $('joy');
  const knob = $('joy-knob');
  let joyId = null;
  let runOn = false;
  const R = 46;
  const setKnob = (dx, dy) => { knob.style.transform = `translate(${dx}px, ${dy}px)`; };
  const joyMove = (e) => {
    const r = joy.getBoundingClientRect();
    let dx = e.clientX - (r.left + r.width / 2);
    let dy = e.clientY - (r.top + r.height / 2);
    const m = Math.hypot(dx, dy);
    if (m > R) { dx = (dx / m) * R; dy = (dy / m) * R; }
    setKnob(dx, dy);
    sceneCtrl?.setMoveInput(dx / R, dy / R, runOn || m > R * 1.6);
  };
  joy.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    e.stopPropagation();
    joyId = e.pointerId;
    joy.setPointerCapture(e.pointerId);
    joyMove(e);
  });
  joy.addEventListener('pointermove', (e) => { if (e.pointerId === joyId) joyMove(e); });
  const joyEnd = (e) => {
    if (e.pointerId !== joyId) return;
    joyId = null;
    setKnob(0, 0);
    sceneCtrl?.setMoveInput(0, 0, false);
  };
  joy.addEventListener('pointerup', joyEnd);
  joy.addEventListener('pointercancel', joyEnd);
  $('tb-use').addEventListener('click', () => triggerProximityAction());
  $('tb-dcs').addEventListener('click', () => toggleDcs());
  $('tb-run').addEventListener('click', (e) => { runOn = !runOn; e.currentTarget.classList.toggle('active', runOn); });
  $('tb-crouch').addEventListener('click', () => { if (!rescuePending) sceneCtrl?.toggleCrouch(); });
  $('tb-punch').addEventListener('click', () => sceneCtrl?.punch());
  $('tb-chat').addEventListener('click', () => comms.startTyping());
  const talk = $('tb-talk');
  talk.addEventListener('pointerdown', (e) => { e.preventDefault(); talk.classList.add('active'); comms.startTalking(); });
  for (const ev of ['pointerup', 'pointercancel', 'pointerleave']) {
    talk.addEventListener(ev, () => { talk.classList.remove('active'); comms.stopTalking(); });
  }
  $('game-chat').classList.add('collapsed');
}

// ---------------------------------------------------------------------------
// Start-up & invite links
// ---------------------------------------------------------------------------
const urlRoom = new URLSearchParams(window.location.search).get('room');
updateCamButtons(true);
showBriefingModal();
if (urlRoom) {
  coopRoomInput.value = urlRoom.toUpperCase();
  modalOverlay.classList.add('hidden');
  coopOverlay.classList.remove('hidden');
  syncMovementLock();
}
if (new URLSearchParams(window.location.search).has('debug')) {
  window.__cdu = { bridge, sceneCtrl, coop, comms, triggerProximityAction, fps: () => lastFps };
}

// ---------------------------------------------------------------------------
// Main loop
// ---------------------------------------------------------------------------
const remoteLabelEls = new Map();
let lastTime = performance.now();
let hudAccum = 0;
const PR_MAX = Math.min(window.devicePixelRatio || 1, IS_TOUCH ? 1.0 : 1.25);
const PR_MIN = IS_TOUCH ? 0.5 : 0.6;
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
  // Below ~15 fps the browser is usually throttling a hidden/background window
  const lowFps = IS_TOUCH ? 24 : 40;
  const goodFps = IS_TOUCH ? 28.5 : 55;
  if (lastFps >= 15 && lastFps < lowFps) next = Math.max(PR_MIN, pixelRatio - 0.15);
  else if (lastFps > goodFps) next = Math.min(PR_MAX, pixelRatio + 0.1);
  if (Math.abs(next - pixelRatio) > 0.001) {
    pixelRatio = next;
    sceneCtrl.setPixelRatio(pixelRatio);
  }
}

let lastPumpState = null;
let sceneAccum = 0;
// Phones: render at ~30 fps (steadier frame pacing, half the GPU work and heat)
const FRAME_MIN_MS = IS_TOUCH ? 1000 / 31 : 0;
function animate(now) {
  requestAnimationFrame(animate);
  if (FRAME_MIN_MS && now - lastTime < FRAME_MIN_MS) return;
  const dtReal = Math.max(0, Math.min((now - lastTime) / 1000, 0.25));
  lastTime = now;
  if (!isCoopClient) worldHours = (worldHours + WORLD_HOURS_PER_SEC * dtReal) % 24;

  hudAccum += dtReal;
  if (hudAccum >= 0.25) {
    hudAccum = 0;
    renderHud();
  }

  const v = bridge.view();
  if (v) {
    const pumpState = `${v.pumps.A ? 1 : 0}${v.pumps.B ? 1 : 0}`;
    if (lastPumpState !== null && pumpState !== lastPumpState) {
      if (pumpState[0] !== lastPumpState[0]) playPumpSound(pumpState[0] === '1', pumpLoudness('A'));
      if (pumpState[1] !== lastPumpState[1]) playPumpSound(pumpState[1] === '1', pumpLoudness('B'));
    }
    lastPumpState = pumpState;
    alarmBeepCooldown -= dtReal;
    const unacked = (v.S.alarms || []).filter((a) => a.active && !a.acked && a.prio <= 2);
    if (unacked.length && alarmBeepCooldown <= 0) {
      alarmBeepCooldown = 1.6;
      playAlarmTone(unacked.some((a) => a.prio === 1));
    }
  }
  updatePumpHum();
  updateHazardSounds(v);
  adaptQuality(dtReal);
  taskPanel?.update();
  plantDocs?.update();

  if (!sceneCtrl) return;
  if (dcsOpen) {
    const available = dcsFrame.dataset.mode === 'tablet'
      ? sceneCtrl.canHoldTablet() && !sceneCtrl.isTabletStowed()
      : sceneCtrl.canUseDcs();
    if (!available) closeDcs();
  }
  // While the DCS covers the screen the 3D plant is not visible: skip rendering
  sceneAccum += dtReal;
  if (dcsOpen) {
    sceneCtrl.updateVitals(v, sceneAccum, now / 1000);
    sceneAccum = 0;
    return;
  }
  sceneCtrl.update(v, Math.min(sceneAccum, 0.1), now / 1000, worldHours);
  sceneAccum = 0;
  $('heat-warning').dataset.level = sceneCtrl.getEngineerMode() ? sceneCtrl.getFieldState().heat : 0;
  const nearby = sceneCtrl.getNearbyEquipment()?.id;
  const projected = sceneCtrl.getProjectedLabels();
  comms.updateBubbles(projected, dcsOpen);
  if (!showLabels) return;
  const alarmTags = new Set((v?.S.alarms || []).filter((a) => a.active).map((a) => a.tag));
  const activeRemoteIds = new Set();
  const W = window.innerWidth;
  const H = window.innerHeight;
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
      const inView = item.visible && item.x >= 24 && item.x <= W - 24 && item.y >= 60 && item.y <= H - 60;
      rel.classList.toggle('hidden', !inView);
      if (inView) rel.style.transform = `translate3d(${item.x.toFixed(0)}px, ${item.y.toFixed(0)}px, 0) translate(-50%, -100%)`;
      continue;
    }
    const el = labelEls[item.id];
    if (!el) continue;
    if (item.id === HEATER_TRANSFER) {
      const temperature = heaterTransferTemperature(v?.S?.p);
      const label = temperature == null ? 'Heated crude' : `Heated crude · ${fmt(temperature)} °C`;
      if (el.textContent !== label) el.textContent = label;
    }
    const relevant = !sceneCtrl.getEngineerMode() || item.id === nearby || (EQUIPMENT_META[item.id]?.alarmTags || []).some((tag) => alarmTags.has(tag));
    const inView = relevant && item.visible && item.x >= 24 && item.x <= W - 24 && item.y >= 60 && item.y <= H - 60;
    el.classList.toggle('hidden', !inView);
    if (inView) {
      el.style.transform = `translate3d(${item.x.toFixed(0)}px, ${item.y.toFixed(0)}px, 0) translate(-50%, -100%)`;
      const tags = EQUIPMENT_META[item.id]?.alarmTags || [];
      el.classList.toggle('alarm', tags.some((t) => alarmTags.has(t)));
    }
  }
  for (const [rid, rel] of remoteLabelEls.entries()) {
    if (!activeRemoteIds.has(rid)) {
      rel.remove();
      remoteLabelEls.delete(rid);
    }
  }
}
requestAnimationFrame(animate);
