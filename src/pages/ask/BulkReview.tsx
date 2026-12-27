import { useState } from 'react';
import type { Card } from '../../ai/assistant/drafts';
import { duplicateItem } from '../../ai/attachments/review';
import { useAppState } from '../../data/store';
import { addItem, itemInputErrors } from '../../domain/actions';
import { guessSourceType, resolveSource, assignSource } from '../../domain/sourcing';
import { todayISO } from '../../domain/dates';
import { parseMoneyInput } from '../../domain/money';
import { Button } from '../../ui/Button';
import { Dialog } from '../../ui/Dialog';
import { TextField } from '../../ui/Fields';
import { ImportDialog } from '../dialogs/ImportDialog';

type Purchase = Extract<Card, { kind: 'purchase' }>;
type Row = Omit<Purchase['item'], 'quantity' | 'unitCost'> & { id: string; quantity: string; unitCost: string };
const rowFor = (c: Purchase): Row => ({ ...c.item, id: c.id, quantity: String(c.item.quantity), unitCost: String(c.item.unitCost) });

export function BulkReview({ cards, disabled, saved }: { cards: Card[]; disabled: boolean; saved: (ids: string[]) => void }) {
  const purchases = cards.filter((c): c is Purchase => c.kind === 'purchase' && !c.itemId);
  const [rows, setRows] = useState<Row[]>([]);
  const [confirmed, setConfirmed] = useState(false);
  const [accepted, accept] = useState('');
  const data = useAppState(s => s.data);
  if (purchases.length < 2) return null;
  if (!rows.length) return <Button className="mt-3 w-full" disabled={disabled}
    onClick={() => { setRows(purchases.map(rowFor)); accept(''); }}>Review all {purchases.length} new items</Button>;
  const seen = new Set<string>();
  const items = rows.map(({ id, source, unitCost, quantity, ...other }) => {
    const input = { ...other, quantity: /^[1-9]\d*$/.test(quantity) ? Number(quantity) : null, unitCost: parseMoneyInput(unitCost) };
    const key = JSON.stringify([input.name.trim().toLowerCase(), input.category.trim().toLowerCase()]);
    const duplicate = seen.has(key) || duplicateItem(data, input.name, input.category);
    seen.add(key);
    const errors = Object.values(itemInputErrors(data, input, null, todayISO()));
    return { id, input, source, duplicate, errors };
  });
  const dupIds = items.filter(i => i.duplicate).map(i => i.id).join(',');
  const blocked = items.some(i => i.errors.length) || (!!dupIds && accepted !== dupIds);
  if (confirmed && !blocked) return <ImportDialog open onClose={() => setConfirmed(false)} bulk={{
    preview: { fileRows: items.length, warnings: [], errors: [], missingColumns: [], ignoredColumns: [], matchedColumns: [],
      rows: items.map(({ input }, n) => ({ input, rowNumber: n+1, duplicateOf: null, duplicateBy: null })) },
    apply: current => {
      if (current !== data) throw Error('Inventory changed');
      let next = current;
      for (const { input, source } of items) {
        const added = addItem(next, input);
        const src = resolveSource(added.data, source, guessSourceType(source));
        next = assignSource(src.data, 'item', added.item.id, src.sourceId, undefined, { newRecord: true });
      }
      return { data: next, added: items.length, updated: 0, skipped: 0, failed: [] };
    },
    saved: () => {
      saved(items.map(i => i.id));
      setRows([]);
      setConfirmed(false);
    },
  }} />;
  const labels = { name: 'Item name', quantity: 'Quantity', unitCost: 'Unit cost', source: 'Source',
    purchaseDate: 'Purchase date', category: 'Category', condition: 'Condition' };
  return <Dialog open title="Review new purchases" size="lg" onClose={() => setRows([])}
    footer={<><Button onClick={() => setRows([])}>Cancel</Button>
      <Button variant="primary" disabled={blocked} onClick={() => setConfirmed(true)}>Review all</Button></>}>
    <p>Removed lines stay unsaved in chat. Each included line becomes a separate item.</p>
    {rows.map((r,i) => <article key={r.id} data-testid="bulk-line" className="my-3 rounded-xl border border-line p-3">
      <div className="flex items-center justify-between"><strong>Line {i+1}</strong>
        <Button size="sm" onClick={() => { setRows(rows.filter(row => row.id !== r.id)); accept(''); }}>Remove</Button></div>
      {items[i].duplicate && <p className="text-warn-text">Already in inventory or repeated in this list.</p>}
      <div className="grid grid-cols-2 gap-2">
        {(Object.keys(labels) as (keyof typeof labels)[]).map(k => <TextField key={k} label={labels[k]}
          className={k === 'name' ? 'col-span-2' : ''} value={r[k]} onChange={value => {
            setRows(rows.map(row => row.id === r.id ? { ...r, [k]: value } : row));
            accept('');
            setConfirmed(false);
          }} />)}
      </div>
      {items[i].errors.map(e => <p key={e} role="alert" className="text-bad-text">{e}</p>)}
    </article>)}
    {dupIds && <label><input type="checkbox" checked={accepted === dupIds} onChange={e => accept(e.target.checked ? dupIds : '')} /> Add duplicates anyway as separate items</label>}
  </Dialog>;
}
