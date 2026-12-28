import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { AudioLines, Captions, ChevronDown, MessageCircle, Mic, MicOff, PhoneOff } from 'lucide-react';
import { availableSeconds } from '../../ownerVoice/live';
import type { Status } from '../../ai/assistant/gateway';
import type { VoiceCall } from './useVoiceCall';
import { phase, time } from './VoiceBar';
import { useFollowLog } from './useFollowLog';
import './voice.css';

function Wave() {
  return <svg viewBox="0 0 320 244" aria-hidden className="voice-wave">
    <defs>
      <radialGradient id="glow" cx=".3" cy=".2" r=".8">
        <stop stopColor="#61adff" /><stop offset=".56" stopColor="#1955b8" /><stop offset="1" stopColor="#091f44" />
      </radialGradient>
      <linearGradient id="wave"><stop stopColor="#187bd7" /><stop offset=".45" stopColor="#effaff" /><stop offset=".76" stopColor="#8de8ff" /><stop offset="1" stopColor="#187bd7" /></linearGradient>
    </defs>
    {[103, 116].map(r => <circle key={r} cx="160" cy="122" r={r} stroke="#438cfa" opacity=".36" fill="none" />)}
    <circle cx="160" cy="122" r="90" stroke="#89ccff" fill="url(#glow)" />
    <g stroke="url(#wave)" strokeWidth=".9" fill="none">
      {Array.from({ length: 27 }, (_, i) => {
        const a = i / 26;
        const points = Array.from({ length: 161 }, (_, x) => {
          const t = x / 160;
          const y = 122 + Math.sin(t * Math.PI) ** 2 * (70 * Math.cos(9 * t + 5 * a) + 18 * Math.sin(16 * t - a * 4));
          return x * 2 + ',' + y.toFixed(1);
        });
        return <polyline key={i} points={points.join(' ')} opacity={i % 4 ? .45 : .85} />;
      })}
    </g>
  </svg>;
}
const wave = <Wave />;

export function VoiceScreen({ call, status, cards }: { call: VoiceCall; status: Status; cards: ReactNode }) {
  const dialog = useRef<HTMLDialogElement>(null);
  const log = useRef<HTMLDivElement>(null);
  const [captions, setCaptions] = useState(true);
  const { view, ready, minimize, closing, busy, error, start, closeOther } = call;
  useLayoutEffect(() => {
    const node = dialog.current!;
    node.showModal();
    return () => node.close();
  }, []);
  const { unread, jump } = useFollowLog(log, view?.turns, !!view && captions);
  const seconds = view?.seconds ?? availableSeconds(status);
  return <dialog ref={dialog} aria-label="StockPilot Voice" aria-modal="true" className="voice-screen"
    onCancel={e => { e.preventDefault(); minimize(); }}>
    <div className="voice-shell" data-phase={view?.phase}>
      <header>
        <button aria-label={view ? 'Minimize voice' : 'Return to chat'} onClick={minimize}><ChevronDown /></button>
        <strong>StockPilot Voice</strong>
        <button aria-label="Captions" aria-pressed={captions} onClick={() => setCaptions(!captions)}><Captions /></button>
      </header>
      <div className="voice-time">Demo · {time(seconds)} left</div>
      <div className="voice-body" data-drafts={!!view?.cards.length}>
        {wave}
        {!view ? <div className="voice-intro">
          {error && <p role="alert">{error}</p>}
          {!busy && <>
            <h2>Talk through your stock</h2>
            <p>Voice sends your audio and relevant demo results to OpenAI. Time counts even during silence. A failed connection may use up to one minute. Switching apps ends the call.</p>
            <p>Captions stay in this chat until you switch chats or reload. They aren’t saved to history.</p>
          </>}
          <button disabled={closing} onClick={busy ? closeOther : start}>{busy ? 'End the other call' : 'Start voice call'}</button>
        </div> : <>
          <div className="voice-phase" role="status"><AudioLines size={17} />
            {phase(view)}
          </div>
          {view.finalBlock && seconds <= 20 && <p role="alert">At most 20 seconds left</p>}
          <div ref={log} className="voice-log" tabIndex={0} role="log" aria-relevant="additions" aria-label="Call transcript">
            {captions && view.turns.map((turn, i) => <div key={i}>
              {turn.text && <p data-speaker="You"><span className="sr-only">You </span>{turn.text}</p>}
              {turn.reply && <p data-speaker="StockPilot"><span className="sr-only">StockPilot </span>{turn.reply}</p>}
            </div>)}
          </div>
          {unread && <button onClick={() => { jump(); log.current?.focus({ preventScroll: true }); }}>New reply</button>}
          {view.cards.length > 0 && <div className="voice-cards text-left text-ink" aria-label="Unsaved drafts" tabIndex={0}>
            {cards}
          </div>}
          {view.phase === 'Speaking' && <button className="voice-interrupt" onClick={call.interrupt}>Interrupt</button>}
        </>}
      </div>
      {view && <footer>
        <button disabled={!ready} aria-pressed={view.muted} onClick={call.mute}>
          {view.muted ? <MicOff /> : <Mic />}{view.muted ? 'Unmute' : 'Mute'}
        </button>
        <button onClick={call.end}><PhoneOff />End call</button>
        <button aria-label="Show conversation" onClick={minimize}><MessageCircle />Chat</button>
      </footer>}
      <p className="voice-footnote">Check figures on screen before you rely on them.</p>
    </div>
  </dialog>;
}
