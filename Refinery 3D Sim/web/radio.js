// Audio travels between browsers. The co-op service only forwards connection descriptions.
const ICE_SERVERS = [{ urls: 'stun:stun.l.google.com:19302' }];
const ICE_GATHER_MS = 2500;

function waitForIce(pc) {
  if (pc.iceGatheringState === 'complete' || pc.signalingState === 'closed') return Promise.resolve();
  return new Promise((resolve) => {
    const finish = () => {
      clearTimeout(timer);
      pc.removeEventListener('icegatheringstatechange', check);
      pc.removeEventListener('signalingstatechange', check);
      resolve();
    };
    const check = () => {
      if (pc.iceGatheringState === 'complete' || pc.signalingState === 'closed') finish();
    };
    const timer = setTimeout(finish, ICE_GATHER_MS);
    pc.addEventListener('icegatheringstatechange', check);
    pc.addEventListener('signalingstatechange', check);
  });
}

export function createLiveRadio({ sendSignal }) {
  const peers = new Map();
  let currentTrack = null;
  let selfId = null;
  let teammates = [];

  function closePeer(peer) {
    peer.audio.pause();
    peer.audio.srcObject = null;
    peer.pc.close();
    peers.delete(peer.id);
  }

  function reset() {
    if (currentTrack) currentTrack.enabled = false;
    for (const peer of peers.values()) closePeer(peer);
    teammates = [];
    currentTrack = null;
    selfId = null;
  }

  function startPlayback(peer) {
    if (peer.audio.srcObject) peer.audio.play().catch(() => {});
  }

  function makePeer(id) {
    const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS });
    const audio = new Audio();
    const peer = {
      id, pc, audio, sender: null, work: Promise.resolve(),
      initiator: selfId < id,
    };
    peers.set(id, peer);
    pc.ontrack = ({ track, streams }) => {
      if (track.kind !== 'audio' || peers.get(id) !== peer) return;
      audio.srcObject = streams[0] ?? new MediaStream([track]);
      startPlayback(peer);
    };
    return peer;
  }

  function enqueue(peer, operation) {
    peer.work = peer.work.then(() => {
      if (peers.get(peer.id) === peer) return operation();
    }).catch((error) => {
      // Clip mode stays available when a network or browser cannot negotiate.
      console.warn('Live radio connection failed:', error.message);
    });
  }

  async function publish(peer, description) {
    await peer.pc.setLocalDescription(description);
    await waitForIce(peer.pc);
    if (peers.get(peer.id) === peer) await sendSignal(peer.id, peer.pc.localDescription);
  }

  function onPlayers(list, id) {
    if (selfId !== id) reset();
    selfId = id;
    teammates = id ? list.map((player) => player.playerId).filter((other) => other !== id) : [];
    for (const peer of peers.values()) {
      if (!teammates.includes(peer.id)) closePeer(peer);
    }
    if (!selfId || !window.isSecureContext || !window.RTCPeerConnection) return;
    for (const other of teammates) {
      if (peers.has(other)) continue;
      try {
        const peer = makePeer(other);
        if (!peer.initiator) continue;
        peer.sender = peer.pc.addTransceiver('audio', { direction: 'sendrecv' }).sender;
        enqueue(peer, async () => {
          if (currentTrack) await peer.sender.replaceTrack(currentTrack);
          await publish(peer, await peer.pc.createOffer());
        });
      } catch (error) {
        console.warn('Live radio unavailable:', error.message);
      }
    }
  }

  function onSignal({ from, type, sdp }) {
    const peer = peers.get(from);
    if (!peer || peer.initiator !== (type === 'answer')) return;
    enqueue(peer, async () => {
      const { pc } = peer;
      if (type === 'answer' && pc.signalingState !== 'have-local-offer') return;
      if (type === 'offer' && pc.signalingState !== 'stable') return;
      await pc.setRemoteDescription({ type, sdp });
      if (type === 'offer') {
        const channel = pc.getTransceivers().find((transceiver) => transceiver.receiver.track.kind === 'audio');
        if (!channel) return;
        channel.direction = 'sendrecv';
        peer.sender = channel.sender;
        if (currentTrack) await peer.sender.replaceTrack(currentTrack);
        await publish(peer, await pc.createAnswer());
      }
    });
  }

  async function attachMic(track) {
    currentTrack = track;
    await Promise.allSettled([...peers.values()].map((peer) => peer.sender?.replaceTrack(track)));
  }

  return {
    onPlayers, onSignal, attachMic, reset,
    resumePlayback: () => { for (const peer of peers.values()) startPlayback(peer); },
    isReady: (track) => Boolean(teammates.length && teammates.every((id) => {
      const peer = peers.get(id);
      return peer?.pc.connectionState === 'connected' && peer.sender?.track === track;
    })),
  };
}
