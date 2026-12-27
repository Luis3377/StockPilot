import { toolEvents } from './events';
import type { Demo } from './demo';

type Listeners = {
  started(): void;
  ended(message: string): void;
  caption(speaker: 'You' | 'StockPilot', delta: string): void;
  changed(error?: string): void;
};

export function connect(pass: string, demo: Demo, audio: HTMLAudioElement, ui: Listeners) {
  const controller = new AbortController();
  const { signal } = controller;
  let peer: RTCPeerConnection | undefined;
  let channel: RTCDataChannel | undefined;
  let mic: MediaStream | undefined;
  let ready = false;
  let grace: number | undefined;
  let timer = window.setTimeout(() => end('Connection timed out.'), 35000);

  function release() {
    window.clearTimeout(grace);
    channel?.close();
    peer?.close();
  }
  function end(message = 'Call ended. Microphone off.') {
    if (signal.aborted) return;
    controller.abort();
    window.clearTimeout(timer);
    mic?.getTracks().forEach(t => t.stop());
    audio.pause();
    audio.srcObject = null;
    if (ready && channel?.readyState === 'open') {
      grace = window.setTimeout(release, 3000);
      try { channel.send(JSON.stringify({ type: 'session.close' })); } catch { release(); }
    } else release();
    ui.ended(message);
  }
  const handle = toolEvents(demo, command => channel!.send(JSON.stringify(command)), ui.changed, end);
  function receive({ data }: MessageEvent) {
    try {
      const msg = JSON.parse(data);
      if (msg.type === 'session.closed') {
        ready = false;
        if (signal.aborted) release();
        else end();
        return;
      }
      if (signal.aborted) return;
      if (msg.type === 'error' || msg.event?.type === 'response.failed') return end('Voice unavailable. Call stopped.');
      if (msg.type === 'session.started' && !ready) {
        ready = true;
        window.clearTimeout(timer);
        timer = window.setTimeout(() => end('Three-minute test finished.'), 180000);
        ui.started();
      }
      if (!ready) return;
      if (msg.type === 'response.event') handle(msg);
      if (typeof msg.delta === 'string') {
        if (msg.type === 'session.input_transcript.delta') ui.caption('You', msg.delta);
        if (msg.type === 'session.output_transcript.delta') ui.caption('StockPilot', msg.delta);
      }
    } catch { end('Voice connection interrupted.'); }
  }

  async function start() {
    const pc = peer = new RTCPeerConnection();
    pc.onconnectionstatechange = () => {
      if (['disconnected', 'closed', 'failed'].includes(pc.connectionState)) end('Connection lost. Microphone off.');
    };
    pc.ontrack = e => {
      if (signal.aborted) return;
      audio.srcObject = new MediaStream([e.track]);
      audio.play().catch(() => end('Audio playback blocked. Check your browser permissions.'));
    };
    const stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true }, video: false });
    if (signal.aborted) { stream.getTracks().forEach(t => t.stop()); return; }
    mic = stream;
    for (const track of stream.getAudioTracks()) {
      track.onended = () => end('Microphone disconnected.');
      pc.addTrack(track, stream);
    }
    channel = pc.createDataChannel('oai-events');
    channel.onmessage = receive;
    channel.onclose = channel.onerror = () => end('Connection lost. Microphone off.');
    await pc.setLocalDescription(await pc.createOffer());
    if (pc.iceGatheringState !== 'complete') {
      await new Promise<void>((resolve, reject) => {
        signal.throwIfAborted();
        signal.addEventListener('abort', () => reject(signal.reason), { once: true });
        pc.onicegatheringstatechange = () => { if (pc.iceGatheringState === 'complete') resolve(); };
      });
    }
    signal.throwIfAborted();
    if (!pc.localDescription?.sdp) return end('Could not create a voice connection.');
    const response = await fetch('/voice/session', { method: 'POST', signal, redirect: 'error',
      headers: { 'Content-Type': 'application/sdp', Authorization: 'Bearer ' + pass }, body: pc.localDescription.sdp });
    if (!response.ok) return end(response.status === 409 ? 'This trial has already been used.' : 'Call could not start. Check trial access.');
    const { sdp } = await response.json();
    signal.throwIfAborted();
    await pc.setRemoteDescription({ type: 'answer', sdp });
  }
  window.addEventListener('pagehide', () => end(), { signal });
  document.addEventListener('visibilitychange', () => { if (document.hidden) end(); }, { signal });
  start().catch(error => end(error?.name === 'NotAllowedError' ? 'Microphone permission denied.' : 'Could not connect. Microphone off.'));
  return () => end();
}
