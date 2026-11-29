/**
 * Crew communications for co-op: side chat panel (like online games),
 * speech bubbles above players' heads, and push-to-talk walkie-talkie voice.
 *
 * Voice works "walkie-talkie style": hold Tab (or the mic button) to record,
 * release to transmit. Clips go through the existing co-op server, so it
 * works anywhere the game is hosted (Render, LAN, localhost) without WebRTC.
 */

const BUBBLE_SEC = 6;
const MAX_TALK_MS = 15000;
const HOLD_TO_TALK_MS = 150;

function escapeHtml(text) {
  return String(text ?? '').replace(/[&<>"']/g, (ch) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]));
}

export function createCrewComms({ coop, getScene, ensureAudio, labelsLayer, onTypingChange }) {
  const panel = document.getElementById('game-chat');
  const logEl = document.getElementById('gc-log');
  const inputEl = document.getElementById('gc-input');
  const pttBtn = document.getElementById('gc-ptt');
  const roomEl = document.getElementById('gc-room');
  const pttIndicator = document.getElementById('ptt-indicator');

  let players = [];
  let selfId = null;
  let lastMsgId = 0;
  let typing = false;
  let lastActivity = 0;
  const bubbles = new Map(); // playerId -> { el, text, until, kind }
  const remoteTalking = new Set();
  const speakingUntil = new Map(); // playerId -> timestamp (incoming clip playing)

  // ---------------------------------------------------------------- chat panel
  function colorFor(msg) {
    if (msg.from === 'SYSTEM') return '#94a3b8';
    const p = players.find((q) => q.playerId === msg.playerId || q.callsign === msg.callsign);
    return p?.color || '#e2e8f0';
  }

  function renderLog(chat) {
    logEl.innerHTML = (chat || []).slice(-30).map((m) => {
      if (m.from === 'SYSTEM') return `<div class="gc-line gc-sys">${escapeHtml(m.text)}</div>`;
      const col = colorFor(m);
      return `<div class="gc-line"><span class="gc-cs" style="color:${col}">[${escapeHtml(m.callsign)}] ${escapeHtml(m.from)}:</span> ${escapeHtml(m.text)}</div>`;
    }).join('');
    logEl.scrollTop = logEl.scrollHeight;
  }

  function wake() {
    lastActivity = performance.now();
    panel.classList.remove('idle');
  }

  function onChat(chat) {
    renderLog(chat);
    let newest = lastMsgId;
    for (const m of chat || []) {
      const id = Number(m.id || 0);
      if (id <= lastMsgId) continue;
      newest = Math.max(newest, id);
      if (m.from !== 'SYSTEM' && m.playerId && !String(m.text).startsWith('📻')) {
        showBubble(m.playerId, m.text, 'chat');
      }
      wake();
    }
    lastMsgId = newest;
  }

  function onPlayers(list, self) {
    players = list || [];
    selfId = self;
    remoteTalking.clear();
    for (const p of players) {
      if (p.playerId !== self && p.pose?.talking) remoteTalking.add(p.playerId);
    }
  }

  function onStatus(status) {
    panel.classList.toggle('hidden', !status.connected);
    if (status.connected) {
      roomEl.textContent = status.room;
      selfId = status.playerId;
    } else {
      lastMsgId = 0;
      stopTalking(false);
    }
  }

  function startTyping() {
    if (!coop.isConnected()) return false;
    typing = true;
    panel.classList.add('typing');
    wake();
    inputEl.focus();
    onTypingChange?.(true);
    return true;
  }

  function stopTyping() {
    typing = false;
    panel.classList.remove('typing');
    inputEl.blur();
    onTypingChange?.(false);
  }

  document.getElementById('gc-collapse')?.addEventListener('click', () => {
    panel.classList.toggle('collapsed');
  });

  inputEl.addEventListener('focus', () => {
    if (!typing) startTyping();
  });
  inputEl.addEventListener('blur', () => {
    if (typing) stopTyping();
  });
  inputEl.addEventListener('keydown', (e) => {
    e.stopPropagation();
    if (e.key === 'Enter') {
      e.preventDefault();
      const text = inputEl.value.trim();
      if (text) coop.sendChat(text);
      inputEl.value = '';
      stopTyping();
    } else if (e.key === 'Escape') {
      e.preventDefault();
      inputEl.value = '';
      stopTyping();
    }
  });

  // ------------------------------------------------------------------ bubbles
  function showBubble(playerId, text, kind, seconds = BUBBLE_SEC) {
    let b = bubbles.get(playerId);
    if (!b) {
      const el = document.createElement('div');
      el.className = 'chat-bubble';
      labelsLayer.appendChild(el);
      b = { el };
      bubbles.set(playerId, b);
    }
    b.text = text;
    b.kind = kind;
    b.until = performance.now() + seconds * 1000;
    b.el.textContent = text.length > 90 ? `${text.slice(0, 88)}…` : text;
    b.el.classList.toggle('voice', kind !== 'chat');
  }

  /** Position bubbles above heads; `items` come from scene.getProjectedLabels(). */
  function updateBubbles(items, hidden) {
    const now = performance.now();
    const pos = new Map();
    for (const it of items) {
      if (it.isRemote && it.playerId) pos.set(it.playerId, it);
      else if (it.id === 'OP-01' && selfId) pos.set(selfId, it);
    }
    // Live "transmitting" bubbles for teammates holding their PTT and for clips being played
    for (const pid of remoteTalking) {
      if (!speakingUntil.has(pid)) showBubble(pid, '🎙 transmitting…', 'voice', 0.5);
    }
    for (const [pid, until] of speakingUntil) {
      if (now > until) speakingUntil.delete(pid);
      else showBubble(pid, '🔊 speaking on radio…', 'voice', 0.4);
    }
    if (talking && selfId) showBubble(selfId, '🎙 transmitting…', 'voice', 0.4);

    for (const [pid, b] of bubbles) {
      const it = pos.get(pid);
      const alive = now < b.until;
      if (!alive) {
        b.el.remove();
        bubbles.delete(pid);
        continue;
      }
      const inView = !hidden && it && it.visible && it.x > 20 && it.x < window.innerWidth - 20 && it.y > 70 && it.y < window.innerHeight - 40;
      b.el.classList.toggle('hidden', !inView);
      if (inView) {
        const fade = Math.min(1, (b.until - now) / 600);
        b.el.style.opacity = String(fade);
        b.el.style.transform = `translate3d(${it.x.toFixed(0)}px, ${(it.y - 26).toFixed(0)}px, 0) translate(-50%, -100%)`;
      }
    }
    if (!typing && now - lastActivity > 12000) panel.classList.add('idle');
  }

  // ------------------------------------------------------- push-to-talk voice
  let micStream = null;
  let recorder = null;
  let chunks = [];
  let recStart = 0;
  let talking = false;
  let maxTimer = null;
  let holdTimer = null;
  let tabHeld = false;

  function squelch(open) {
    const ctx = ensureAudio();
    if (!ctx) return;
    const t0 = ctx.currentTime + 0.01;
    const len = Math.floor(ctx.sampleRate * 0.12);
    const buf = ctx.createBuffer(1, len, ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * (1 - i / len);
    const src = ctx.createBufferSource();
    src.buffer = buf;
    const bp = ctx.createBiquadFilter();
    bp.type = 'bandpass';
    bp.frequency.value = 2200;
    bp.Q.value = 0.8;
    const g = ctx.createGain();
    g.gain.value = 0.12;
    src.connect(bp).connect(g).connect(ctx.destination);
    src.start(t0);
    // "Roger" beep
    const osc = ctx.createOscillator();
    osc.type = 'square';
    osc.frequency.value = open ? 1200 : 900;
    const og = ctx.createGain();
    og.gain.setValueAtTime(0.0001, t0);
    og.gain.exponentialRampToValueAtTime(0.05, t0 + 0.01);
    og.gain.exponentialRampToValueAtTime(0.0001, t0 + 0.09);
    osc.connect(og).connect(ctx.destination);
    osc.start(t0);
    osc.stop(t0 + 0.1);
  }

  function setIndicator(text, error = false) {
    pttIndicator.textContent = text;
    pttIndicator.classList.toggle('error', error);
    pttIndicator.classList.remove('hidden');
  }

  async function startTalking() {
    if (talking || !coop.isConnected()) return;
    if (!window.isSecureContext || !navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      setIndicator('Voice needs HTTPS (works on Render or localhost)', true);
      setTimeout(() => pttIndicator.classList.add('hidden'), 3000);
      return;
    }
    talking = true;
    getScene()?.setLocalTalking(true);
    setIndicator('🔴 TRANSMITTING… release to send');
    squelch(true);
    try {
      if (!micStream) {
        micStream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true } });
      }
    } catch {
      talking = false;
      getScene()?.setLocalTalking(false);
      setIndicator('Microphone blocked — allow mic access to use the radio', true);
      setTimeout(() => pttIndicator.classList.add('hidden'), 3500);
      return;
    }
    if (!talking) return; // released while the permission prompt was open
    const types = ['audio/webm;codecs=opus', 'audio/ogg;codecs=opus', 'audio/mp4', 'audio/webm'];
    const mimeType = types.find((t) => MediaRecorder.isTypeSupported?.(t)) || '';
    recorder = new MediaRecorder(micStream, mimeType ? { mimeType, audioBitsPerSecond: 24000 } : undefined);
    chunks = [];
    recorder.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
    const rec = recorder;
    rec.onstop = async () => {
      const dur = performance.now() - recStart;
      if (rec.discard || dur < 350 || chunks.length === 0) return;
      const blob = new Blob(chunks, { type: rec.mimeType || 'audio/webm' });
      const ok = await coop.sendVoice(blob, dur);
      if (!ok) {
        setIndicator('Radio message failed to send', true);
        setTimeout(() => pttIndicator.classList.add('hidden'), 2500);
      }
    };
    recStart = performance.now();
    recorder.start();
    maxTimer = setTimeout(() => stopTalking(true), MAX_TALK_MS);
  }

  function stopTalking(send = true) {
    if (!talking) return;
    talking = false;
    clearTimeout(maxTimer);
    getScene()?.setLocalTalking(false);
    pttIndicator.classList.add('hidden');
    squelch(false);
    if (recorder && recorder.state === 'recording') {
      recorder.discard = !send;
      recorder.stop();
    }
  }

  // Incoming clips play one after another through a radio-style filter
  const playQueue = [];
  let playing = false;
  function onVoice(clips) {
    for (const c of clips) playQueue.push(c);
    if (!playing) playNext();
  }

  function playNext() {
    const clip = playQueue.shift();
    if (!clip) {
      playing = false;
      return;
    }
    playing = true;
    const ctx = ensureAudio();
    const audio = new Audio(`data:${clip.mime};base64,${clip.audio}`);
    const durMs = Math.max(800, Number(clip.durationMs || 2000));
    speakingUntil.set(clip.playerId, performance.now() + durMs + 400);
    wake();
    let routed = false;
    if (ctx) {
      try {
        const src = ctx.createMediaElementSource(audio);
        const hp = ctx.createBiquadFilter();
        hp.type = 'highpass';
        hp.frequency.value = 320;
        const lp = ctx.createBiquadFilter();
        lp.type = 'lowpass';
        lp.frequency.value = 3200;
        const shaper = ctx.createWaveShaper();
        const curve = new Float32Array(256);
        for (let i = 0; i < 256; i++) {
          const x = (i / 128) - 1;
          curve[i] = Math.tanh(x * 2.2);
        }
        shaper.curve = curve;
        const g = ctx.createGain();
        g.gain.value = 1.1;
        src.connect(hp).connect(lp).connect(shaper).connect(g).connect(ctx.destination);
        routed = true;
      } catch {
        routed = false;
      }
    }
    void routed;
    squelch(true);
    const done = () => {
      squelch(false);
      speakingUntil.delete(clip.playerId);
      setTimeout(playNext, 250);
    };
    audio.onended = done;
    audio.onerror = done;
    setTimeout(() => {
      audio.play().catch(done);
    }, 140);
  }

  // Tab = walkie-talkie only: hold to talk, release to send (co-op)
  function tabDown(repeat) {
    if (repeat || tabHeld) return;
    tabHeld = true;
    clearTimeout(holdTimer);
    // short delay so an accidental tap does not open the mic
    holdTimer = setTimeout(() => { if (tabHeld) startTalking(); }, HOLD_TO_TALK_MS);
  }

  function tabUp() {
    if (!tabHeld) return;
    tabHeld = false;
    clearTimeout(holdTimer);
    if (talking) stopTalking(true);
  }

  pttBtn.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    startTalking();
  });
  for (const ev of ['pointerup', 'pointerleave', 'pointercancel']) {
    pttBtn.addEventListener(ev, () => stopTalking(true));
  }
  window.addEventListener('blur', () => {
    tabHeld = false;
    stopTalking(true);
  });

  return {
    onChat,
    onPlayers,
    onStatus,
    onVoice,
    startTyping,
    isTyping: () => typing,
    isActive: () => coop.isConnected(),
    tabDown,
    tabUp,
    startTalking: () => startTalking(),
    stopTalking: () => stopTalking(true),
    updateBubbles,
  };
}
