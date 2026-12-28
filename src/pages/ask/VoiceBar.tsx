import { useLayoutEffect, useRef } from 'react';
import { Maximize2, Mic, MicOff, PhoneOff, Square } from 'lucide-react';
import type { VoiceCall } from './useVoiceCall';
import type { VoiceState } from '../../ownerVoice/live';

export function time(seconds: number) {
  return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
}
export function phase(view: VoiceState) {
  if (view.phase === 'Speaking') return 'StockPilot is speaking';
  return view.muted && view.phase === 'Listening' ? 'Microphone muted' : view.phase;
}

// Presentational controls only. The call and its audio stay mounted in Ask.
export function VoiceBar({ call }: {call: VoiceCall}) {
  const expand = useRef<HTMLButtonElement>(null);
  useLayoutEffect(() => { expand.current?.focus({ preventScroll:true }); }, []);
  const {view} = call;
  if (!view) return null;
  return <div role="group" aria-label="Live voice controls" className="ask-call-bar" data-phase={view.phase}>
    <span role="status" className="min-w-0 text-xs">{phase(view)}</span>
    <span role="timer" aria-label="Voice time left" className="text-xs tabular-nums">{time(view.seconds)}</span>
    {view.finalBlock && view.seconds <= 20 && <span className="sr-only" role="alert">At most 20 seconds left</span>}
    <button type="button" disabled={!call.ready} aria-pressed={view.muted} onClick={call.mute}
      aria-label={view.muted ? 'Unmute' : 'Mute'}>{view.muted ? <MicOff /> : <Mic />}</button>
    <button type="button" disabled={view.phase !== 'Speaking'} onClick={call.interrupt} aria-label="Interrupt"><Square /></button>
    <button type="button" onClick={call.end} aria-label="End call" className="text-bad-text"><PhoneOff /></button>
    <button type="button" ref={expand} onClick={call.expand} aria-label="Expand voice"><Maximize2 /></button>
  </div>;
}
