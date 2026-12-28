import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { AudioLines, Captions, ChevronDown, MessageCircle, Mic, MicOff, PhoneOff } from 'lucide-react';
import { availableSeconds, beginVoice, type VoiceState } from '../../ownerVoice/live';
import type { Gateway, Status } from '../../ai/assistant/gateway';
import type { Quote } from '../../ai/assistant/quote';
import type { Card } from '../../ai/assistant/drafts';
import { store } from '../../data/store';
import { calcContext } from '../../insights/calculations';
import { todayISO } from '../../domain/dates';
import './voice.css';

function time(seconds: number) {
  return Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0');
}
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

export function VoiceScreen({ quote, gateway, status, cards, renderCards, finish, settled }: {
  quote?: Quote; gateway: Gateway; status: Status; cards: Card[]; renderCards: (cards: Card[]) => ReactNode;
  settled: (result?: Promise<unknown>) => void;
  finish: (state?: VoiceState, message?: string) => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const audio = useRef<HTMLAudioElement>(null);
  const log = useRef<HTMLDivElement>(null);
  const call = useRef<ReturnType<typeof beginVoice> | null>(null);
  const [view, setView] = useState<VoiceState>();
  const [captions, setCaptions] = useState(true);
  const [busy, setBusy] = useState(false);
  const [closing, setClosing] = useState(false);
  const [error, setError] = useState('');
  useLayoutEffect(() => {
    const node = dialog.current!;
    node.showModal();
    const snapshot = store.getState();
    const unsubscribe = store.subscribe(() => {
      const next = store.getState();
      if (next.data !== snapshot.data || next.settings !== snapshot.settings || next.dataset !== snapshot.dataset) call.current?.end();
    });
    return () => { unsubscribe(); call.current?.end(); node.close(); };
  }, []);
  useLayoutEffect(() => {
    if (log.current) log.current.scrollTop = log.current.scrollHeight;
  }, [view?.captions, view?.cards, captions]);

  function start() {
    if (call.current || document.hidden) return;
    const { data, settings, dataset } = store.getState();
    try {
      call.current = beginVoice({ quote, gateway, status, cards, settled, dataset, audio: audio.current!,
        ctx: calcContext(data, settings, todayISO()), update: setView,
        ended: (state, message, taken) => {
          call.current = null;
          if (taken) { setBusy(true); setView(undefined); setError(message); }
          else finish(state, message);
        } });
    } catch { setError('Voice unavailable. Return to chat.'); }
  }
  function leave() {
    if (call.current) call.current.end();
    else finish();
  }
  async function closeOther() {
    setClosing(true);
    try {
      const close = gateway.voice('close', {}, AbortSignal.timeout(12000), status.consent.required);
      settled(close);
      const result = await close;
      if (typeof BroadcastChannel === 'function') {
        const bus = new BroadcastChannel('stockpilot.voice');
        bus.postMessage('closed');
        bus.close();
      }
      finish(undefined, result.closing ? 'The server is still confirming the other call ended.' : 'Other call ended.');
    } catch { setError('Could not confirm the other call ended. Check that device.'); }
    finally { setClosing(false); }
  }
  const ready = view && !['Connecting', 'Reconnecting'].includes(view.phase);
  const seconds = view?.seconds ?? availableSeconds(status);
  return <dialog ref={dialog} aria-label="StockPilot Voice" aria-modal="true" className="voice-screen"
    onCancel={e => { e.preventDefault(); leave(); }}>
    <audio ref={audio} autoPlay />
    <div className="voice-shell" data-phase={view?.phase}>
      <header>
        <button aria-label="Return to chat" onClick={leave}><ChevronDown /></button>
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
            {view.phase === 'Speaking' ? 'StockPilot is speaking' : view.muted && view.phase === 'Listening' ? 'Microphone muted' : view.phase}
          </div>
          {view.finalBlock && seconds <= 20 && <p role="alert">About {seconds} seconds left</p>}
          <div ref={log} className="voice-log" tabIndex={0} aria-label="Call transcript and drafts">
            {captions && view.captions.map((line, i) => <p key={i} data-speaker={line.who}><span className="sr-only">{line.who} </span>{line.text}</p>)}
          </div>
          {view.cards.length > 0 && <div className="voice-cards text-left text-ink" aria-label="Unsaved drafts" tabIndex={0}>
            {renderCards(view.cards)}
          </div>}
          {view.phase === 'Speaking' && <button className="voice-interrupt" onClick={() => call.current?.interrupt()}>Interrupt</button>}
        </>}
      </div>
      {view && <footer>
        <button disabled={!ready} aria-pressed={view.muted} onClick={() => call.current?.mute()}>
          {view.muted ? <MicOff /> : <Mic />}{view.muted ? 'Unmute' : 'Mute'}
        </button>
        <button onClick={leave}><PhoneOff />End call</button>
        <button aria-label="End and return to chat" onClick={leave}><MessageCircle />Chat</button>
      </footer>}
      <p className="voice-footnote">Check figures on screen before you rely on them.</p>
    </div>
  </dialog>;
}
