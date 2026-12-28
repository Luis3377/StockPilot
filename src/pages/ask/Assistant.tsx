import { salesEnabled } from '../../lib/modes';
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { validAllowance, type Allowance } from '../../ai/assistant/stream';
import { availableSeconds, type VoiceState } from '../../ownerVoice/live';
import { useVoiceCall } from './useVoiceCall';
import { VoiceBar } from './VoiceBar';
import { ItemOverlay } from './ItemOverlay';
import { VoiceScreen } from './VoiceScreen';
import { QuoteReview, type Review } from './QuoteReview';
import { makeQuote, type Quote, type Pair } from '../../ai/assistant/quote';
import { ATTACHMENT_CONSENT, IMAGE_RETENTION } from '../../ai/assistant/consent';
import { canAttach, hasContinuity, Gateway, type Status } from '../../ai/assistant/gateway';
import { assumedZero, stale, stockWarnings, type Card } from '../../ai/assistant/drafts';
import { store, useAppState } from '../../data/store';
import { appendText, chatScope, sameScope, threads, HISTORY_KEY, GENERATION_KEY, type Thread } from '../../ai/assistant/history';
import { ChatHistory } from './ChatHistory';
import { BulkReview } from './BulkReview';
import { Attachments } from './Attachments';
import { Reply } from './Reply';
import { formatDate, todayISO } from '../../domain/dates';
import { calcContext } from '../../insights/calculations';
import { useMoney } from '../../lib/hooks';
import { Button } from '../../ui/Button';
import { Dialog } from '../../ui/Dialog';
import { useDialogs } from '../dialogs/DialogHub';
import { useAskChat, type AssistantState, type Turn } from './AskOutlet';

const gateway = new Gateway((url, init) => fetch(url, init));
export type AssistantControls = {
  active: boolean;
  header: ReactNode;
  attachments?: (close: () => void) => ReactNode;
  reply: (turn: Turn, last: boolean, prepare?: (text: string) => void) => ReactNode;
  suggestions: string[];
  voice?: () => void;
  calling: boolean;
  voiceBar?: ReactNode;
  liveTurns?: Turn[];
  cards: ReactNode;
  notice: string;
  limit: number;
  hasCards: boolean;
  pending?: Turn;
  send: (text: string) => void;
  stop: () => void;
};

// This copy is for the isolated mock build pending the versioned consent text.
function Consent({ status, busy, agree, withdraw, close }: {
  status: Status; busy: boolean; agree: () => void; withdraw: () => void; close: () => void;
}) {
  const coversAttachments = status.consent.required === ATTACHMENT_CONSENT;
  const given = status.consent.given === status.consent.required;
  const remaining = (b: Status['allowance']['day']) => {
    const cents = Math.floor(Math.max(0, b.limitMicros - b.usedMicros) / 10000);
    return '$' + (cents / 100).toFixed(2);
  };
  const reset = (date: string) => new Date(date).toLocaleString(undefined, { month: 'short', day: 'numeric', hour: 'numeric', minute: '2-digit' });
  return <Dialog open title="Use AI for this demo?" onClose={close} size="sm" confirmDiscard={false}>
    <div className="space-y-4 text-sm">
      <p>When you choose AI, StockPilot sends your AI messages, earlier AI turns in this chat and relevant demo results to OpenAI through StockPilot. Leave personal details out.</p>
      {coversAttachments && <p>When you confirm a sample, StockPilot sends your photos and documents to OpenAI as preview images, along with your demo settings. Use made-up examples only. CSV imports stay on this device.</p>}
      {(status.features.continuity || coversAttachments) && <p>With your permission, recent typed messages can go into a voice call, and completed voice captions can go with your next typed question. You can also continue a saved demo chat. We show the excerpt and unsaved draft labels and IDs before sharing. Included context can be sent again with later messages in the same chat. You can decline.</p>}
      <p>OpenAI may keep what you share for up to 30 days to check for misuse. A longer period may be required by law.</p>
      {coversAttachments && <p>{IMAGE_RETENTION}</p>}
      <p>Completed AI text chats are saved in this browser. Anyone using this browser profile can read them. Delete them in Chat history.</p>
      {(status.features.voice || coversAttachments) && <p>Starting a voice call shares audio and demo results with OpenAI. Silent time also uses your allowance. StockPilot keeps captions in memory only.</p>}
      <p>AI may make mistakes. Check every card in the review form before saving. AI use counts against your allowance. You can keep using local answers.</p>
      <div className="space-y-1 rounded-xl bg-surface-2 p-3">
        <strong>AI allowance left</strong>
        <p>{remaining(status.allowance.day)} today · Resets {reset(status.allowance.day.resetsAt)}</p>
        <p>{remaining(status.allowance.month)} this month · Resets {reset(status.allowance.month.resetsAt)}</p>
        <p className="text-xs text-ink-2">Amounts in US dollars. Reset times are shown in your local time.</p>
      </div>
      <Button className="w-full" variant="primary" disabled={busy} onClick={agree}>{given ? 'Turn on AI' : 'Agree and use AI'}</Button>
      <Button className="w-full" disabled={busy} onClick={close}>Keep local answers</Button>
      {given && <Button className="w-full" disabled={busy} onClick={withdraw}>Withdraw consent</Button>}
    </div>
  </Dialog>;
}

