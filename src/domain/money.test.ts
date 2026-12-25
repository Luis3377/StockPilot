import { describe, expect, it } from 'vitest';
import { formatPercent, moneyInputError, parseMoneyInput, percent, roundMoney, sumMoney, toCents } from './money';

describe('money', () => {
  it('rounds to cents without floating point drift', () => {
    expect(toCents(1.005)).toBe(101);
    expect(roundMoney(0.1 + 0.2)).toBe(0.3);
    expect(sumMoney([0.1, 0.2, 0.3])).toBe(0.6);
    expect(sumMoney([19.99, 19.99, 19.99])).toBe(59.97);
  });

  it('computes percentages only for positive denominators', () => {
    expect(percent(25, 100)).toBe(25);
    expect(percent(5, 0)).toBeNull();
    expect(percent(5, -10)).toBeNull();
    expect(formatPercent(null)).toBe('—');
    expect(formatPercent(12.345)).toBe('12.3%');
  });

  it('parses typed money', () => {
    expect(parseMoneyInput('')).toBeNull();
    expect(parseMoneyInput('  ')).toBeNull();
    expect(parseMoneyInput('$1,234.50')).toBe(1234.5);
    expect(parseMoneyInput('12')).toBe(12);
    expect(parseMoneyInput('.5')).toBe(0.5);
    expect(parseMoneyInput('-3')).toBe(-3);
    expect(parseMoneyInput('abc')).toBeNaN();
    expect(parseMoneyInput('1.2.3')).toBeNaN();
  });

  // SP-018: a comma used as a decimal mark ("12,50") was stripped, so the amount became 100 times
  // larger. A comma is only accepted as a US thousands separator; anything unclear is refused.
  describe('decimal commas and unclear amounts (SP-018)', () => {
    it.each([
      ['12,50', 'decimal comma'],
      ['0,99', 'decimal comma'],
      ['1.234,56', 'European grouping'],
      ['1,23', 'two digits after a comma'],
      ['1,2345', 'four digits after a comma'],
      ['12,5', 'one digit after a comma'],
      [',50', 'leading comma'],
      ['1,234,5', 'broken grouping'],
      ['1,23,456.00', 'Indian grouping'],
      ['12,345,67', 'broken grouping'],
      ['1 234,56', 'space grouping with decimal comma'],
      ['1 234', 'space between digits'],
      ['1.234.567', 'dots as thousands separators'],
      ['12,,50', 'double comma'],
      ['1,234.5.6', 'two decimal points'],
      ['--5', 'two minus signs'],
      ['5-', 'trailing minus'],
      ['1e3', 'exponent'],
      ['0x10', 'hex'],
      ['Infinity', 'infinity'],
      ['12.50 USD', 'currency code (forms)'],
    ])('refuses %s (%s)', (typed) => {
      expect(parseMoneyInput(typed)).toBeNaN();
    });

    it.each([
      ['1,250', 1250],
      ['1,234.50', 1234.5],
      ['$1,234.50', 1234.5],
      ['12,345,678.90', 12345678.9],
      ['1,000.', 1000],
      ['12.50', 12.5],
      ['12.5', 12.5],
      ['12.', 12],
      ['.99', 0.99],
      ['0.99', 0.99],
      ['  $12.50  ', 12.5],
      ['$ 12.50', 12.5],
      ['€12.50', 12.5],
      ['£1,250.00', 1250],
      ['¥1,250', 1250],
      ['-12.50', -12.5],
      ['-$12.50', -12.5],
      ['$-12.50', -12.5],
      ['(12.50)', -12.5],
      ['($1,234.50)', -1234.5],
      ['0', 0],
      ['007', 7],
    ])('keeps the valid amount %s = %d', (typed, value) => {
      expect(parseMoneyInput(typed)).toBe(value);
    });

    it('explains an unclear comma instead of guessing', () => {
      expect(moneyInputError('12,50')).toMatch(/period for cents.*12\.50/i);
      expect(moneyInputError('1.234,56')).toMatch(/period for cents/i);
      expect(moneyInputError('1,23,456')).toMatch(/thousands/i);
      expect(moneyInputError('abc')).toBe('Enter an amount like 12.50');
      expect(moneyInputError('12.50')).toBeNull();
      expect(moneyInputError('1,250.00')).toBeNull();
      expect(moneyInputError('')).toBeNull();
    });
  });
});
