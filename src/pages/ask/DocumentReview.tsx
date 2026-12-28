import { useEffect, useState } from 'react';
import { check, lotInput, receiptDetails, purchaseKey, type Draft, type Field } from '../../ai/attachments/review';
import type { Prepared } from '../../ai/attachments/media';
import { useAppState } from '../../data/store';
import { todayISO } from '../../domain/dates';
import { parseMoneyInput, toCents, sumMoney, formatMoney } from '../../domain/money';
import type { SourceDocument } from '../../domain/types';
import { Dialog } from '../../ui/Dialog';
import { Button } from '../../ui/Button';
import { TextField } from '../../ui/Fields';
import { ItemFormDialog } from '../dialogs/ItemFormDialog';
import { LotFormDialog, type DocumentLot } from '../dialogs/LotFormDialog';

function discountedPrice(d: Draft) {
  const discount = Number(d.discount.value);
  if (d.removed || !d.subtotal.value || !Number.isFinite(discount)) return '';
  const net = sumMoney([Number(d.subtotal.value), -discount]);
  return net < 0 ? '' : net.toFixed(2);
}

export function DocumentReview({ original, preview, done }: { original: Draft; preview: Prepared; done: () => void }) {
  const [draft, setDraft] = useState(original);
  const [price, setPrice] = useState(() => discountedPrice(original));
  const [key, setKey] = useState<string | null>();
  const [ack, setAck] = useState(false);
  const [accepted, setAccepted] = useState(false);
  const [form, setForm] = useState<DocumentLot | SourceDocument>();
  const currency = useAppState(s => s.settings.currency);
  const data = useAppState(s => s.data);
  const photo = draft.kind === 'item_photo';
  const first = draft.items[0];
  useEffect(() => {
    let live = true;
    purchaseKey(draft.seller.value, draft.documentNumber.value).then(
      k => { if (live) setKey(k); },
      () => { if (live) setKey(null); },
    );
    return () => { live = false; };
  }, [draft.seller.value, draft.documentNumber.value]);
  useEffect(() => { setAccepted(false); }, [data]);
  const { warnings, errors, duplicates, rows } = check(draft, data, preview.hashes, currency, key ?? '');
  const paid = parseMoneyInput(price);
  if (!photo && !draft.total.value) errors.push('Enter the receipt total before reviewing costs.');
  if (!photo && paid !== null && Number.isFinite(paid) && draft.total.value) {
    const adjusted = sumMoney([paid, Number(draft.tax.value), Number(draft.shipping.value)]);
    if (toCents(adjusted) !== toCents(Number(draft.total.value))) errors.push('The lot will cost ' + formatMoney(adjusted, currency) + ', which differs from the printed total.');
  }
  function update(next: Draft) {
    if (next.seller.value !== draft.seller.value || next.documentNumber.value !== draft.documentNumber.value) setKey(undefined);
    setDraft(next);
    setAck(false);
    setAccepted(false);
  }
  function field(label: string, name: string, f: Field, i?: number) {
    const hint = [f.issue, f.printed && 'Printed “' + f.printed + '”'].filter(Boolean).join(' · ');
    return <div key={name} className="min-w-0 break-words">
      <TextField label={label} value={f.value} maxLength={200} type={name === 'date' ? 'date' : 'text'}
        onChange={value => {
          const change = { [name]: { ...f, value } };
          update(i === undefined ? { ...draft, ...change } :
            { ...draft, items: draft.items.map((item,n) => i === n ? { ...item, ...change } : item) });
          if ((name === 'subtotal' || name === 'discount') && i === undefined) setPrice(discountedPrice({ ...draft, ...change }));
        }} />
      {hint && <p className={f.issue ? 'text-xs text-warn-text' : 'text-xs text-ink-2'}>{hint}</p>}
    </div>;
  }
  const blocked = key == null || !!errors.length || !ack || (!!duplicates.length && !accepted) ||
    paid === null || !Number.isFinite(paid) || paid < 0 || !price.trim();
  function review() {
    if (blocked || paid === null) return;
    const [sha256, ...otherPages] = preview.hashes;
    const sourceDocument = { sha256, kind: draft.kind, addedAt: todayISO(), ...(key && { purchaseKey: key }),
      ...(otherPages.length && { otherPages }) };
    setForm(photo ? sourceDocument : { input: lotInput(draft, paid), receipt: receiptDetails(draft), identifiers: draft.items.map(l => l.identifier.value.trim()), sourceDocument, saved: done });
  }
  if (form && 'input' in form) return <LotFormDialog open documentLot={form} onClose={() => setForm(undefined)} />;
  if (form) return <ItemFormDialog open itemId={null} onClose={() => setForm(undefined)}
    documentItem={{ identifier: first.identifier.value, brand: first.brand.value, sourceDocument: form, saved: done }}
    draft={{ name: first.name.value, category: first.category, unitCost: paid!, quantity: Number(first.quantity.value),
      condition: first.condition.value, source: '', purchaseDate: todayISO() }} />;
  return <Dialog open entrance="fade" size="lg" title="Check unsaved drafts" hasDraft onClose={done}
    footer={<><Button onClick={done}>Discard</Button><Button variant="primary" disabled={blocked} onClick={review}>Review all</Button></>}>
    <div className="space-y-4 text-sm">
      <details><summary>See original previews</summary>
        {preview.pages.map((p,i) => <img key={i} alt={'Page ' + (i+1)} src={'data:image/jpeg;base64,' + p.data} />)}
      </details>
      {!photo && <>
        <p>Check the printed prices and any shared discount. You can review and adjust each line’s final cost before saving.</p>
        <div className="grid grid-cols-2 gap-3">
          {field('Seller', 'seller', draft.seller)}
          {field('Document number','documentNumber',draft.documentNumber)}
          {field('Purchase date','date',draft.date)}
          {field('Currency','currency',draft.currency)}
          {field('Subtotal','subtotal',draft.subtotal)}
          {field('Tax','tax',draft.tax)}
          {field('Shipping','shipping',draft.shipping)}
          {field('Discount','discount',draft.discount)}
          {field('Printed total','total',draft.total)}
        </div>
      </>}
      <TextField label={photo ? 'Your unit cost' : 'Purchase price after discounts, before tax and shipping'}
        value={price} onChange={v => { setPrice(v); setAck(false); }} inputMode="decimal" required />
      <p className="font-semibold">{draft.items.length} unsaved {draft.items.length === 1 ? 'line' : 'lines'}</p>
      {draft.items.map((l,i) => <article key={l.id} data-testid="document-line" className="space-y-3 rounded-2xl border border-line bg-surface p-3">
        <div className="flex items-center justify-between">
          <strong>Line {i+1} · Page {l.page}</strong>
          {!photo && <Button size="sm" onClick={() => {
            update({ ...draft, removed: true, items: draft.items.filter(row => row.id !== l.id) });
            setPrice('');
          }}>{rows[i] ? 'Skip' : 'Remove'}</Button>}
        </div>
        {rows[i] && <p className="text-warn-text">{rows[i]}</p>}
        {l.refund && <p role="alert">Refund or return. Exclude it from purchases.</p>}
        {l.possibleReturn && <div className="space-y-2 text-warn-text">
          <p>This name mentions a return. Check the receipt before including it.</p>
          <Button size="sm" onClick={() => update({ ...draft,
            items: draft.items.map(row => row.id === l.id ? { ...row, possibleReturn: false } : row) })}>This is a purchase</Button>
        </div>}
        {field('Item name','name',l.name,i)}
        <div className="grid grid-cols-2 gap-3">
          {field('Quantity','quantity',l.quantity,i)}
          <TextField label="Category" value={l.category} onChange={v => update({ ...draft,
            items: draft.items.map(row => row.id === l.id ? { ...row, category: v } : row) })} />
          {!photo && field('Printed unit price','unitPrice',l.unitPrice,i)}
          {!photo && field('Line total','lineTotal',l.lineTotal,i)}
        </div>
        <details open={photo || [l.identifier,l.brand,l.condition].some(f => f.issue && f.issue !== 'Missing')}>
          <summary>Brand, identifier and condition</summary>
          {field('Brand','brand',l.brand,i)}{field('Identifier','identifier',l.identifier,i)}{field('Condition','condition',l.condition,i)}
        </details>
      </article>)}
      {warnings.map(w => <p key={w} className="text-warn-text">{w}</p>)}
      {errors.map(e => <p key={e} role="alert" className="text-bad-text">{e}</p>)}
      {/* A late duplicate warning must never move an actionable checkbox under a pointer. */}
      {key === undefined && <p role="status">Checking for duplicate purchases…</p>}
      {key === null && <p role="alert">Could not check for duplicates. Edit the seller or document number to try again.</p>}
      {key != null && !!duplicates.length && <div className="space-y-2 rounded-xl border border-line p-3">
        {duplicates.map(s => <p key={s} className="text-warn-text">{s}</p>)}
        <label><input type="checkbox" checked={accepted} onChange={e => setAccepted(e.target.checked)} /> Add anyway as separate items</label>
        <Button size="sm" onClick={done}>Skip document</Button>
      </div>}
      {key != null && <label className="flex gap-2"><input type="checkbox" checked={ack} onChange={e => setAck(e.target.checked)} />
        I checked these readings, costs and warnings. Open the final form without saving.</label>}
    </div>
  </Dialog>;
}
