import { expect, it } from 'vitest';
import { mockStatus } from '../assistant/mock';
import { field, sample } from './fixtures';
import { decode, lotInput } from './review';
import { receiptDetails, receiptPlan } from './costs';

function read(doc = sample()) {
  return decode({ requestId:'r', document:doc, usage:{allowance:mockStatus.allowance} },'r','purchase_document',2).draft;
}

it('uses the full printed line once and derives missing totals only from quantity and unit price', () => {
  const doc = sample();
  doc.items[0].lineTotal = field(null);
  doc.shipping = field('2');
  doc.discount = field('1');
  doc.total = field('10');
  const d = read(doc), input = lotInput(d,7);
  const plan = receiptPlan(receiptDetails(d),input,['a','b'],{ values:{} });
  expect(plan.method).toBe('price_paid');
  expect(plan.rows[0]).toMatchObject({paid:600,quantity:2,tax:75,shipping:150,discount:75,final:750});
  expect(plan.rows[1]).toMatchObject({paid:200,quantity:1,tax:25,shipping:50,discount:25,final:250});
  expect(plan.left).toBe(0);
  expect(plan.problem).toBe('');
  expect(input.lines.every(l => l.estimatedUnitValue === null)).toBe(true);
});

it('requires balanced whole cents and detects a mismatched receipt even when edits balance', () => {
  const d = read(), receipt = receiptDetails(d);
  const plan = (values: Record<string,string>,price = 8) =>
    receiptPlan(receipt,lotInput(d,price),['a','b'],{ values });
  expect(plan({a:'6.74'}).left).toBe(1);
  expect(plan({a:'6.76'}).left).toBe(-1);
  expect(plan({a:'6.76',b:'2.24'}).problem).toBe('');
  expect(plan({a:'6.76',b:'2.24'},9).problem).toContain('must match');
  for (const a of ['-0.01','3.001','','1e4','hello']) expect(plan({a}).rows[0].final).toBeNull();
});

it('keeps cents balanced across zero prices and indivisible splits', () => {
  const d = read();
  const input = lotInput(d,8);
  const plan = (prices: number[]) => receiptPlan({total:901,discount:0,prices},input,['a','b'],{values:{}});
  expect(plan([0,800]).rows.map(r => r.final)).toEqual([0,901]);
  expect(plan([0,0]).method).toBe('equal');
  expect(plan([400,400]).rows.map(r => r.final)).toEqual([451,450]);
});
