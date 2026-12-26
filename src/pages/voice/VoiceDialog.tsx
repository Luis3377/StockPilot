import { useState } from 'react';
import { AudioLines, Mic, Square } from 'lucide-react';
import { useAppState } from '../../data/store';
import { roundMoney } from '../../domain/money';
import { formatDate } from '../../domain/dates';
import { answerQuestion } from '../../insights/assistant';
import { useMoney } from '../../lib/hooks';
import { salesEnabled } from '../../lib/modes';
import { Button } from '../../ui/Button';
import { Dialog, DialogCancel } from '../../ui/Dialog';
import { SelectField, TextAreaField } from '../../ui/Fields';
import { useDialogs } from '../dialogs/DialogHub';
import { parseVoice, type VoiceResult } from '../../domain/voice';
import { ConversationDialog } from './ConversationDialog';
import { useDictation } from './useDictation';

export function VoiceButton() {
  const dialogs = useDialogs();
  const practicing = useAppState(s => s.dataset === 'practice');
  if (practicing) return null;
  return <Button variant="soft" icon={<Mic className="size-4" aria-hidden />} onClick={dialogs.voice}>Talk to StockPilot</Button>;
}

export function VoiceDialog({ onClose }: { onClose: () => void }) {
  const dialogs = useDialogs();
  const data = useAppState(s => s.data);
  const settings = useAppState(s => s.settings);
  const canSell = salesEnabled(settings);
  const { money, currency } = useMoney();
  const [chat, setChat] = useState(false);
  const [text, setText] = useState('');
  const [result, setResult] = useState<VoiceResult | null>(null);
  const [selected, setSelected] = useState('');
  function edit(value: string) {
    setText(value);
    setSelected('');
    setResult(null);
  }
  const mic = useDictation(edit);
  const examples = ['I bought three lamps for 45 total', ...(canSell ? ['I sold a lamp for 30 with 4 fees', 'How much profit did I make this month?'] : ['What’s my inventory worth?'])];
  const sale = result?.kind === 'sale' && canSell ? result : null;
  const stock = sale ? data.items.filter(i => i.quantity > 0) : [];
  const item = stock.find(i => i.id === selected);
  const found = result?.kind === 'find' ? data.items.filter(i =>
    [i.name, i.sku].some(label => label.toLowerCase().includes(result.text.toLowerCase())),
  ) : [];
  const answer = result?.kind === 'question' ? answerQuestion(result.text, { data, settings }) : null;

  function preview(basis?: 'each' | 'total') {
    const command = parseVoice(text, currency, undefined, basis);
    if (command.kind === 'sale') {
      if (!canSell) return setResult({ kind: 'help', message: 'Sales are turned off in this mode.' });
      const matches = data.items.filter(i => i.quantity > 0 && i.name.toLowerCase() === command.name.toLowerCase());
      setSelected(matches.length === 1 ? matches[0].id : '');
    }
    setResult(command);
  }

  if (chat) return <ConversationDialog onClose={onClose} />;

  return (
    <Dialog open onClose={onClose} title="Talk to StockPilot" testId="voice"
      dismissOnBackdrop={false} hasDraft={!!text.trim()}
      confirmDiscard={!answer && result?.kind !== 'find'}
      description="Speak or type in English. Review every draft before saving."
      footer={<>
        <DialogCancel>{answer || result?.kind === 'find' ? 'Done' : 'Cancel'}</DialogCancel>
        {result?.kind === 'purchase' ? (
          <Button variant="primary" onClick={() => dialogs.reviewPurchase(result.item)}>Review item</Button>
        ) : sale && stock.length ? (
          <Button variant="primary" disabled={!item || item.quantity < sale.quantity} onClick={() => {
            if (item) dialogs.recordSale(item.id, {
              quantity: sale.quantity, total: sale.total, fees: sale.fees, shipping: sale.shipping,
              otherExpenses: sale.otherExpenses, saleDate: sale.saleDate, platform: sale.platform, voice: true,
            });
          }}>Review sale</Button>
        ) : (
          <Button variant="primary" disabled={mic.listening || !text.trim()} onClick={() => preview()}>Preview</Button>
        )}
      </>}
    >
      <div className="space-y-4">
        {!text && !mic.listening && <button type="button" onClick={() => setChat(true)}
          className="flex w-full items-center gap-3 rounded-2xl bg-accent-soft p-3 text-left text-accent-text">
          <AudioLines className="size-6 shrink-0" aria-hidden />
          <span><span className="block text-sm font-semibold">Voice conversation</span>
            <span className="block text-xs text-ink-2">Talk back and forth, ask follow-ups and correct a draft.</span></span>
        </button>}
        <div className="rounded-2xl bg-surface-2 p-4 text-center">
          {mic.supported && (
            <Button variant={mic.listening ? 'danger' : 'primary'} size="lg" wrap
              icon={mic.listening ? <Square className="size-4" aria-hidden /> : <Mic className="size-5" aria-hidden />}
              onClick={() => { setResult(null); mic.toggle(); }}>
              {mic.listening ? 'Stop listening' : text ? 'Dictate again' : 'Start talking'}
            </Button>
          )}
          <p className="mt-2 text-xs text-ink-2" role="status">
            {mic.listening ? 'Listening… Pause after one sentence.' : mic.error || (mic.supported
              ? 'Your browser may send audio to its speech provider. StockPilot uses local rules and keeps no recording.'
              : 'Use the microphone on your keyboard or type a sentence below. Your device may send audio to its speech provider.')}
          </p>
        </div>
        <TextAreaField label="Your words" value={text} onChange={edit} disabled={mic.listening}
          placeholder={examples[0]} rows={2} hint="Correct any words or numbers here. Dictating again replaces this text." />
        <div aria-live="polite" data-testid="voice-preview">
          {result && <div className="space-y-2 rounded-xl bg-accent-soft p-3 text-sm text-ink [overflow-wrap:anywhere]">
            {result.kind === 'help' && <p role="alert">{result.message}</p>}
            {result.kind === 'help' && result.clarifyPrice && <div className="flex flex-wrap gap-2">
              <Button onClick={() => preview('total')}>Total</Button>
              <Button onClick={() => preview('each')}>Each</Button>
            </div>}
            {result.kind === 'purchase' && <>
              <p className="font-semibold">New item · {result.item.quantity} × {result.item.name}</p>
              <p>{money(result.total)} total · {result.item.unitCost !== roundMoney(result.item.unitCost) ? '≈ ' : ''}{money(result.item.unitCost)} each</p>
              <p>{[formatDate(result.item.purchaseDate), result.item.condition, result.item.source].filter(Boolean).join(' · ')}</p>
            </>}
            {sale && <>
              <p className="font-semibold">Sell {sale.quantity} × {sale.name} · {money(sale.total)} total</p>
              <p>{[formatDate(sale.saleDate), sale.platform].filter(Boolean).join(' · ')}</p>
              <p>Fees {money(sale.fees ?? 0)} · Shipping {money(sale.shipping ?? 0)} · Other {money(sale.otherExpenses ?? 0)}</p>
              {stock.length ? <SelectField label="Confirm inventory item" value={selected} onChange={setSelected}
                error={item && item.quantity < sale.quantity ? 'Only ' + item.quantity + ' available.' : undefined}>
                <option value="">Choose the item you sold…</option>
                {stock.map(i => <option key={i.id} value={i.id}>{i.name} · {i.sku} · {i.quantity} left</option>)}
              </SelectField> : <p>Add inventory before recording a sale.</p>}
            </>}
            {answer && <><p>{answer.text}</p><p className="text-xs text-ink-2">Calculated from your StockPilot records.</p></>}
            {result.kind === 'find' && <>
              <p>{found.length ? 'Matching items' : 'No matching name or SKU.'}</p>
              {found.map(i => <p key={i.id}>{i.name} · {i.sku} · {i.quantity} on hand{i.location && ' · ' + i.location}</p>)}
            </>}
          </div>}
        </div>
        {!text && !mic.listening && <div className="space-y-1">
          <p className="text-xs font-semibold text-ink-2">Try an example</p>
          {examples.map(example => <button type="button" key={example} className="block w-full rounded-xl bg-surface-2 px-3 py-2 text-left text-sm text-accent-text hover:bg-accent-soft" onClick={() => edit(example)}>{example}</button>)}
        </div>}
      </div>
    </Dialog>
  );
}
