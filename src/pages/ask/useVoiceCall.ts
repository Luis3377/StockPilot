import { useLayoutEffect, useRef, useState } from 'react';
import { beginVoice, type VoiceState } from '../../ownerVoice/live';
import type { Gateway, Status } from '../../ai/assistant/gateway';
import type { Quote } from '../../ai/assistant/quote';
import type { Card } from '../../ai/assistant/drafts';
import { store } from '../../data/store';
import { calcContext } from '../../insights/calculations';
import { todayISO } from '../../domain/dates';
import { salesEnabled } from '../../lib/modes';

type Options = {
  quote?: Quote; gateway: Gateway; status?: Status; cards: Card[];
  settled: (result?: Promise<unknown>) => void;
  finish: (state?: VoiceState, message?: string) => void;
};

// Owned by Ask for the entire call. The two views never acquire a microphone.
export function useVoiceCall({ quote, gateway, status, cards, finish, settled }: Options) {
  const audio = useRef<HTMLAudioElement>(null);
  const call = useRef<ReturnType<typeof beginVoice> | null>(null);
  const [view, setView] = useState<VoiceState>();
  const [compact, setCompact] = useState(false);
  const [busy, setBusy] = useState(false);
  const [closing, setClosing] = useState(false);
  const [error, setError] = useState('');
  const latest = useRef(finish);
  useLayoutEffect(() => { latest.current = finish; });
  useLayoutEffect(() => {
    let snapshot = store.getState();
    const unsubscribe = store.subscribe(() => {
      const old = snapshot;
      const next = snapshot = store.getState();
      if (!call.current) return;
      if (next.dataset !== 'demo' || next.datasetRevision !== old.datasetRevision ||
          next.settings.mode !== old.settings.mode || next.settings.currency !== old.settings.currency ||
          salesEnabled(next.settings) !== salesEnabled(old.settings) || next.settings.tutorial.active) {
        call.current.end();
      } else if (next.data !== old.data || next.settings !== old.settings) {
        call.current.refresh(calcContext(next.data, next.settings, todayISO()));
      }
    });
    return () => { unsubscribe(); call.current?.end(); };
  }, []);

  function done(state?: VoiceState, message?: string) {
    setCompact(false);
    setBusy(false);
    setError('');
    setView(undefined);
    latest.current(state, message);
  }
  function start() {
    if (call.current || document.hidden || !status || !audio.current) return;
    const { data, settings, dataset } = store.getState();
    try {
      audio.current.muted = false;
      call.current = beginVoice({ quote, gateway, status, cards, settled, dataset, audio: audio.current,
        ctx: calcContext(data, settings, todayISO()), update: setView,
        ended: (state, message, taken) => {
          call.current = null;
          if (taken) { setBusy(true); setCompact(false); setView(undefined); setError(message); }
          else done(state, message);
        } });
    } catch { setError('Voice unavailable. Return to chat.'); }
  }
  async function closeOther() {
    if (!status) return;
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
      done(undefined, result.closing ? 'The server is still confirming the other call ended.' : 'Other call ended.');
    } catch { setError('Could not confirm the other call ended. Check that device.'); }
    finally { setClosing(false); }
  }
  return {
    audio, view, compact, busy, error, closing, start, closeOther,
    ready: !!view && !['Connecting', 'Reconnecting'].includes(view.phase),
    minimize: () => { if (call.current) setCompact(true); else if (!closing) done(); },
    expand: () => setCompact(false),
    end: () => call.current?.end(),
    mute: () => call.current?.mute(),
    interrupt: () => call.current?.interrupt(),
    remove: (ids: string[]) => call.current?.remove(ids),
  };
}
export type VoiceCall = ReturnType<typeof useVoiceCall>;
