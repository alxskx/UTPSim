/**
 * CDU Unit 11 — 3D plant game.
 *
 * The process is the CDU Unit 11 DCS simulator (web/dcs) running in this page through
 * cdubridge.js. The 3D world shows its live state; field actions (pump START/STOP,
 * MCC restarts, lab samples) send normal CDU commands; Q opens the real DCS pages.
 */
import { EQUIPMENT_META } from './equipment.js';
import { createRefineryScene } from './scene.js';
import { createCoopClient } from './coop.js';
import { createCrewComms } from './crewchat.js';
import { createCduBridge } from './cdubridge.js';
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
let comms = null;
let lastAlertShown = 0;
const profile = loadProfile();
const isSolo = () => !coop.isConnected();
const fieldAllowed = () => canDoField(profile.role, isSolo());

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
  src.connect(lp).connect(g).connect(ctx.destination);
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
  return Math.max(0.25, 1 - Math.hypot(ep.x - p.x, ep.z - p.z) / 40);
}

// ---------------------------------------------------------------------------
// CDU plant (your DCS simulator) + co-op
// ---------------------------------------------------------------------------
const bridge = await createCduBridge();
const CDU = bridge.CDU;
const S = () => bridge.getS();
const cmd = (c) => bridge.cmd(c);

let isCoopClient = false;
let lastRosterKey = '';
let lastStatusKey = '';
const coop = createCoopClient({
  getPose: () => sceneCtrl?.getEngineerPose() || { x: 4, z: 12, rotY: 3.14, moving: false },
  getSimSnapshot: () => {
    const cdu = bridge.getHostState();
    return cdu ? { cdu, worldHours } : null;
  },
  onStateSync: (snap) => {
    if (!snap) return;
    if (typeof snap.cdu === 'string') bridge.deliverState(snap.cdu);
    if (typeof snap.worldHours === 'number') worldHours = snap.worldHours;
  },
  onRemotePlayers: (players, selfId) => {
    sceneCtrl?.syncRemotePlayers(players, selfId);
    comms?.onPlayers(players, selfId);
    const rosterKey = (players || []).map((p) => `${p.playerId}|${p.name}|${p.role}|${p.isHost}`).join(',');
    if (rosterKey === lastRosterKey) return;
    lastRosterKey = rosterKey;
    bridge.setNames(Object.fromEntries((players || []).map((p) => [p.callsign, p.name])));
    coopRosterEl.innerHTML = (players || [])
      .map((p) => `<span class="crew-chip"><i class="crew-dot" style="background:${escapeHtml(p.color)}"></i>${escapeHtml(p.callsign)} · ${escapeHtml(p.name)}${p.isHost ? ' ★' : ''}</span>`)
      .join('');
  },
  onHostActions: (actions) => {
    for (const act of actions) {
      if (act.type === 'cdu') bridge.deliverCmd(act.payload, act.from);
      else if (act.type === 'jump_time') worldHours = (worldHours + 4) % 24;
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
  onProfileError: (msg) => {
    fieldToast(msg);
    const me = (coop.getSession()?.players || []).find((p) => p.playerId === coop.getSession()?.playerId);
    if (me?.roleKey && me.roleKey !== profile.role) { profile.role = me.roleKey; applyProfile(); }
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
    }
  },
});
bridge.attachCoop(coop);
bridge.setRoleFilter((c) => {
  if (c && c.src && String(c.src).startsWith('FIELD')) return true;
  const ok = canSendDcs(profile.role, c, isSolo());
  if (!ok) fieldToast(`${ROLES[profile.role].label}: the DCS is view-only for your role — ask a board operator or engineer.`);
  return ok;
});

// ---------------------------------------------------------------------------
// DCS overlay (iframe with your DCS pages)
// ---------------------------------------------------------------------------
function syncMovementLock() {
  const modalVisible = !modalOverlay.classList.contains('hidden');
  const coopVisible = !coopOverlay.classList.contains('hidden') || !$('crew-overlay').classList.contains('hidden');
  const typing = comms?.isTyping() ?? false;
  sceneCtrl?.setMovementEnabled(!dcsOpen && !modalVisible && !coopVisible && !typing);
}

function openDcs(page = 'index') {
  dcsOpen = true;
  sceneCtrl?.releaseMouseLook();
  document.body.classList.add('dcs-open');
  const url = bridge.dcsUrl(page);
  if (!dcsFrame.src.endsWith(url)) dcsFrame.src = url;
  dcsOverlay.classList.remove('hidden');
  btnOpenDcs.classList.add('active');
  walkHint.classList.add('hidden');
  const r = ROLES[profile.role];
  dcsRoleEl.textContent = isSolo() ? '' : `${r.short}${r.dcs ? '' : ' · VIEW ONLY'}${isCoopClient ? ' · host runs the plant' : ''}`;
  syncMovementLock();
  setTimeout(() => dcsFrame.focus(), 50);
}

function closeDcs() {
  dcsOpen = false;
  document.body.classList.remove('dcs-open');
  dcsOverlay.classList.add('hidden');
  btnOpenDcs.classList.remove('active');
  dcsFrame.src = 'about:blank';   // unload: saves CPU/GPU, especially on phones
  walkHint.classList.toggle('hidden', IS_TOUCH || !(sceneCtrl?.getEngineerMode() ?? false));
  syncMovementLock();
  window.focus();
}

const toggleDcs = () => (dcsOpen ? closeDcs() : openDcs());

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
    onSelectEquipment: (id) => showInspector(id),
    onOpenComputer: () => openDcs(),
    onEngineerModeChange: (active) => updateCamButtons(active),
    onMouseLookChange: (on) => {
      $('crosshair').classList.toggle('hidden', !on);
      $('look-hint').classList.toggle('hidden', !on);
      walkHint.classList.toggle('hidden', on || IS_TOUCH || dcsOpen);
    },
    mobile: IS_TOUCH,
  });
  sceneCtrl.setLocalLook(profile.role, profile.look);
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
scenarioSelect.addEventListener('change', () => {
  bridge.startSession(scenarioSelect.value);
  setTimeout(showBriefingModal, 300);
});

