import { lazy, Suspense, useLayoutEffect, useRef, useState } from 'react';
import { ArrowUp, AudioLines, ChartNoAxesColumn, ChevronRight, FileUp, ImagePlus, Mic, PackagePlus, Plus, Receipt, Square, SquarePen } from 'lucide-react';
import { useAppState } from '../../data/store';
import { chooseItem, respond, reviewable, welcome, type Session } from '../../domain/conversation';
import { formatDate } from '../../domain/dates';
import { followUpsFor } from '../../insights/assistant';
import { useMoney } from '../../lib/hooks';
import { salesEnabled } from '../../lib/modes';
import { Button } from '../../ui/Button';
import { useConfirm } from '../../ui/Confirm';
import { Dialog } from '../../ui/Dialog';
import { SelectField } from '../../ui/Fields';
import { useDialogs } from '../dialogs/DialogHub';
import { useFollowLog } from './useFollowLog';
import { useAskChat } from './AskOutlet';
import { useDictation } from '../voice/useDictation';
import type { AssistantControls } from './Assistant';
import './ask.css';

// A separate build mode only. Public and private beta bundles drop the entire gateway.
const Assistant = import.meta.env.MODE === 'askai'
  ? lazy(() => import('./Assistant').then(m => ({ default: m.Assistant }))) : null;

export function AskPage() {
  const dataset = useAppState(s => s.dataset);
  const settings = useAppState(s => s.settings);
  const { scope } = useAskChat();
  // A pending draft, a speech callback or an old answer must never follow a change of records.
  if (dataset === 'practice' || settings.tutorial.active) {
    return <div className="p-5"><h1 className="text-xl font-semibold">Ask StockPilot</h1>
      <p>Finish or pause your lesson to open Ask.</p></div>;
  }
  if (Assistant && dataset === 'demo') {
    return <Suspense fallback={<p role="status">Opening Ask…</p>}>
      <Assistant key={scope}>{ai => <Chat demo ai={ai} />}</Assistant>
    </Suspense>;
  }
  return <Chat key={scope} demo={dataset === 'demo'} />;
}

