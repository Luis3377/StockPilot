import { useEffect, useRef, useState } from 'react';
import { ArrowUp, AudioLines, Mic, Pause, RotateCcw } from 'lucide-react';
import { useAppState } from '../../data/store';
import { chooseItem, respond, reviewable, welcome, type Session } from '../../domain/conversation';
import { formatDate } from '../../domain/dates';
import { useMoney } from '../../lib/hooks';
import { salesEnabled } from '../../lib/modes';
import { Button, IconButton } from '../../ui/Button';
import { Dialog, DialogCancel } from '../../ui/Dialog';
import { inputClass, SelectField } from '../../ui/Fields';
import { useDialogs } from '../dialogs/DialogHub';
import { useVoiceSession } from './useVoiceSession';
import './conversation.css';

type Exchange = { user: string; reply: string };

export function ConversationDialog({ onClose }: { onClose: () => void }) {
  const dialogs = useDialogs();
  const data = useAppState(s => s.data);
  const settings = useAppState(s => s.settings);
  const ctx = { data, settings };
  const { money } = useMoney();
  const [session, setSession] = useState<Session>(welcome);
  const [history, setHistory] = useState<Exchange[]>([]);
  const [words, setWords] = useState('');
  const [resetting, setResetting] = useState(false);
  const transcript = useRef<HTMLDivElement>(null);
  const current = useRef(session);
  const draft = session.draft;
  const hasWork = !!(draft || session.pending || words.trim());

  function record(user: string, next: Session) {
    current.current = next;
    setSession(next);
    setHistory(h => [...h, { user, reply: next.reply }].slice(-8));
    return next.reply;
  }
  function turn(text: string) {
    return record(text, respond(current.current, text, ctx));
  }
  const audio = useVoiceSession(turn);
  const listening = audio.phase === 'listening';
  const speaking = audio.phase === 'speaking';
  const live = listening || speaking;

  useEffect(() => {
    const log = transcript.current;
    if (log) log.scrollTop = log.scrollHeight;
  }, [history, audio.interim]);

  const selected = data.items.find(i => i.id === session.itemId);
  const sale = draft?.kind === 'sale' ? draft : null;
  function submit(text: string) {
    audio.pause();
    if (!text.trim()) return;
    setWords('');
    turn(text.trim());
  }
  function reset() {
    audio.pause();
    current.current = welcome;
    setSession(welcome);
    setHistory([]);
    setWords('');
    setResetting(false);
  }
  function review() {
    audio.pause();
    if (!reviewable(session, ctx) || words.trim()) return;
    if (draft?.kind === 'purchase') dialogs.reviewPurchase(draft.item);
    else if (sale && selected) dialogs.recordSale(selected.id, {
      quantity: sale.quantity, total: sale.total, fees: sale.fees, shipping: sale.shipping,
      otherExpenses: sale.otherExpenses, saleDate: sale.saleDate, platform: sale.platform, voice: true,
    });
  }
  const examples = ['I bought three lamps', salesEnabled(settings) ? 'How much profit did I make this month?' : 'What’s my inventory worth?'];
  const suggestPrice = draft?.kind === 'purchase' && salesEnabled(settings) && !session.comparing;
  const choices = !history.length ? examples : session.choices ?? (suggestPrice
    ? ['What if I sell ' + (draft.item.quantity === 1 ? 'it' : 'them') + ' for 35 each?'] : []);
  const micLabel = speaking ? 'Interrupt and speak' : listening ? 'Pause microphone' : history.length ? 'Resume voice' : 'Start voice';

  return (
    <Dialog open onClose={onClose} onRequestClose={() => audio.pause()} testId="conversation" title="Voice conversation"
      dismissOnBackdrop={false} hasDraft={hasWork} confirmDiscard={hasWork}
      footerTop={
        <form className="mb-3 flex items-center gap-2" onSubmit={e => { e.preventDefault(); submit(words); }}>
          <input className={inputClass + ' border-line-strong'} aria-label="Your reply" placeholder="Type a reply…" autoComplete="off"
            value={words} disabled={resetting} maxLength={400} onFocus={() => audio.pause()}
            onChange={e => { audio.pause(); setWords(e.target.value); }} />
          <IconButton label="Send reply" disabled={!words.trim() || resetting} type="submit"
            className="size-11 shrink-0 bg-accent text-accent-ink hover:bg-accent-hover"><ArrowUp className="size-5" /></IconButton>
        </form>
      }
      footer={<>
        <DialogCancel>{hasWork ? 'Cancel' : 'Done'}</DialogCancel>
        {draft && !resetting && <Button variant="primary" disabled={!reviewable(session, ctx) || !!words.trim() || !!audio.interim}
          onClick={review}>{sale ? 'Review sale' : 'Review item'}</Button>}
      </>}
    >
      <div className="space-y-3">
        {!resetting && <section className="rounded-2xl bg-surface-2 px-3 py-3 text-center">
          {audio.supported && <div className="flex flex-wrap items-center justify-center gap-2">
            <button type="button" className="inline-flex items-center gap-3 rounded-full px-2 text-sm font-semibold text-ink"
              disabled={!!words.trim()} aria-label={micLabel} onClick={() => listening ? audio.pause() : audio.listen()}>
              <span aria-hidden className="sp-voice-orb" data-phase={audio.phase}>
                {live ? <AudioLines className="size-6" /> : <Mic className="size-6" />}
              </span>
              <span>{listening ? 'Listening…' : speaking ? 'Interrupt' : micLabel}</span>
            </button>
            {live && <Button size="sm" icon={<Pause aria-hidden className="size-4" />} onClick={() => audio.pause()}>Pause</Button>}
          </div>}
          <p role="status" className="mt-1.5 text-xs text-ink-2">
            {audio.notice || (speaking ? 'Speaking… Tap Interrupt to take your turn.' : listening ? 'Say “pause” to stop listening.' :
              !audio.supported ? 'Type or use keyboard dictation. Your keyboard may send speech to its provider.' :
              words.trim() ? 'Send or clear your reply to resume voice.' :
              'Voice reads replies aloud and listens again after each turn. Your browser may send audio to its speech provider. StockPilot keeps no recording.')}
          </p>
        </section>}

        <div ref={transcript} role="log" aria-label="Conversation" aria-live="polite"
          className="max-h-[28dvh] space-y-3 overflow-y-auto overscroll-contain text-sm [overflow-wrap:anywhere]" tabIndex={0}>
          {!history.length && <p className="text-base font-medium text-ink">{welcome.reply}</p>}
          {history.map((turn, index) => <div key={index} className="space-y-2">
            <p className="ml-auto w-fit max-w-[92%] rounded-2xl rounded-br-sm bg-accent px-3 py-2 text-accent-ink">
              <span className="sr-only">You said </span>{turn.user}
            </p>
            <p className="pr-1 text-ink"><span className="sr-only">StockPilot replied </span>{turn.reply}</p>
          </div>)}
          {audio.interim && <p className="text-right italic text-ink-2">{audio.interim}</p>}
        </div>

        {draft && <div className="space-y-1 rounded-xl bg-accent-soft p-3 text-sm text-ink [overflow-wrap:anywhere]">
          <p className="text-xs font-semibold text-accent-text">Unsaved {sale ? 'sale' : 'purchase'}</p>
          {draft.kind === 'purchase' ? <>
            <p className="font-semibold">{draft.item.quantity} × {draft.item.name} · {money(draft.total)} total</p>
            <p>{[formatDate(draft.item.purchaseDate), draft.item.condition, draft.item.source].filter(Boolean).join(' · ')}</p>
          </> : <>
            <p className="font-semibold">{draft.quantity} × {draft.name} · {money(draft.total)} total</p>
            <p>{[formatDate(draft.saleDate), draft.platform].filter(Boolean).join(' · ')}</p>
            <p>Fees {money(draft.fees ?? 0)} · Shipping {money(draft.shipping ?? 0)} · Other {money(draft.otherExpenses ?? 0)}</p>
            <SelectField label="Confirm inventory item" disabled={!!session.clarification} value={selected?.id ?? ''} onFocus={() => audio.pause()}
              onChange={id => { audio.pause(); if (id) record('Use ' + data.items.find(i => i.id === id)?.sku, chooseItem(session, id, ctx)); }}
              error={selected && selected.quantity < draft.quantity ? 'Only ' + selected.quantity + ' available.' : undefined}>
              <option value="" disabled>Choose an item…</option>
              {data.items.filter(i => i.quantity > 0).map(i => <option key={i.id} value={i.id}>{i.name} · {i.sku} · {i.quantity} left</option>)}
            </SelectField>
          </>}
        </div>}
        {!resetting && !words && choices?.length ? <div className="flex flex-wrap gap-2">
          {choices.map(choice => <Button wrap key={choice} size="sm" onClick={() => submit(choice)}>{choice}</Button>)}
        </div> : null}
        {resetting ? <div role="alert" className="space-y-2 rounded-xl bg-surface-2 p-3 text-sm text-ink">
          <p>Discard this draft and conversation?</p>
          <div className="flex flex-wrap gap-2">
            <Button size="sm" onClick={() => setResetting(false)}>Keep draft</Button>
            <Button size="sm" variant="danger" onClick={reset}>Discard</Button>
          </div>
        </div> : history.length > 0 && <Button variant="ghost" size="sm" icon={<RotateCcw className="size-3.5" aria-hidden />}
          onClick={() => { audio.pause(); if (hasWork) setResetting(true); else reset(); }}>Start over</Button>}
      </div>
    </Dialog>
  );
}
