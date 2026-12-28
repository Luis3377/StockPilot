// Ask transport adapted from the isolated owner trial (cca26b3). Session
// creation, renewals and close now belong to the signed-in gateway (§9).
import type { CalcContext } from '../insights/calculations';
import { salesEnabled } from '../lib/modes';
import { formatQuote, type Quote } from '../ai/assistant/quote';
import { hasContinuity, type Gateway, type Status } from '../ai/assistant/gateway';
import type { Card } from '../ai/assistant/drafts';
import { ToolSession } from '../ai/assistant/session';
import { Transcript, type VoiceTurn } from './transcript';
import { toolEvents } from './events';

export type VoiceState = {
  phase: 'Connecting' | 'Listening' | 'Thinking' | 'Speaking' | 'Reconnecting';
  muted: boolean;
  seconds: number;
  finalBlock: boolean;
  turns: VoiceTurn[];
  cards: Card[];
};
type Options = {
  quote?: Quote;
  gateway: Gateway; status: Status; ctx: CalcContext; dataset: string; audio: HTMLAudioElement;
  cards: Card[]; update: (state: VoiceState) => void;
  settled: (result?: Promise<unknown>) => void;
  ended: (state: VoiceState, message: string, busy: boolean) => void;
};
export function availableSeconds(s: Status) {
  const v = s.allowance.voiceSeconds;
  if (!v || ![v.day, v.month].every(b => Number.isSafeInteger(b?.limit) && Number.isSafeInteger(b?.used) && b.used >= 0) ||
      !s.features.voice || !s.limits.voice || s.voiceReason) return 0;
  const value = Math.min(v.day.limit - v.day.used, v.month.limit - v.month.used, s.limits.voice.maxCallSeconds);
  return Number.isSafeInteger(value) && value >= s.limits.voice.blockSeconds ? value : 0;
}
export function beginVoice({ quote, gateway, status, ctx, dataset, audio, cards, update, ended, settled }: Options) {
  if (dataset !== 'demo' || !status.enabled || !availableSeconds(status) || status.consent.given !== status.consent.required) {
    throw Error('Voice unavailable');
  }
  if (quote && !hasContinuity(status)) throw Error('continuity_off');
  const contextText = quote && formatQuote(quote);
  const transcript = new Transcript();
  let tools = new ToolSession(ctx, cards);
  const controller = new AbortController();
  const { signal } = controller;
  const state: VoiceState = { phase: 'Connecting', muted: false, seconds: availableSeconds(status), finalBlock: false, turns: [], cards };
  let peer: RTCPeerConnection | undefined, channel: RTCDataChannel | undefined, mic: MediaStream | undefined;
  let callId = '', starting = false, ready = false, renewing = false;
  let until = 0, reserved = 0, remaining = 0, max = status.limits.voice!.maxCallSeconds;
  let reconnect: number | undefined, silence: number | undefined;
  const bus = typeof BroadcastChannel === 'function' ? new BroadcastChannel('stockpilot.voice') : null;
  const timeout = window.setTimeout(() => end('Voice connection timed out.'), 35000);
  const ticker = window.setInterval(tick, 250);
  // Caption deltas can finish well before WebRTC playout. Sample the inbound
  // audio level without routing the audio through a second playback graph.
  let sampling = false, sounding = false, measured = false, lastSound = 0;
  const meter = window.setInterval(async () => {
    if (!ready || !peer?.getStats || sampling || signal.aborted || reconnect || audio.muted) return;
    sampling = true;
    try {
      const stats = await peer.getStats();
      if (signal.aborted || audio.muted || reconnect) return;
      let level = -1;
      stats.forEach(r => {
        if (r.type === 'inbound-rtp' && (r.kind ?? r.mediaType) === 'audio' && Number.isFinite(r.audioLevel))
          level = Math.max(level, r.audioLevel);
      });
      if (level < 0) { measured = false; return; }
      measured = true;
      if (level > 0.006) {
        lastSound = performance.now();
        if (!sounding) { sounding = true; show('Speaking'); }
      } else if (performance.now() - lastSound > 550 && state.phase === 'Speaking') {
        sounding = false;
        show('Listening');
      }
    } catch { measured = false; } // Keep Interrupt available if levels are unavailable.
    finally { sampling = false; }
  }, 100);

  function show(phase = state.phase) {
    if (signal.aborted) return;
    state.phase = reconnect ? 'Reconnecting' : sounding && !audio.muted ? 'Speaking' : phase;
    state.cards = tools.cards;
    update({ ...state });
  }
  function closeServer(id: string) {
    return gateway.voice('close', { callId: id }, AbortSignal.timeout(12000), status.consent.required).catch(async error => {
      if (error.message !== 'not_found') throw error;
      // A second tab already ended this specific call. Refresh rather than
      // reusing its reserved seconds or closing a newer call.
      const current = await gateway.status(AbortSignal.timeout(8000));
      return { allowance: current.allowance };
    });
  }
  function end(message = 'Call ended. Microphone off.', busy = false) {
    if (signal.aborted) return;
    controller.abort();
    clearInterval(ticker);
    clearInterval(meter);
    [timeout, reconnect, silence].forEach(t => window.clearTimeout(t));
    bus?.close();
    mic?.getTracks().forEach(t => t.stop());
    audio.pause();
    audio.srcObject = null;
    try { if (channel?.readyState === 'open') channel.send(JSON.stringify({ type: 'session.close' })); } catch { /* also close via gateway */ }
    if (callId) settled(closeServer(callId)); // The server also enforces a hard cutoff.
    channel?.close();
    peer?.close();
    ended({ ...state, cards: tools.cards }, message, busy);
  }
  function block(data: { block: { seconds: number; endsAt: string }; remaining: { daySeconds: number; monthSeconds: number } }) {
    const next = Date.parse(data.block.endsAt);
    const seconds = data.block.seconds;
    const left = Math.min(data.remaining.daySeconds, data.remaining.monthSeconds);
    if (!Number.isFinite(next) || next > Math.max(until, Date.now()) + seconds * 1000 + 5000 || next <= Date.now() || next <= until || seconds !== status.limits.voice!.blockSeconds ||
        !Number.isSafeInteger(left) || left < 0 || !Number.isSafeInteger(max) || reserved + seconds > max) throw Error('Invalid voice block');
    reserved += seconds;
    remaining = Math.min(max - reserved, left);
    state.finalBlock = remaining < seconds;
    until = next;
  }
  function tick() {
    if (!until || signal.aborted) return;
    const left = Math.ceil((until - Date.now()) / 1000);
    if (left <= 0) return end('Voice time ended. Microphone off.');
    const seconds = left + (state.finalBlock ? 0 : Math.floor(remaining / 60) * 60);
    if (seconds !== state.seconds) { state.seconds = seconds; show(); }
    if (left > 20 || !ready || state.finalBlock || renewing || reconnect || document.hidden) return;
    renewing = true;
    gateway.voice('renew', { callId }, signal, status.consent.required).then(data => {
      if (!signal.aborted) {
        if (Date.now() >= until) return end('Voice time ended. Microphone off.');
        block(data);
      }
    }).catch(error => {
      if (signal.aborted) return;
      if (error.message === 'not_found') return end();
      state.finalBlock = true;
      state.seconds = left;
      show();
    }).finally(() => { renewing = false; });
  }
  // Keep the event queue, seen IDs and limits across inventory updates.
  const handle = toolEvents({ run: (name, raw) => tools.run(name, raw) }, command => channel!.send(JSON.stringify(command)), () => show('Thinking'), end);
  function receive({ data }: MessageEvent) {
    if (signal.aborted) return;
    try {
      const msg = JSON.parse(data);
      if (msg.type === 'session.closed') return end();
      if (msg.type === 'error') return end('Voice interrupted. Microphone off.');
      if (msg.type === 'session.started' && !ready) {
        clearTimeout(timeout);
        // Keep the quote out of session instructions. It precedes every
        // tool continuation and cannot itself start a paid response.
        if (contextText) channel!.send(JSON.stringify({ type: 'response.item.create',
          item: { type:'message', role:'user', content:[{type:'input_text', text:contextText}] } }));
        ready = true;
        show('Listening');
        tick();
      }
      if (!ready) return;
      const response = msg.type === 'response.event' ? msg.event?.type : undefined;
      if (msg.type === 'session.output_transcript.done' || response === 'response.completed' ||
          response === 'response.cancelled' || response === 'response.incomplete') {
        transcript.finish(response === 'response.cancelled' || response === 'response.incomplete');
        state.turns = transcript.turns;
        show();
      }
      if (msg.type === 'response.event') {
        handle(msg);
        if (msg.event?.type === 'response.created') { clearTimeout(silence); show('Thinking'); }
        if (msg.event?.type === 'response.failed') end('Voice reply failed. Microphone off.');
        if (['response.cancelled', 'response.incomplete'].includes(msg.event?.type)) show('Listening');
      }
      if (typeof msg.delta !== 'string' || !msg.delta) return;
      const input = msg.type === 'session.input_transcript.delta';
      if (!input && msg.type !== 'session.output_transcript.delta') return;
      const change = transcript.append(input ? 'user' : 'assistant', msg);
      if (!change) return;
      state.turns = transcript.turns;
      if (change.historical) return show();
      clearTimeout(silence);
      if (input) {
        if (state.phase === 'Speaking' || sounding) { audio.muted = true; sounding = false; }
        show('Listening');
        silence = window.setTimeout(() => show('Thinking'), 700);
      } else {
        audio.muted = false;
        // Some WebRTC implementations expose no audioLevel. In that case
        // leave Interrupt available until the user speaks or stops playback.
        show(!measured || sounding ? 'Speaking' : 'Listening');
      }
    } catch { end('Voice connection interrupted.'); }
  }
  async function start() {
    if (quote) {
      await gateway.confirmContinuity(status, signal);
      signal.throwIfAborted();
    }
    const pc = peer = new RTCPeerConnection();
    pc.onconnectionstatechange = () => {
      if (signal.aborted) return;
      if (['failed', 'closed'].includes(pc.connectionState)) return end('Connection lost. Microphone off.');
      if (pc.connectionState === 'disconnected' && !reconnect) {
        reconnect = window.setTimeout(() => end('Connection lost. Microphone off.'), 5000);
        show('Reconnecting');
      } else if (pc.connectionState === 'connected' && reconnect) {
        clearTimeout(reconnect);
        reconnect = undefined;
        show(ready ? 'Listening' : 'Connecting');
      }
    };
    pc.ontrack = e => {
      if (signal.aborted) return;
      audio.srcObject = new MediaStream([e.track]);
      audio.play().catch(() => end('Audio playback blocked. Check browser permissions.'));
    };
    mic = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: true }, video: false });
    if (signal.aborted) { mic.getTracks().forEach(t => t.stop()); return; }
    const track = mic.getAudioTracks()[0];
    track.enabled = !state.muted;
    track.onended = () => end('Microphone disconnected.');
    pc.addTrack(track, mic);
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
    const offer = pc.localDescription?.sdp;
    if (!offer) return end('Could not create a voice connection.');
    const context = { mode: ctx.settings.mode, currency: ctx.settings.currency, salesEnabled: salesEnabled(ctx.settings), today: ctx.today, dataset };
    // If the user leaves while the server creates a session, close its exact ID on arrival.
    starting = true;
    const data = await gateway.voice('session', { offer, context }, AbortSignal.timeout(22000), status.consent.required);
    if (!data.callId || typeof data.callId !== 'string') throw Error('Missing call');
    callId = data.callId;
    if (signal.aborted) return settled(closeServer(callId));
    max = Math.min(max, data.maxCallSeconds);
    block(data);
    await pc.setRemoteDescription({ type: 'answer', sdp: data.answer });
  }
  window.addEventListener('pagehide', () => end(), { signal });
  document.addEventListener('visibilitychange', () => { if (document.hidden) end(); }, { signal });
  if (bus) {
    bus.onmessage = e => {
      if (e.data === 'probe') bus.postMessage('busy');
      if (e.data === 'busy' && !callId) end('Voice is already open in another tab.', true);
      if (e.data === 'closed' && ready) end();
    };
    bus.postMessage('probe');
  }
  show();
  start().catch(error => {
    if (error.message === 'voice_busy') return end('A call is already running.', true);
    // Even a failed start can consume a full block. Invalidate stale time.
    if (starting && !callId) {
      settled();
      return end('Microphone off. Reload to check voice availability and remaining time.');
    }
    end(error.name === 'NotAllowedError' ? 'Microphone permission denied.' : 'Could not connect. Microphone off.');
  });
  return {
    end: () => end(),
    refresh(next: CalcContext) {
      tools = new ToolSession(next, tools.cards);
    },
    remove(ids: string[]) {
      tools.cards = tools.cards.filter(card => !ids.includes(card.id));
      show();
    },
    mute() {
      state.muted = !state.muted;
      mic?.getAudioTracks().forEach(t => { t.enabled = !state.muted; });
      show();
    },
    interrupt() {
      // The delegated channel does not permit response.cancel. Silence
      // playback immediately and let the service detect the next utterance.
      clearTimeout(silence);
      sounding = false;
      transcript.finish(true);
      state.turns = transcript.turns;
      audio.muted = true;
      show('Listening');
    },
  };
}