function Chat({ demo, ai }: { demo: boolean; ai?: AssistantControls }) {
  const data = useAppState(s => s.data);
  const settings = useAppState(s => s.settings);
  const ctx = { data, settings };
  const selling = salesEnabled(settings);
  const { money } = useMoney();
  const dialogs = useDialogs();
  const confirm = useConfirm();
  const { session = welcome, turns, words, update, assistant } = useAskChat();
  const [speechNotice, setSpeechNotice] = useState(false);
  const [explained, setExplained] = useState(false);
  const [attachments, setAttachments] = useState(false);
  const [photoItem, setPhotoItem] = useState('');
  const log = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLTextAreaElement>(null);
  const mic = useDictation(value => update({ words: [words.trimEnd(), value].filter(Boolean).join(' ') }));
  const draft = session.draft;
  const selected = data.items.find(i => i.id === session.itemId);
  const pending = ai?.pending;
  const calling = !!ai?.calling;
  const busy = calling || !!words.trim() || mic.listening || !!pending;
  const canReview = !busy && reviewable(session, ctx);
  const hasDraft = !!(ai?.hasCards || draft || session.pending || session.clarification);
  const choices = session.question && session.choices?.length
    ? followUpsFor(session.choices, settings, 2)
    : session.choices;
  const limit = ai?.limit ?? 400;
  const tooLong = words.trim().length > limit;

  // Older Safari versions ignore field-sizing. The CSS max-height caps both paths.
  useLayoutEffect(() => {
    const input = field.current;
    if (!input || CSS.supports('field-sizing', 'content')) return;
    input.style.height = 'auto';
    if (words && !pending) input.style.height = input.scrollHeight + 'px';
  }, [words, pending?.id]);

  const follow = !!ai && (calling || !!pending || !!turns.at(-1)?.ai);
  const wasCalling = useRef(false);
  useLayoutEffect(() => {
    if (wasCalling.current && !calling && document.activeElement === document.body)
      log.current?.focus({preventScroll:true});
    wasCalling.current = calling;
  }, [calling]);
  const { unread, jump } = useFollowLog(log, ai?.liveTurns ?? pending ?? turns, follow);
  const displayed = ai?.liveTurns ? [...turns, ...ai.liveTurns] : pending ? [...turns, pending] : turns;

  // Scroll the log, never the document. A phone keyboard can shrink this area
  // several times. Do not pull someone away from the SKU selector or a review.
  useLayoutEffect(() => {
    const area = log.current;
    if (!area || follow) return;
    const last = area.querySelector<HTMLElement>('[role="log"] > :last-child');
    if (!last) {
      area.scrollTop = 0;
      return;
    }
    const answer = last.querySelector<HTMLElement>('[data-reply]')!;
    const reveal = () => {
      const top = area.getBoundingClientRect().top;
      const start = last.getBoundingClientRect().top - top;
      const reply = answer.getBoundingClientRect();
      // Leave a small inset for fractional line heights on phone displays.
      area.scrollTop += Math.max(start, Math.min(reply.top - top - 2, reply.bottom - top - area.clientHeight + 2));
    };
    reveal();
    let height = area.clientHeight;
    const observer = new ResizeObserver(() => {
      const next = area.clientHeight;
      if (next < height && document.activeElement === field.current) reveal();
      height = next;
    });
    observer.observe(area);
    return () => observer.disconnect();
  }, [turns, pending, follow]);

  function record(text: string, next: Session) {
    const turn = { id: (turns.at(-1)?.id ?? 0) + 1, text, reply: next.reply };
    // A local turn during a status refresh must never silently opt the user back in.
    update({ session: next, assistant: assistant && { ...assistant, active: false },
      turns: [...turns, turn].slice(-30), words: '' });
  }

  function send(text: string) {
    const value = text.trim();
    if (calling || !value || value.length > limit || mic.listening || pending) return;
    if (ai?.active) return ai.send(value);
    // respond routes inventory questions to the same local answerQuestion used by Insights.
    record(value, respond(session, value, ctx));
  }

  function prepare(text: string) {
    if (busy) return;
    update({ words: text });
    field.current?.focus();
  }
  async function reset() {
    mic.stop();
    if ((hasDraft || words.trim()) && !await confirm({
      title: 'Start a new chat?', message: ai ? 'Discard unsaved work and start over? Saved text chats stay in Chat history.' : 'Discard the unsaved draft and clear this conversation?',
      confirmLabel: 'Discard', cancelLabel: 'Keep editing',
    })) return;
    update({ session: welcome, words: '', turns: [], assistant: undefined });
    field.current?.focus();
  }

  function review() {
    if (!draft || !canReview) return;
    if (draft.kind === 'purchase') dialogs.reviewPurchase(draft.item);
    else if (selected) dialogs.recordSale(selected.id, {
      quantity: draft.quantity, total: draft.total, saleDate: draft.saleDate,
      fees: draft.fees, shipping: draft.shipping, otherExpenses: draft.otherExpenses,
      platform: draft.platform, voice: true,
    });
    else return;
    // Transfer the draft once. The existing form owns both explicit save and discard.
    update({ session: welcome });
  }

  const starters = [
    { icon: PackagePlus, label: 'Add a purchase', prompt: 'I bought ' },
    ...(selling ? [{ icon: Receipt, label: 'Record a sale', prompt: 'I sold ' }] : []),
    { icon: ChartNoAxesColumn, label: selling ? 'Check my profit this month' : 'Check my collection value',
      prompt: selling ? 'How much profit did I make this month?' : 'What’s my inventory worth?' },
  ];
  return (
    <section className="ask" data-started={!!ai && (!!turns.length || !!pending || calling)} aria-label="Ask StockPilot" data-testid="ask">
      <div className="ask-heading flex items-center justify-between gap-2">
        <div>
          <h1 className="text-lg font-semibold tracking-tight">Ask StockPilot{demo && <span className="ask-demo"> · Demo mode</span>}</h1>
          <p className="text-xs text-ink-2">{ai ? ai.active ? 'AI · Demo only' : 'Local answers · AI off' : 'Local answers · This version doesn’t use AI.'}</p>
        </div>
        {ai?.header}
        <button className="ask-icon" disabled={calling || !!pending} type="button" aria-label="Start over with a new chat" title="Start over" onClick={reset}>
          <SquarePen aria-hidden className="size-5" />
        </button>
      </div>

      <div className="ask-scroll" tabIndex={0} role="region" aria-label="Chat and drafts" ref={log}>
        {!displayed.length && !calling && <div className="flex min-h-full flex-col gap-4">
          <div className="my-auto py-4 text-center">
            <span className="ask-orb" aria-hidden><AudioLines className="size-8" /></span>
            <p className="mt-4 text-2xl font-semibold tracking-tight">Hey there,</p>
            <p className="mt-1 text-ink-2">What are we working on?</p>
          </div>
          <div className="grid gap-2">
            {starters.map(({ icon: Icon, label, prompt }) =>
              <button key={label} type="button" disabled={busy} onClick={() => {
                update({ words: prompt });
                field.current?.focus();
              }} className="flex items-center gap-3 rounded-2xl border border-line bg-surface px-4 py-3 text-left text-sm font-medium hover:bg-surface-2 disabled:opacity-50">
                <Icon className="size-5 shrink-0 text-accent-text" aria-hidden />{label}
                <ChevronRight className="ml-auto size-4 shrink-0 text-muted" aria-hidden />
              </button>)}
          </div>
        </div>}
        <div role="log" aria-label="Messages" aria-live="polite" aria-relevant="additions" className="space-y-5">
          {displayed.map(t => <div key={t.id} className="space-y-3" data-voice-turn={t.voice || undefined}>
            {!!t.text && <p className="ml-auto w-fit max-w-[90%] whitespace-pre-wrap rounded-2xl rounded-br-sm bg-accent-soft px-4 py-3 text-sm">
              <span className="sr-only">You said </span>{t.text}
            </p>}
            {(!t.voice || !!t.reply) && <div>
              <span className="mb-1 flex items-center gap-1.5 text-xs font-semibold text-accent-text">
                <AudioLines className="size-4" aria-hidden /> StockPilot{t.ai ? ' AI' : ''}
              </span>
              {t.voice ? <p data-reply className="whitespace-pre-wrap text-[15px]">{t.reply}</p> :
                ai && t.ai && t !== pending ? ai.reply(t, t === turns.at(-1), busy || !ai.active ? undefined : prepare)
                : <p data-reply className="whitespace-pre-line text-[15px]">{t.reply || 'Thinking…'}</p>}
              {t.interrupted && <span className="text-xs text-ink-2">Interrupted</span>}
            </div>}
          </div>)}
        </div>

        {ai?.cards}
        {!busy && !!ai?.suggestions.length && <div className="ask-suggestions mt-3 flex flex-wrap gap-2" aria-label="Suggested questions">
          {ai.suggestions.map(q => <Button key={q} size="sm" wrap onClick={() => prepare(q)}>{q}</Button>)}
        </div>}
        {draft && <div className="mt-3 space-y-2 rounded-2xl border border-line bg-surface p-3 text-sm" data-testid="ask-draft">
          <div className="flex items-center justify-between gap-2">
            <strong>{draft.kind === 'sale' ? 'Sale' : 'Inventory'} draft</strong>
            <span className="rounded-md bg-warn-soft px-2 py-1 text-xs font-medium text-warn-text">Unsaved</span>
          </div>
          <p>{draft.kind === 'purchase' ? draft.item.quantity + ' × ' + draft.item.name : draft.quantity + ' × ' + (selected?.name ?? draft.name)}</p>
          {draft.kind === 'purchase' ?
            <p className="text-ink-2">{[formatDate(draft.item.purchaseDate), draft.item.condition, draft.item.source].filter(Boolean).join(' · ')}</p> :
            <>
              <p className="text-ink-2">{[formatDate(draft.saleDate), draft.platform].filter(Boolean).join(' · ')}</p>
              <p>Fees {money(draft.fees ?? 0)} · Shipping {money(draft.shipping ?? 0)} · Other {money(draft.otherExpenses ?? 0)}</p>
              <SelectField label="Confirm inventory item" value={selected?.id ?? ''} disabled={busy || !!session.clarification}
                error={selected && selected.quantity < draft.quantity ? 'Only ' + selected.quantity + ' available. How many did you sell?' : undefined}
                onChange={id => {
                  const item = data.items.find(i => i.id === id);
                  if (item) record('Use ' + item.sku, chooseItem(session, id, ctx));
                }}>
                <option value="" disabled>Choose an item…</option>
                {data.items.filter(i => i.quantity > 0).map(i => <option key={i.id} value={i.id}>{i.name} · {i.sku} · {i.quantity} left</option>)}
              </SelectField>
            </>}
          <p className="flex justify-between gap-2 border-t border-line pt-2 font-semibold">
            {draft.kind === 'sale' ? 'Sale total' : 'Total cost'} <span>{money(draft.total)}</span>
          </p>
          <Button className="w-full" variant="primary" disabled={!canReview} onClick={review}>
            {draft.kind === 'sale' ? 'Review sale' : 'Review item'}
          </Button>
        </div>}
        {!ai?.active && !busy && !!choices?.length && <div className="mt-3 flex flex-wrap gap-2">
          {choices.map((choice, i) => <Button key={i} size="sm" wrap onClick={() => send(choice)}>{choice}</Button>)}
        </div>}
      </div>

      <div>
        {unread && <button className="ask-new" type="button" onClick={() => {
          jump();
          log.current?.focus({preventScroll:true});
        }}>New reply</button>}
        {ai?.voiceBar}
        {!calling && (!ai || !turns.length || mic.listening || tooLong || mic.error || ai.notice || hasDraft) &&
        <p role="status" data-hint={!mic.listening && !tooLong && !mic.error && !ai?.notice} className="mb-2 text-xs text-ink-2">
          {mic.listening ? 'Listening… Stop to cancel dictation.' : tooLong ? 'Shorten your message to ' + limit + ' characters before sending.' :
            mic.error || ai?.notice || (ai?.hasCards ? 'Scroll to review each unsaved card.' : draft ? 'Scroll to review your draft or start over to discard.' :
              hasDraft ? 'Reply to finish your draft or start over to discard.' : 'Try “I bought 2 lamps for 40 total” or “Find lamps”.')}
        </p>}
        <form className="ask-compose" onSubmit={e => { e.preventDefault(); send(words); }}>
          <textarea readOnly={!!pending} ref={field} value={pending ? '' : words} rows={1} aria-label="Message StockPilot" placeholder={calling ? "Type to send after the call…" : "Ask about stock…"}
            onChange={e => {
              mic.stop();
              update({ words: e.target.value });
            }} onKeyDown={e => {
              if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
                e.preventDefault();
                send(words);
              }
            }} />
          {!calling && <div className="flex items-center gap-1">
            <button type="button" disabled={!!pending} className="ask-icon mr-auto bg-surface-3" aria-label="Add photos or import CSV"
              aria-haspopup="dialog" onClick={() => {
                mic.stop();
                setPhotoItem('');
                setAttachments(true);
              }}>
              <Plus className="size-5" aria-hidden />
            </button>
            {mic.supported && !pending && <button type="button" className="ask-icon" aria-label={mic.listening ? 'Cancel dictation' : 'Dictate a message'}
              aria-describedby={ai ? undefined : 'speech-privacy'} onClick={() => {
                if (ai && !explained) setSpeechNotice(true);
                else mic.toggle();
              }} onBlur={() => { if (mic.listening) mic.stop(); }}>
              {mic.listening ? <Square className="size-5 fill-current text-bad-text" aria-hidden /> : <Mic className="size-5" aria-hidden />}
            </button>}
            {/* Separate nodes so a Stop click cannot become a submit when abort resolves immediately. */}
            {pending ? <button key="stop" type="button" className="ask-icon bg-accent text-accent-ink" aria-label="Stop response"
              onClick={e => { e.preventDefault(); ai?.stop(); }}>
              <Square aria-hidden className="size-4 fill-current" />
            </button> : ai?.voice && !busy ? <button key="voice" type="button" className="ask-icon bg-accent text-accent-ink"
              aria-label="Talk to StockPilot" onClick={() => { mic.stop(); ai.voice?.(); }}>
              <AudioLines className="size-6" aria-hidden />
            </button> : <button key="send" type="submit" className="ask-icon bg-accent text-accent-ink" aria-label="Send message" disabled={!words.trim() || mic.listening || tooLong}>
              <ArrowUp className="size-6" aria-hidden />
            </button>}
          </div>}
        </form>
        {!ai && <p id="speech-privacy" className="mt-2 text-center text-xs text-ink-2">
          {mic.supported ? 'Your browser or keyboard may send speech to its provider.' : 'Type or use your keyboard mic. Your keyboard may send speech to its provider.'}
        </p>}
      </div>
      {speechNotice && <Dialog open title="Dictate a message?" onClose={() => setSpeechNotice(false)} size="sm" confirmDiscard={false}>
        <p className="mb-4 text-sm">Your browser or keyboard may send speech to its provider. You can edit the words before sending.</p>
        <Button variant="primary" onClick={() => { setExplained(true); setSpeechNotice(false); mic.toggle(); }}>Start dictation</Button>
      </Dialog>}

      {attachments && ai?.attachments && !hasDraft && ai.attachments(() => setAttachments(false))}
      {attachments && (!ai?.attachments || hasDraft) && <Dialog open onClose={() => setAttachments(false)} title="Add to inventory" size="sm" confirmDiscard={false}>
        {hasDraft ? <div className="space-y-4">
          <p className="text-sm text-ink-2">Finish or discard your current draft before importing other items.</p>
          {draft?.kind === 'purchase' && canReview && <Button className="w-full" icon={<ImagePlus className="size-4" />}
            onClick={() => { setAttachments(false); review(); }}>Review item and add photos</Button>}
          <Button className="w-full" onClick={() => setAttachments(false)}>Back to draft</Button>
        </div> : <div className="space-y-4">
          <p className="text-sm text-ink-2">Choose a file in the next form. Photos stay with the item. You review changes before saving.</p>
          <Button className="w-full" icon={<FileUp className="size-4" />} onClick={() => {
            setAttachments(false);
            dialogs.importCsv();
          }}>Import inventory CSV</Button>
          <SelectField label="Item for photos" value={photoItem} onChange={setPhotoItem}>
            <option value="">New item</option>
            {data.items.map(i => <option key={i.id} value={i.id}>{i.name} · {i.sku}</option>)}
          </SelectField>
          <Button className="w-full" icon={<ImagePlus className="size-4" />} onClick={() => {
            setAttachments(false);
            if (photoItem) dialogs.editItem(photoItem);
            else dialogs.addItem();
          }}>Add photos to item</Button>
        </div>}
      </Dialog>}
    </section>
  );
}