function Cards({ cards, disabled, remove, openItem }: {
  cards: Card[]; disabled: boolean; remove?: (id: string) => void; openItem?: (id: string) => void;
}) {
  const dialogs = useDialogs();
  const { money } = useMoney();
  const data = useAppState(s => s.data);
  const settings = useAppState(s => s.settings);
  const ctx = calcContext(data, settings, todayISO());
  const conflicts = new Map(stockWarnings(ctx, cards).map(w => [w.draft_id, w.message]));
  function review(card: Card) {
    if (!remove || disabled || conflicts.has(card.id) || stale(ctx, card) || store.getState().data !== data) return;
    if (card.kind === 'purchase') {
      if (card.itemId) dialogs.editItem(card.itemId, card.item);
      else dialogs.reviewPurchase(card.item);
    } else {
      const f = card.fields;
      const prefill = { quantity: f.quantity, total: card.total, unitPrice: f.unit_price ?? undefined,
        fees: f.fees ?? 0, shipping: f.shipping ?? 0, platform: f.platform ?? '', saleDate: f.sale_date ?? undefined, voice: true };
      if (card.saleId) dialogs.editSale(card.saleId, prefill);
      else dialogs.recordSale(f.item_id, prefill);
    }
    // The shared form owns save and discard from here on.
    remove(card.id);
  }
  return cards.map(c => {
    const itemId = c.kind === 'sale' ? c.fields.item_id : c.itemId;
    const changed = stale(ctx, c);
    const conflict = conflicts.get(c.id);
    const assumed = c.kind === 'sale' ? assumedZero(c.fields) : [];
    const label = c.saleId ? 'Edit sale' : c.itemId ? 'Edit item' : c.kind === 'sale' ? 'Review sale' : 'Review item';
    return <article key={c.id} className="mt-3 space-y-2 rounded-2xl border border-line bg-surface p-3 text-sm" data-testid="assistant-card">
      <div className="flex flex-wrap justify-between gap-1">
        <strong>{c.fields.quantity} × {c.kind === 'purchase' ? c.item.name : c.name + ' · ' + c.sku}</strong>
        <span className="text-warn-text">Unsaved</span>
      </div>
      {c.kind === 'purchase' ? <p>{[c.item.purchaseDate && formatDate(c.item.purchaseDate), c.item.category, c.item.condition, c.item.source].filter(Boolean).join(' · ')}</p> :
        <><p>{formatDate(c.fields.sale_date)} · Fees {money(c.fields.fees ?? 0)} · Shipping {money(c.fields.shipping ?? 0)}</p>
          <p>Projected profit {money(c.profit)}</p>
          {assumed.length > 0 && <p className="text-warn-text">Profit assumes zero for {assumed.join(' and ')}. Check before saving.</p>}</>}
      <p className="font-semibold">{c.kind === 'purchase' ? 'Cost' : 'Sale total'} {money(c.total)}</p>
      {changed && <p role="alert">The record or available stock changed. Check the details and ask again.</p>}
      {!changed && conflict && <p role="alert">{conflict}</p>}
      {remove && <div className="flex flex-wrap gap-2">
        <Button variant="primary" disabled={disabled || changed || !!conflict} onClick={() => review(c)}>{label}</Button>
        {openItem && itemId && <Button onClick={() => openItem(itemId)}>View item</Button>}
        <Button disabled={disabled} onClick={() => remove(c.id)}>Discard</Button>
      </div>}
    </article>;
  });
}