function showBriefingModal() {
  const s = S();
  modalTag.textContent = 'SHIFT BRIEFING';
  modalTitle.textContent = s?.session?.title || 'CDU Unit 11 — normal operation';
  modalBody.textContent = s?.session?.brief || 'Unit lined out at design charge. Walk the plant, check the field equipment and keep the products on spec from the DCS.';
  const steps = s?.proc ? [...(CDU.PROCS[s.proc.id]?.steps || [])] : [];
  if (s?.session?.mode === 'startup') steps.splice(1, 0, ['FIELD: trace the crude line and open the block valves (tank outlet, P-6001 suction + discharge, FV-092 isolations) — the DCS cannot start P-6001 before this']);
  const items = steps.length
    ? steps.slice(0, 6).map((st, i) => `${i + 1}. ${st[0]}`).concat(steps.length > 6 ? [`… ${steps.length - 6} more steps — follow the step tracker in the DCS`] : [])
    : [
      'Walk the plant (WASD or the on-screen stick) and inspect equipment with E',
      'Press Q for the DCS: preheat, heater, fractionator, overhead, rundown, trends, alarms',
      'Start / stop the crude charge pumps P-6001A/B at their local stations',
      'Restart tripped motors from the MCC-101 substation, check samples in LAB-101',
    ];
  modalList.innerHTML = items.map((o) => `<li>${escapeHtml(o)}</li>`).join('');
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
    case 'P-6001': return `P-6001 ${s.eq.P6001 ? 'RUNNING' : 'STOPPED'} · desalter PIC-011 ${fmt(p.Pd, 2)} kg/cm²g · charge FIC-069 ${fmt(p.F, 0)} t/h`;
    case 'E-1101': return `Cold train out ${fmt(p.Tcold, 0)} °C · desalter ${fmt(p.Tdes, 0)} °C · hot train out ${fmt(p.Thot, 0)} °C`;
    case 'H-1101': return `COT TIC-066 ${fmt(p.COT)} °C (SP ${fmt(c('TIC-066').sp)}) · skin ${fmt(p.skinMax, 0)} °C · O₂ ${fmt(p.O2)} % · burners ${s.eq.BURN ? 'ON' : 'OFF'}`;
    case 'T-1101': return `Top TIC-076 ${fmt(p.Ttop)} °C · top ${fmt(p.Ptop, 2)} kg/cm²g · bottoms LIC-007 ${fmt(p.Lbot, 0)} % · overflash ${fmt(p.OF)} %`;
    case 'E-1111': return `Fans ${s.eq.E1111 ? (s.fail.e1111Half ? 'HALF (one bay tripped)' : 'RUNNING') : 'STOPPED'} · D-1103 ${fmt(p.P1103, 2)} kg/cm²g`;
    case 'D-1103': return `Naphtha LIC-038 ${fmt(p.L1103, 0)} % · water boot LIC-040 ${fmt(p.Lw, 0)} % · PIC-064 ${fmt(p.P1103, 2)} kg/cm²g`;
    case 'P-1110': return `P-1110 ${s.eq.P1110 ? 'RUNNING' : 'STOPPED'} · stabilizer feed ${fmt(p.Fsf, 0)} t/h`;
    case 'E-1110': return `Kero stripper T-1102 level ${fmt(p.Lk, 0)} % · kero ${fmt(p.Fkero, 0)} t/h`;
    case 'E-1120': return `Residue to storage TIC-111 ${fmt(p.TresSto, 0)} °C · residue ${fmt(p.FresProd, 0)} t/h`;
    case 'FL-901': return `Flare load ${fmt(p.flare || 0.5)} t/h · KO drum ${fmt(p.koLvl || 0, 0)} %`;
    case 'CT-101': return `Cooling water supply ${fmt(p.cwS, 0)} °C`;
    case 'B-101': return `LP ${fmt(p.lpP)} · MP ${fmt(p.mpP)} · HP ${fmt(p.hpP)} kg/cm²g`;
    case 'LAB-101': return labReport();
    default: return '';
  }
}

