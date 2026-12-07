/**
 * Cooperative Multiplayer Client for CDU-101 3D Refinery Simulator.
 * Communicates with /api/coop/join, /api/coop/sync, and /api/coop/leave on run_sim.py.
 */

export function createCoopClient({
  getPose,
  getSimSnapshot,
  onStateSync,
  onRemotePlayers,
  onHostActions,
  onChatUpdate,
  onStatusChange,
  onVoiceClips,
  onRtcSignals,
  onProfileError,
  onSiteCorrection,
  onConnectionNotice,
  onPulse,
} = {}) {
  let session = null; // { room, playerId, callsign, color, isHost, players, chat }
  let syncTick = 0;
  let lastSiteReply = 0;
  let lastRevApplied = -1;
  let lastVoiceId = 0;
  let lastRtcId = 0;
  let lastChatId = -1;
  const actionQueue = [];
  const chatQueue = [];
  let pendingProfile = null;

  async function postJson(url, body) {
    const resp = await fetch(url, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    if (!resp.ok) {
      const detail = await resp.json().catch(() => null);
      throw Object.assign(new Error(detail?.error || `HTTP ${resp.status}`), { status: resp.status });
    }
    return resp.json();
  }

  function emitStatus() {
    onStatusChange?.(
      session
        ? {
            connected: true,
            room: session.room,
            playerId: session.playerId,
            callsign: session.callsign,
            color: session.color,
            isHost: session.isHost,
            players: session.players || [],
          }
        : { connected: false, players: [] }
    );
  }

  // Host: send the plant snapshot when the DCS state changed (or at least once a second)
  let lastSnapCdu = null;
  let lastSnapAt = 0;
  function hostSnapshot(force) {
    if (!getSimSnapshot) return null;
    const snap = getSimSnapshot();
    if (!snap) return null;
    const now = performance.now();
    if (!force && snap.cdu === lastSnapCdu && now - lastSnapAt < 1000) return null;
    lastSnapCdu = snap.cdu;
    lastSnapAt = now;
    return snap;
  }

  /**
   * One sync round trip. `waitMs` > 0 is a long-poll: the server answers as soon as there is
   * news for us (an operator action for the host, a new plant state for operators, chat, radio).
   */
  async function doSync(waitMs = 0) {
    if (!session) return;
    syncTick += 1;
    const current = session;
    try {
      const payload = {
        room: session.room,
        playerId: session.playerId,
        pose: getPose ? getPose() : { x: 4, z: 12, rotY: 3.14, moving: false },
        poseSeq: syncTick,
        voiceSince: lastVoiceId,
        rtcSince: lastRtcId,
        rtcKey: current.rtcKey,
        knownRev: lastRevApplied,
        chatLatest: lastChatId,
        waitMs,
      };
      if (session.isHost) {
        const snap = hostSnapshot(false);
        if (snap) payload.simSnapshot = snap;
      }
      if (!session.isHost && actionQueue.length > 0) {
        payload.actions = actionQueue.splice(0, actionQueue.length);
      }
      if (pendingProfile) {
        payload.profile = pendingProfile;
        pendingProfile = null;
      }
      if (chatQueue.length > 0) {
        payload.chatOut = chatQueue.splice(0, chatQueue.length);
      }

      const data = await postJson('/api/coop/sync', payload);
      if (session !== current) return;
      onConnectionNotice?.('');
      session.isHost = Boolean(data.isHost);
      session.players = data.players || [];
      session.slots = data.slots || session.slots;
      if (data.profileError) onProfileError?.(data.profileError);
      // Two requests can overlap (long-poll + push), so never step back to an older chat list
      const chatChanged = Array.isArray(data.chat) && Number(data.chatLatest ?? -1) > lastChatId;
      if (chatChanged) {
        session.chat = data.chat;
        lastChatId = Number(data.chatLatest ?? -1);
      }

      if (session.isHost && Array.isArray(data.pendingActions) && data.pendingActions.length > 0) {
        onHostActions?.(data.pendingActions);
      }
      if (!session.isHost && data.simSnapshot && data.rev > lastRevApplied) {
        lastRevApplied = data.rev;
        onStateSync?.(data.simSnapshot);
      }

      if (Array.isArray(data.voice) && data.voice.length > 0) {
        const fresh = data.voice.filter((v) => v.id > lastVoiceId);
        if (fresh.length) onVoiceClips?.(fresh);
      }
      if (typeof data.voiceLatestId === 'number') lastVoiceId = Math.max(lastVoiceId, data.voiceLatestId);

      onRemotePlayers?.(session.players, session.playerId);
      if (payload.poseSeq > lastSiteReply) {
        lastSiteReply = payload.poseSeq;
        if (data.siteCorrection) onSiteCorrection?.(data.siteCorrection);
      }
      for (const signal of data.rtcSignals || []) {
        if (signal.id <= lastRtcId) continue;
        lastRtcId = signal.id;
        onRtcSignals?.(signal);
      }
      if (chatChanged) onChatUpdate?.(session.chat);
      emitStatus();
    } catch (err) {
      if (session !== current) return;
      if (err.status === 404) {
        const room = current.room;
        void leave();
        onConnectionNotice?.(`Room ${room} ended. Open Crew radio to rejoin or host a new shift.`, room);
      } else {
        onConnectionNotice?.('Crew connection interrupted · Reconnecting…');
      }
      throw err;
    }
  }

  // Long-poll loop: one request always open; the next starts right after the reply
  let loopId = 0;
  async function pollLoop(id) {
    while (session && id === loopId) {
      const t0 = performance.now();
      let failed = false;
      try { await doSync(250); } catch { failed = true; }
      if (!session || id !== loopId) return;
      onPulse?.();
      // keep poses flowing at least ~8x/s, back off after errors. In a background tab timers are
      // slowed to ≥1 s (even 1 min), so there the server-side wait alone paces the loop.
      if (failed) await new Promise((r) => setTimeout(r, 1000));
      else if (!document.hidden) await new Promise((r) => setTimeout(r, Math.max(40, 120 - (performance.now() - t0))));
    }
  }

  // Immediate push (actions, chat, new host state) alongside the open long-poll
  let pushInFlight = false;
  let pushAgain = false;
  async function pushNow() {
    if (!session) return;
    if (pushInFlight) { pushAgain = true; return; }
    pushInFlight = true;
    try {
      do {
        pushAgain = false;
        try { await doSync(0); } catch { /* the poll loop reports and retries */ }
      } while (pushAgain && session);
    } finally {
      pushInFlight = false;
    }
  }

  async function join({ room = '', name = 'Operator', roleKey = 'field', look = null } = {}) {
    if (session) await leave();
    const resp = await fetch('/api/coop/join', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ room, name, roleKey, look }),
    });
    const data = await resp.json().catch(() => ({}));
    if (!resp.ok) throw new Error(data.error || `HTTP ${resp.status}`);
    onConnectionNotice?.('');
    lastRevApplied = -1;
    lastVoiceId = Number(data.voiceLatestId || 0);
    lastRtcId = 0;
    lastChatId = -1;
    session = {
      room: data.room,
      playerId: data.playerId,
      rtcKey: data.rtcKey,
      callsign: data.callsign,
      color: data.color,
      isHost: Boolean(data.isHost),
      players: data.players || [],
      slots: data.slots || null,
      chat: data.chat || [],
    };
    if (!session.isHost && data.simSnapshot) {
      lastRevApplied = data.rev;
      onStateSync?.(data.simSnapshot);
    }
    onRemotePlayers?.(session.players, session.playerId);
    onChatUpdate?.(session.chat);
    emitStatus();

    lastSnapCdu = null;
    loopId += 1;
    void pollLoop(loopId);
    return session;
  }

  async function leave() {
    loopId += 1;
    if (!session) return;
    const old = session;
    session = null;
    actionQueue.length = 0;
    chatQueue.length = 0;
    onRemotePlayers?.([], null);
    emitStatus();
    try {
      await postJson('/api/coop/leave', { room: old.room, playerId: old.playerId });
    } catch {
      // Ignore disconnect errors
    }
  }

  function sendAction(type, payload) {
    if (!session || session.isHost) return false;
    actionQueue.push({ type, payload });
    void pushNow();
    return true;
  }

  function sendChat(text) {
    if (!session) return false;
    const clean = String(text || '').trim();
    if (!clean) return false;
    chatQueue.push(clean);
    void pushNow();
    return true;
  }

  async function rescue(action, target) {
    const current = session;
    if (!current?.rtcKey) return false;
    await postJson('/api/coop/rescue', {
      room: current.room, playerId: current.playerId, rtcKey: current.rtcKey, action, target,
    });
    if (session === current) void pushNow();
    return session === current;
  }

  async function sendRtc(to, description) {
    const current = session;
    if (!current?.rtcKey) return false;
    await postJson('/api/coop/rtc', {
      room: current.room, playerId: current.playerId, rtcKey: current.rtcKey,
      to, type: description.type, sdp: description.sdp,
    });
    return session === current;
  }

  /** Upload a push-to-talk clip (Blob from MediaRecorder). */
  async function sendVoice(blob, durationMs) {
    const current = session;
    if (!current || !blob || blob.size === 0) return false;
    const buf = new Uint8Array(await blob.arrayBuffer());
    let bin = '';
    for (let i = 0; i < buf.length; i += 0x8000) {
      bin += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000));
    }
    try {
      if (session !== current) return false;
      await postJson('/api/coop/voice', {
        room: current.room,
        playerId: current.playerId,
        mime: blob.type || 'audio/webm',
        audio: btoa(bin),
        durationMs: Math.round(durationMs),
      });
      void pushNow();
      return true;
    } catch (err) {
      console.warn('Voice upload failed:', err);
      return false;
    }
  }

  window.addEventListener('beforeunload', () => {
    if (!session) return;
    const blob = new Blob(
      [JSON.stringify({ room: session.room, playerId: session.playerId })],
      { type: 'application/json' }
    );
    navigator.sendBeacon?.('/api/coop/leave', blob);
  });

  return {
    join,
    leave,
    sendAction,
    sendChat,
    sendVoice,
    sendRtc,
    rescue,
    /** Host: a fresh plant state is ready — send it now instead of waiting for the poll. */
    pushState: () => { if (session?.isHost) void pushNow(); },
    pushPose: () => { if (session) void pushNow(); },
    updateProfile: (p) => { if (session) { pendingProfile = p; void pushNow(); } },
    isConnected: () => Boolean(session),
    isHost: () => Boolean(session?.isHost),
    getSession: () => session,
  };
}
