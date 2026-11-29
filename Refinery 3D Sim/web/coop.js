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
  onProfileError,
  onConnectionNotice,
} = {}) {
  let session = null; // { room, playerId, callsign, color, isHost, players, chat }
  let syncTimer = null;
  let syncInFlight = false;
  let syncTick = 0;
  let lastRevApplied = -1;
  let lastVoiceId = 0;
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
      throw Object.assign(new Error(`HTTP ${resp.status}`), { status: resp.status });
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

  async function doSync() {
    if (!session || syncInFlight) return;
    syncInFlight = true;
    syncTick += 1;
    const current = session;
    try {
      const payload = {
        room: session.room,
        playerId: session.playerId,
        pose: getPose ? getPose() : { x: 4, z: 12, rotY: 3.14, moving: false },
        voiceSince: lastVoiceId,
        knownRev: lastRevApplied,
        chatLatest: lastChatId,
      };
      if (session.isHost && syncTick % 2 === 1 && getSimSnapshot) {
        payload.simSnapshot = getSimSnapshot();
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
      const chatChanged = Array.isArray(data.chat);
      if (chatChanged) {
        session.chat = data.chat;
        lastChatId = Number(data.chatLatest ?? -1);
      }

      if (session.isHost && Array.isArray(data.pendingActions) && data.pendingActions.length > 0) {
        onHostActions?.(data.pendingActions);
      }
      if (!session.isHost && data.simSnapshot && data.rev !== lastRevApplied) {
        lastRevApplied = data.rev;
        onStateSync?.(data.simSnapshot);
      }

      if (Array.isArray(data.voice) && data.voice.length > 0) {
        const fresh = data.voice.filter((v) => v.id > lastVoiceId);
        if (fresh.length) onVoiceClips?.(fresh);
      }
      if (typeof data.voiceLatestId === 'number') lastVoiceId = Math.max(lastVoiceId, data.voiceLatestId);

      onRemotePlayers?.(session.players, session.playerId);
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
    } finally {
      syncInFlight = false;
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
    lastChatId = -1;
    session = {
      room: data.room,
      playerId: data.playerId,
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

    if (syncTimer) clearInterval(syncTimer);
    syncTimer = setInterval(doSync, 250);
    return session;
  }

  async function leave() {
    if (syncTimer) {
      clearInterval(syncTimer);
      syncTimer = null;
    }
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
    void doSync();
    return true;
  }

  function sendChat(text) {
    if (!session) return false;
    const clean = String(text || '').trim();
    if (!clean) return false;
    chatQueue.push(clean);
    void doSync();
    return true;
  }

  /** Upload a push-to-talk clip (Blob from MediaRecorder). */
  async function sendVoice(blob, durationMs) {
    if (!session || !blob || blob.size === 0) return false;
    const buf = new Uint8Array(await blob.arrayBuffer());
    let bin = '';
    for (let i = 0; i < buf.length; i += 0x8000) {
      bin += String.fromCharCode.apply(null, buf.subarray(i, i + 0x8000));
    }
    try {
      await postJson('/api/coop/voice', {
        room: session.room,
        playerId: session.playerId,
        mime: blob.type || 'audio/webm',
        audio: btoa(bin),
        durationMs: Math.round(durationMs),
      });
      void doSync();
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
    updateProfile: (p) => { if (session) { pendingProfile = p; void doSync(); } },
    isConnected: () => Boolean(session),
    isHost: () => Boolean(session?.isHost),
    getSession: () => session,
  };
}