function labReport() {
  const s = S();
  if (!s) return '';
  const lab = s.p.lab || {};
  const items = [['KFL', 'Kero flash', '°C'], ['FRZ', 'Kero freeze', '°C'], ['LFL', 'LGO flash', '°C'], ['POUR', 'LGO pour', '°C'], ['R360', 'Residue <360', 'vol%'], ['C5', 'LPG C5+', 'mol%'], ['C4N', 'Naphtha C4', 'wt%']];
  const ok = s.p.ok || {};
  const prods = ['KERO', 'LGO', 'HGO', 'RES'].map((k) => `${k} ${ok[k] ? '✔' : '✖'}`).join(' · ');
  return `${items.map(([k, n, u]) => `${n} ${fmt(lab[k])} ${u}`).join(' · ')} — ${prods}`;
}

function showInspector(equipId) {
  const meta = EQUIPMENT_META[equipId];
  if (!meta) return;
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
  if (['CR-101', 'MCC-101', 'LAB-101'].includes(equipId)) {
    addBtn('Walk inside', () => { sceneCtrl?.walkToRoom(equipId); updateCamButtons(true); }, true);
  }
  if (meta.dcsPage) addBtn(`DCS: ${meta.dcsPage}`, () => openDcs(meta.dcsPage), !['CR-101', 'MCC-101', 'LAB-101'].includes(equipId));
  if (equipId === 'OP-01') addBtn('Walk mode (WASD)', () => { sceneCtrl?.setEngineerMode(true); updateCamButtons(true); }, true);
  inspActions.classList.toggle('hidden', inspActions.children.length === 0);
  inspectorToast.classList.remove('hidden');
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
  plantAlertEl.innerHTML = `<span>${escapeHtml(text)}</span>`;
  plantAlertEl.className = 'plant-alert field';
  clearTimeout(fieldToastTimer);
  fieldToastTimer = setTimeout(() => plantAlertEl.classList.add('hidden'), 3500);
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

const TRIPPABLE = ['P6001', 'P1101', 'P1106', 'P1102', 'P1114', 'P1110', 'B1101', 'E1111'];
function trippedMotors() {
  const s = S();
  if (!s) return [];
  return TRIPPABLE.filter((k) => !s.eq[k] && s.trip && s.trip[k]);
}

function updateProximityPrompt() {
  if (dcsOpen || !sceneCtrl || !sceneCtrl.getEngineerMode()) {
    proximityHint.classList.add('hidden');
    return;
  }
  const near = sceneCtrl.getNearbyEquipment();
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
    text = near.dir > 0 ? `[E] Climb up ladder → ${near.name}` : `[E] Climb down ladder (to ${fmt(near.toY, 1)} m)`;
    action = `ladder:${near.id}:${near.dir}`;
  } else if (near.id === 'CR-101' || near.id === 'DCS-01') {
    text = near.inside ? 'Inside CR-101 · [E] Open DCS-01' : 'CR-101 door · [E] Open DCS';
    action = 'dcs:index';
  } else if (near.id === 'MCC-101') {
    const tripped = trippedMotors();
    if (tripped.length) {
      text = `${near.inside ? 'MCC-101 · ' : ''}[E] Restart ${CDU.EQ[tripped[0]].tag} (standby unit)`;
      action = `motor:${tripped[0]}`;
    } else {
      text = `${near.inside ? 'Inside MCC-101' : 'MCC-101 door'} · all breakers normal · [E] Inspect`;
      action = 'inspect:MCC-101';
    }
  } else if (near.id === 'LAB-101') {
    text = `${near.inside ? 'Inside LAB-101' : 'LAB-101 door'} · [E] Take spot samples & read results`;
    action = 'lab';
  } else if (near.kind === 'valve') {
    const open = !!v?.fv?.[near.id];
    const lbl = bridge.valveLabel(near.id);
    text = fieldAllowed()
      ? `${lbl} · ${open ? 'OPEN' : 'CLOSED'} · [E] ${open ? 'CLOSE' : 'OPEN'} valve`
      : `${lbl} · ${open ? 'OPEN' : 'CLOSED'} · field operators / engineers operate valves`;
    action = fieldAllowed() ? `valve:${near.id}` : '';
  } else if (near.kind === 'pump_lcs') {
    const running = v?.pumps[near.pump];
    text = `P-6001${near.pump} local station · ${running ? 'RUNNING' : v?.dutyUnit === near.pump ? 'STOPPED (duty)' : 'STANDBY'} · ${fieldAllowed() ? `[E] ${running ? 'STOP' : 'START'}` : 'field crew only'}`;
    action = fieldAllowed() ? `lcs:${near.pump}` : '';
  } else if (near.id === 'FV-092') {
    text = `FV-092 crude feed valve · PIC-011 OP ${fmt(s.ctl['PIC-011'].op, 0)} % · desalter ${fmt(s.p.Pd, 2)} kg/cm²g · [E] DCS`;
    action = 'dcs:preheat';
  } else if (near.id === 'FT-069') {
    text = `FT-069 charge flow · FIC-069 ${fmt(s.p.F, 0)} t/h (SP ${fmt(s.ctl['FIC-069'].sp, 0)}) · [E] DCS`;
    action = 'dcs:preheat';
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
  proximityHint.textContent = text;
  proximityHint.dataset.action = action;
  proximityHint.classList.remove('hidden');
}

function triggerProximityAction() {
  if (proximityHint.classList.contains('hidden')) return;
  const act = proximityHint.dataset.action || '';
  const [kind, arg, arg2] = act.split(':');
  const s = S();
  if (kind === 'ladder') sceneCtrl?.startClimb(arg, Number(arg2));
  else if (kind === 'dcs') openDcs(arg);
  else if (kind === 'inspect') showInspector(arg);
  else if (kind === 'motor') {
    if (!fieldAllowed()) { fieldToast('Only field operators / engineers restart motors in the field.'); return; }
    fieldCmd({ type: 'motor', eq: arg, on: true }, `${CDU.EQ[arg].tag} start requested`);
  } else if (kind === 'valve') {
    const open = !!bridge.view()?.fv?.[arg];
    bridge.setValve(arg, !open);
    fieldToast(`${bridge.valveLabel(arg)} ${open ? 'closing' : 'opening'}…`);
  }
  else if (kind === 'lab') {
    fieldCmd({ type: 'spot' }, 'Spot samples taken — results below');
    showInspector('LAB-101');
  } else if (kind === 'lcs' && s) {
    const v = bridge.view();
    const running = v?.pumps[arg];
    sceneCtrl?.pressPumpButton(arg, running ? 'stop' : 'start');
    if (running) fieldCmd({ type: 'motor', eq: 'P6001', on: false }, `P-6001${arg} STOP`);
    else if (s.eq.P6001) fieldToast(`P-6001${v.dutyUnit} is already running — stop it first`);
    else if (s.fail.p6001Trip && v.fv.tripped === arg) fieldToast(`P-6001${arg} is tripped (out for repair) — start the standby P-6001${arg === 'A' ? 'B' : 'A'}`);
    else {
      bridge.setDuty(arg);
      fieldCmd({ type: 'motor', eq: 'P6001', on: true }, `P-6001${arg} START`);
    }
  }
}
proximityHint.addEventListener('click', () => triggerProximityAction());

// ---------------------------------------------------------------------------
// HUD
// ---------------------------------------------------------------------------
const SPEEDS = [1, 2, 5, 10];
function renderHud() {
  const s = S();
  if (!s) return;
  shiftTimerEl.textContent = CDU.fmtT(s.t);
  btnPause.textContent = s.frozen ? 'Frozen' : 'Run';
  btnPause.classList.toggle('active', !s.frozen);
  btnSpeed.textContent = `${s.speed}×`;
  btnSpeed.classList.toggle('active', s.speed > 1);
  const hFloat = ((worldHours % 24) + 24) % 24;
  const hh = String(Math.floor(hFloat)).padStart(2, '0');
  const mn = String(Math.floor((hFloat % 1) * 60)).padStart(2, '0');
  const icon = hFloat >= 19.0 || hFloat < 5.8 ? '🌙' : hFloat >= 16.8 || hFloat < 7.2 ? '🌇' : '☀';
  btnTime.textContent = `${icon} ${hh}:${mn}`;

  const active = (s.alarms || []).filter((a) => a.active);
  const hasCrit = active.some((a) => a.prio === 1);
  simStatusDot.classList.toggle('crit', hasCrit);
  simStatusDot.classList.toggle('warn', !hasCrit && active.length > 0);
  topAlarmCountEl.textContent = String(active.length);
  btnAlarmPill.classList.toggle('has-crit', hasCrit);
  btnAlarmPill.classList.toggle('has-warn', !hasCrit && active.length > 0);

  const t = s.tons || { on: 0, off: 0, slop: 0 };
  const tot = t.on + t.off + t.slop;
  const score = tot > 1 ? Math.round((t.on / tot) * 100) : 100;
  topScoreValEl.textContent = String(score);
  topScoreValEl.style.color = score >= 90 ? 'var(--ok)' : score >= 70 ? 'var(--warn)' : 'var(--crit)';

  if (document.activeElement !== scenarioSelect) scenarioSelect.value = bridge.currentSessionValue();
  const proc = s.proc && CDU.PROCS[s.proc.id];
  scenarioSub.textContent = proc
    ? `${proc.title}: step ${Math.min(s.proc.i + 1, proc.steps.length)}/${proc.steps.length}${s.proc.complete != null ? ' — COMPLETE' : ''}`
    : (s.session?.title || `Normal operation — ${s.grade}`);
  for (const el of document.querySelectorAll('.host-only button, button.host-only, #scenario-select')) el.disabled = isCoopClient;

  // Plant alerts (SIS trips, PSV lifts) as a banner
  const alert = (s.alerts || []).find((a) => !a.closed);
  if (alert && alert.id !== lastAlertShown) {
    lastAlertShown = alert.id;
    plantAlertEl.className = `plant-alert ${alert.kind === 'sis' ? 'sis' : ''}`;
    plantAlertEl.innerHTML = `<b>${escapeHtml(alert.title)}</b><span>${escapeHtml(alert.msg)}</span><button class="btn-mini" data-id="${alert.id}">OK</button>`;
  } else if (!alert && !plantAlertEl.classList.contains('field')) {
    plantAlertEl.classList.add('hidden');
  }
  if (!inspectorToast.classList.contains('hidden') && inspLive.dataset.equip) inspLive.textContent = liveSummary(inspLive.dataset.equip);
  renderLineup(s);
  updateProximityPrompt();
}

/** Field line-up checklist: trace the line tank → pump → FV-092 before starting P-6001. */
function renderLineup(s) {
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
btnTime.addEventListener('click', () => {
  if (isCoopClient) coop.sendAction('jump_time', 4);
  else worldHours = (worldHours + 4) % 24;
});
btnLabels.addEventListener('click', () => {
  showLabels = !showLabels;
  labelsLayer.classList.toggle('tags-off', !showLabels);
  btnLabels.classList.toggle('active', showLabels);
});
btnLabels.classList.toggle('active', showLabels);
btnSound.addEventListener('click', () => {
  soundEnabled = !soundEnabled;
  btnSound.textContent = soundEnabled ? 'Sound: On' : 'Sound: Off';
  btnSound.classList.toggle('active', soundEnabled);
});
btnBriefing.addEventListener('click', () => showBriefingModal());
btnReset.addEventListener('click', () => bridge.startSession(bridge.currentSessionValue()));
btnOpenDcs.addEventListener('click', () => toggleDcs());
btnAlarmPill.addEventListener('click', () => openDcs('alarms'));
btnCloseDcs.addEventListener('click', () => closeDcs());
$('btn-more').addEventListener('click', () => document.querySelector('.topbar').classList.toggle('show-more'));

btnCoop.addEventListener('click', () => { coopOverlay.classList.toggle('hidden'); syncMovementLock(); });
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
  });
});
btnWalk.addEventListener('click', () => updateCamButtons(sceneCtrl?.setEngineerMode(true) ?? true));

