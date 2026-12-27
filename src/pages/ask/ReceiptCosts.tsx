import { useMoney } from '../../lib/hooks';
import { fromCents, formatPercent } from '../../domain/money';
import type { ReceiptPlan, CostEdits } from '../../ai/attachments/costs';
import { Button } from '../../ui/Button';
import { UnitCost } from '../lots/LotParts';

type Props = { plan: ReceiptPlan; edits: CostEdits; change: (next: CostEdits) => void };

export function ReceiptCosts({ plan, edits, change }: Props) {
  const { money } = useMoney();
  const amount = (cents: number) => money(fromCents(cents));
  const headings = ['Item', 'Price paid', 'Share', 'Final cost', 'Per unit'];
  return <section className="space-y-4 text-sm" data-testid="receipt-costs">
    <fieldset className="space-y-2">
      <legend className="font-semibold">How should shared costs be split?</legend>
      <div className="grid grid-cols-2 gap-2">
        {(['price_paid','equal'] as const).map(method =>
          <label key={method} className="flex items-center gap-2 rounded-xl border border-line p-3 has-checked:bg-accent-soft has-disabled:opacity-60">
            <input type="radio" name="receipt-method" value={method} checked={plan.method === method}
              disabled={!plan.canWeight && method === 'price_paid'}
              onChange={() => change({ method, values: {} })} />
            {method === 'price_paid' ? 'By price paid' : 'Equal split'}
          </label>)}
      </div>
      <p className="text-ink-2">{!plan.canWeight ?
        'Some prices are missing or all are zero. Each unit gets an equal share. To split by price, enter the line prices on the receipt.' :
        plan.method === 'equal' ? 'Each unit gets the same share of the total.' :
        'Each line gets a share of tax, shipping and discounts based on its price before shared costs.'}</p>
    </fieldset>
    <p className="tabular rounded-xl bg-surface-2 p-3" data-testid="receipt-extras">
      {plan.input.extraCosts.map(c => <span key={c.label} className="mr-3">{c.label} {money(c.amount ?? 0)}</span>)}
      Discount {amount(-plan.discount)}
    </p>
    <p>Share shows the suggested split of the whole receipt. Edit final costs to move money between lines.</p>
    <table className="block w-full text-left tabular sm:table sm:table-fixed" aria-label="Receipt costs">
      <thead className="sr-only sm:not-sr-only sm:table-header-group">
        <tr>{headings.map(h => <th scope="col" key={h} className="p-1 text-xs text-ink-2 break-words">{h}</th>)}</tr>
      </thead>
      <tbody className="block space-y-3 sm:table-row-group">{plan.rows.map((row,i) => {
        const label = (n: number) => <span className="mb-1 block text-xs text-ink-2 sm:hidden">{headings[n]}</span>;
        return <tr key={row.key} className="grid grid-cols-2 gap-2 rounded-xl border border-line p-3 sm:table-row sm:border-x-0 sm:[&>td]:break-words" data-testid="receipt-row">
          <th scope="row" className="col-span-2 max-w-44 p-1 break-words">{row.name} × {row.quantity}</th>
          <td className="p-1">{label(1)}{row.paid === null ? 'Unknown' : money(row.paid)}</td>
          <td className="p-1">{label(2)}{formatPercent(row.share * 100)}</td>
          <td className="min-w-0 p-1">{label(3)}
            <input className="w-full min-w-0 rounded-lg border border-line bg-surface px-1.5 py-2 text-base font-semibold"
              aria-label={'Final cost for line ' + (i+1)} inputMode="decimal" value={row.text}
              aria-invalid={row.final === null} onChange={e => change({ method: plan.method,
                values: { ...edits.values, [row.key]: e.target.value } })} />
            {row.final === null ? <span className="block text-xs text-bad-text">Enter a nonnegative cost in whole cents.</span> :
              row.final !== row.suggested && <span className="block text-xs text-ink-2">Suggested {amount(row.suggested)}</span>}
          </td>
          <td className="p-1">{label(4)}{row.final === null ? '—' :
            <UnitCost total={fromCents(row.final)} quantity={row.quantity} />}</td>
        </tr>;
      })}</tbody>
    </table>
    <div className="flex flex-wrap items-center justify-between gap-2">
      <strong>Receipt total {amount(plan.total)}</strong>
      <Button size="sm" disabled={!Object.keys(edits.values).length}
        onClick={() => change({ method: plan.method, values: {} })}>Reset costs</Button>
    </div>
    {plan.problem && <p role="alert" className="text-bad-text">{plan.problem}</p>}
  </section>;
}

export function Balance({ plan }: { plan: ReceiptPlan }) {
  const { money } = useMoney();
  return <span role="status" data-testid="left-to-assign" className={plan.left || plan.problem ? 'text-bad-text' : 'text-good-text'}>
    {money(fromCents(Math.abs(plan.left)))} {plan.left < 0 ? 'over assigned' : 'left to assign'}
  </span>;
}