const empty: AssistantState = { thread: undefined, history: [], cards: [], active: false };
const unavailable = 'AI unavailable. Local answers are on.';
export function Assistant({ children }: { children: (controls: AssistantControls) => ReactNode }) {
  const { turns, session, assistant = empty, update, words } = useAskChat();
  const { money } = useMoney();
  const [review, setReview] = useState<Review>();
  const [voiceQuote, setVoiceQuote] = useState<Quote>();
  const [settling, setSettling] = useState(false);
  const [calling, setCalling] = useState(false);
  const [item, setItem] = useState<string>();
  const [status, setStatus] = useState<Status>();
  const [notice, setNotice] = useState('Checking AI availability…');
  const [progress, setProgress] = useState('');
  const [pending, setPending] = useState<Turn>();
  const [consent, setConsent] = useState(false);
  const [checking, setChecking] = useState(true);
  const [saving, setSaving] = useState(false);
  const controller = useRef<AbortController | null>(null);
  const current = useRef<AbortController | null>(null);
  const locked = !!(session?.draft || session?.pending || session?.clarification);
  const active = !locked && !!status && assistant.active && status.consent.given === status.consent.required;

  const scopeFor = (s?: Status) => {
    const { dataset, settings } = store.getState();
    return dataset === 'demo' && hasContinuity(s) ? chatScope(s!.userScope!,settings.mode,settings.currency) : undefined;
  };
  const scope = assistant.scope;
  function canResume(thread: Thread) {
    return active && sameScope(scopeFor(status), thread.scope) && !assistant.cards.length && !words.trim() && !locked;
  }
  function resume(thread: Thread) {
    if (!canResume(thread)) return;
    const scope = scopeFor(status);
    if (!sameScope(scope,thread.scope)) return;
    const pairs = thread.turns.map(t => ({user:t.text,assistant:t.reply}));
    update({ assistant: { ...empty, scope, active:true, thread:thread.id, carry:{source:'saved_demo',pairs} },
      session:undefined, words:'', turns:thread.turns.map((t,i) => ({id:i+1, ai:true, text:t.text, reply:t.reply})) });
    setNotice('Saved text reopened. Check older figures before relying on them.');
  }

  function offer(message?: string) {
    if (!active || review || calling || pending) return;
    if (assistant.scope && !sameScope(assistant.scope,scopeFor(status))) return;
    const source = assistant.carry?.source ?? 'text';
    const pairs = assistant.carry?.pairs ?? assistant.recent ?? [];
    const refs = assistant.cards.slice(0,20).map(c => ({
      id:c.id, label:(c.kind + ' · ' + c.fields.quantity + ' × ' +
        (c.kind === 'purchase' ? c.item.name : c.name) + ' · ' + money(c.total)).slice(0,80),
    }));
    const quote = hasContinuity(status) && (!message || assistant.carry)
      ? makeQuote(source, pairs, refs) : undefined;
    if (quote) setReview({ quote,message });
    else if (message) void send(message);
    else { setVoiceQuote(undefined); setCalling(true); }
  }
  function decide(include: boolean) {
    if (!review) return;
    if (assistant.scope && !sameScope(assistant.scope,scopeFor(status))) {
      setReview(undefined);
      return;
    }
    setReview(undefined);
    const quote = include ? review.quote : undefined;
    if (review.message) void send(review.message, quote);
    else { setVoiceQuote(quote); setCalling(true); }
  }

  useEffect(() => {
    if (!assistant.scope) return;
    function sync(e?: StorageEvent) {
      if (e?.key && e.key !== HISTORY_KEY && e.key !== GENERATION_KEY) return;
      try {
        if (sameScope(assistant.scope,scopeFor(status)) && (!assistant.thread ||
            threads().some(t => t.id === assistant.thread && sameScope(t.scope,assistant.scope)))) return;
      } catch { /* unreadable history cannot supply context */ }
      current.current?.abort('changed');
      call.end();
      setReview(undefined);
      setVoiceQuote(undefined);
      setCalling(false);
      update({ assistant:{...empty, cards:assistant.cards}, turns:turns.filter(t => !t.ai) });
    }
    if (status && !checking) sync();
    window.addEventListener('storage',sync);
    return () => window.removeEventListener('storage',sync);
  }, [assistant,status,checking]);

  useLayoutEffect(() => () => {
    current.current?.abort();
    controller.current?.abort();
    controller.current = null;
  }, []);

  function check() {
    controller.current?.abort();
    const op = controller.current = new AbortController();
    const timer = setTimeout(() => op.abort(), 8000);
    setChecking(true);
    setNotice('Checking AI availability…');
    gateway.status(op.signal).then(s => {
      if (op.signal.aborted) return;
      setStatus(s);
      setNotice('');
    }).catch(() => {
      if (controller.current === op) {
        setStatus(undefined);
        setNotice(unavailable);
      }
    }).finally(() => {
      clearTimeout(timer);
      if (controller.current === op) setChecking(false);
    });
  }
  useEffect(check, []);

  function local(message = '') {
    setConsent(false);
    setNotice(message);
    update({ assistant: { ...assistant, active: false } });
  }
  async function permission(withdraw: boolean) {
    if (!status || saving || checking) return;
    const op = controller.current = new AbortController();
    setSaving(true);
    const timer = setTimeout(() => op.abort(), 10000);
    try {
      const version = status.consent.required;
      if (withdraw) await gateway.withdraw(op.signal, version);
      else if (status.consent.given !== version) await gateway.agree(op.signal, version);
      op.signal.throwIfAborted();
      const next = { ...status, consent: { ...status.consent, given: withdraw ? null : version } };
      setStatus(next);
      setReview(undefined);
      setVoiceQuote(undefined);
      update({ assistant: withdraw ? { ...empty, cards:assistant.cards } : { ...assistant, active:true, scope:scopeFor(next) } });
      setNotice(withdraw ? 'Consent withdrawn. Local answers are on.' : '');
    } catch {
      if (!controller.current) return;
      setStatus(undefined);
      if (withdraw) update({assistant:{...empty, cards:assistant.cards}});
      else update({assistant:{...assistant,active:false}});
      setNotice('Couldn’t confirm the consent change. Local answers are on.');
    } finally {
      clearTimeout(timer);
      setSaving(false);
      setConsent(false);
    }
  }

  async function send(text: string, quote?: Quote) {
    if (!status || !active || current.current || consent || locked) return;
    const { data, settings, dataset } = store.getState();
    if (dataset !== 'demo') return;
    const op = current.current = new AbortController();
    const { signal } = op;
    const turn = { id: (turns.at(-1)?.id ?? 0) + 1, text, reply: '', ai: true };
    setProgress('');
    setPending(turn);
    setNotice('');
    const timer = setTimeout(() => op.abort('timeout'), 70000);
    // Don't let results cross a record replacement or a change of mode.
    const unsubscribe = store.subscribe(() => {
      const state = store.getState();
      if (state.data !== data || state.dataset !== dataset || state.settings !== settings) op.abort('changed');
    });
    try {
      const result = await gateway.chat({ ctx: calcContext(data, settings, todayISO()), dataset, status, text,
        cards: assistant.cards, history: assistant.history, signal, quote,
        progress: name => {
          if (signal.aborted) return;
          setProgress(name.startsWith('propose_') ? 'Preparing a draft…' :
            ['get_figures', 'compare_periods', 'rank_items'].includes(name) ? 'Checking your figures…' : 'Checking your stock…');
        },
        delta: part => {
          if (signal.aborted) return;
          setProgress('');
          setPending(t => t && { ...t, reply: t.reply + part });
        } });
      signal.throwIfAborted();
      let thread = assistant.thread;
      try { thread = appendText(thread, { text, reply: result.reply }, scope); }
      catch { setNotice('This answer is available here but couldn’t be saved in this browser.'); }
      const recent = hasContinuity(status) ? [...(assistant.recent ?? []), {user:text,assistant:result.reply}].slice(-6) : [];
      update({ assistant: { active: true, cards: result.cards, history: result.history, thread, scope, recent },
        turns: [...turns, { ...turn, reply: result.reply }].slice(-30), words: '' });
      setStatus({ ...status, allowance: result.allowance });
    } catch (error) {
      if (signal.aborted && signal.reason === 'stopped') setNotice('Stopped. Your message is ready to edit.');
      else if (!signal.aborted || signal.reason === 'timeout' || signal.reason === 'changed') {
        setStatus(undefined);
        const code = error instanceof Error ? error.message : '';
        local((code.includes('allowance') ? 'AI allowance reached.' : code === 'consent_required' ? 'Consent needs review.' :
          code === 'request_too_large' ? 'Message too large.' : 'AI interrupted.') + ' Local answers are on. Nothing was resent.');
      }
    } finally {
      clearTimeout(timer);
      unsubscribe();
      current.current = null;
      setPending(undefined);
    }
  }

  function asTurns(state: VoiceState): Turn[] {
    const start = (turns.at(-1)?.id ?? 0) + 1;
    return state.turns.map((t,i) => ({ ...t, id:start+i, ai:true, voice:true }));
  }
  function finished(state?: VoiceState, message = '') {
    setCalling(false);
    setVoiceQuote(undefined);
    setNotice(message);
    if (state && (state.turns.length || state.cards !== assistant.cards)) {
      const pairs: Pair[] = state.turns.filter(t => t.complete && t.text && t.reply)
        .map(t => ({user:t.text, assistant:t.reply}));
      const carry = hasContinuity(status) ? {source:'voice' as const, pairs:pairs.slice(-6)} : undefined;
      // Session memory only. appendText is reserved for completed typed exchanges.
      update({ turns: [...turns, ...asTurns(state)], assistant: { ...assistant, carry, cards: state.cards } });
    }
  }
  async function settled(result?: Promise<unknown>) {
    if (!result) {
      setStatus(s => s && { ...s, features: { ...s.features, voice: false } });
      return;
    }
    setSettling(true);
    try {
      const { allowance, closing } = await result as { allowance: Allowance; closing?: boolean };
      if (closing) {
        setStatus(s => s && { ...s, features: { ...s.features, voice: false } });
        setNotice('Microphone off. The server is still confirming the call ended. Reload to check voice availability.');
        return;
      }
      if (!validAllowance(allowance) || !allowance.voiceSeconds) throw Error();
      setStatus(s => s && { ...s, allowance });
    } catch {
      // Never reuse a stale time allowance after an unconfirmed close.
      setStatus(s => s && { ...s, features: { ...s.features, voice: false } });
      setNotice('Microphone off. Check voice status before another call.');
    } finally { setSettling(false); }
  }
  const call = useVoiceCall({ quote:voiceQuote, gateway, status, cards:assistant.cards, finish:finished, settled });
  const liveTurns = useMemo(() => call.view ? asTurns(call.view) : undefined, [turns, call.view?.turns, call.view?.cards]);
  const visibleCards = call.view?.cards ?? assistant.cards;
  function removeCards(ids: string[]) {
    if (call.view) call.remove(ids);
    else update({ assistant: { ...assistant, cards: assistant.cards.filter(c => !ids.includes(c.id)) } });
  }
  const canCall = !calling && active && !settling && status && availableSeconds(status) > 0 && !pending && !saving && !checking;
  const header = <>
    {review && <QuoteReview review={review} decide={decide} cancel={() => setReview(undefined)} />}
    <audio ref={call.audio} autoPlay />
    {calling && status && !call.compact && <VoiceScreen call={call} status={status}
      cards={<Cards cards={visibleCards} disabled />} />}
    {item && <ItemOverlay id={item} close={() => setItem(undefined)} />}
    {status ? <button type="button" role="switch" aria-label="AI" aria-checked={active} disabled={calling || !!pending || saving || checking || locked}
      className="flex min-h-9 shrink-0 items-center gap-1.5 rounded-xl px-1 text-xs font-semibold disabled:opacity-50"
      onClick={() => active ? local() : setConsent(true)}>
      AI
      <span aria-hidden className={'flex h-5 w-9 items-center rounded-full p-0.5 ' + (active ? 'justify-end bg-accent' : 'bg-muted')}>
        <span className="size-4 rounded-full bg-white shadow-sm" />
      </span>
    </button> : <button type="button" disabled={checking || !!pending} className="min-h-9 shrink-0 text-xs text-accent-text"
      onClick={() => { local(); check(); }}>{checking ? 'Checking…' : 'Retry AI'}</button>}
    <ChatHistory resume={resume} canResume={canResume} disabled={!!pending || saving || calling} />
    {consent && status && <Consent status={status} busy={saving}
      close={() => { if (!saving) setConsent(false); }} agree={() => permission(false)} withdraw={() => permission(true)} />}
  </>;
  const disableCards = !!pending || (!calling && !!words.trim());
  const cards = <><BulkReview cards={visibleCards} disabled={disableCards} saved={removeCards} />
    <Cards cards={visibleCards} disabled={disableCards} openItem={setItem} remove={id => removeCards([id])} /></>;
  const last = turns.at(-1);
  const suggestions = calling || !active || !last?.ai || last.voice || pending ? [] : assistant.cards.length ?
    ['Check the draft totals', 'Which costs are missing?'] : salesEnabled(store.getState().settings) ?
    ['Compare with last month', 'Which items earned the most?', 'What should I restock?'] :
    ['What is my collection worth?', 'Show my top items by value'];
  const attachments = !calling && active && status && canAttach(status, store.getState().dataset) ?
    (close: () => void) => <Attachments status={status} gateway={gateway} close={close}
      unavailable={() => {
        close();
        setStatus(s => s && { ...s, features: { ...s.features, attachments: false } });
        setNotice('AI uploads unavailable. Reopen Ask to check again.');
      }}
      spent={allowance => setStatus(s => s && { ...s, allowance })} /> : undefined;
  return children({ header, active, attachments, suggestions, calling,
    voiceBar: call.compact && call.view ? <VoiceBar call={call} /> : undefined,
    liveTurns, reply: (turn, last, prepare) =>
    <Reply turn={turn} last={last} prepare={prepare} />, voice: canCall ? () => offer() : undefined, cards, hasCards: !!visibleCards.length, pending, send: offer,
    stop: () => current.current?.abort('stopped'), limit: active ? status!.limits.maxMessageChars : 400,
    notice: (pending && progress) || notice || (locked ? 'Finish your local draft to switch to AI.' : '') });
}