window.addEventListener('keydown', (e) => {
  if (e.target && /INPUT|SELECT|TEXTAREA/.test(e.target.tagName)) return;
  if (e.code === 'Tab') {
    e.preventDefault();
    if (comms.isActive()) comms.tabDown(e.repeat);   // Tab = walkie-talkie only
    return;
  }
  if (e.code === 'KeyQ' && !e.repeat && !e.ctrlKey && !e.metaKey) {
    if (!coopOverlay.classList.contains('hidden') || !$('crew-overlay').classList.contains('hidden')) return;
    toggleDcs();
    return;
  }
  if (e.code === 'Escape') {
    if (!coopOverlay.classList.contains('hidden')) { coopOverlay.classList.add('hidden'); syncMovementLock(); return; }
    if (!$('crew-overlay').classList.contains('hidden')) { closeCrew(); return; }
    if (dcsOpen) { closeDcs(); return; }
    inspectorToast.classList.add('hidden');
  }
  if (e.code === 'Enter' && comms.isActive() && !dcsOpen && coopOverlay.classList.contains('hidden')) {
    e.preventDefault();
    comms.startTyping();
    return;
  }
  if (dcsOpen || !coopOverlay.classList.contains('hidden')) return;
  if (e.code === 'Space' && !isCoopClient) { e.preventDefault(); cmd({ type: 'freeze', on: !S()?.frozen }); }
  if (e.code === 'KeyE') triggerProximityAction();
  if (e.code === 'KeyV') {
    const on = sceneCtrl?.setEngineerMode(!sceneCtrl.getEngineerMode()) ?? true;
    updateCamButtons(on, on ? null : 'overview');
  }
  const camKeys = { Digit1: 'overview', Digit2: 'pumps', Digit3: 'furnace', Digit4: 'column', Digit5: 'condenser', Digit6: 'flare', Digit7: 'controlroom', Digit8: 'utility' };
  if (camKeys[e.code]) document.querySelector(`[data-cam="${camKeys[e.code]}"]`)?.click();
});
window.addEventListener('keyup', (e) => {
  if (e.code === 'Tab') {
    e.preventDefault();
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
  adaptQuality(dtReal);

  if (!sceneCtrl) return;
  // While the DCS covers the screen the 3D plant is not visible: skip rendering
  sceneAccum += dtReal;
  if (dcsOpen) return;
  sceneCtrl.update(v, sceneAccum, now / 1000, worldHours);
  sceneAccum = 0;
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
    const inView = item.visible && item.x >= 24 && item.x <= W - 24 && item.y >= 60 && item.y <= H - 60;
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
