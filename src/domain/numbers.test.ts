// Typed numbers (quantities, counts, percentages, hours, settings) are read strictly, like money
// (SP-018): Number() turned "1e3" into 1000, "0x10" into 16 and "Infinity" into a number.

import { describe, expect, it } from 'vitest';
import { parseNumberInput, wholeNumberError } from './numbers';

describe('parseNumberInput', () => {
  it.each([
    ['3', 3],
    [' 12 ', 12],
    ['-3', -3],
    ['1.5', 1.5],
    ['.5', 0.5],
    ['2.', 2],
    ['007', 7],
    ['1,000', 1000],
    ['12,345.5', 12345.5],
    ['0', 0],
  ])('reads %j as %d', (raw, value) => {
    expect(parseNumberInput(raw)).toBe(value);
  });

  it.each(['', ' ', '1e3', '1E3', '0x10', '0b11', 'Infinity', '-Infinity', 'NaN', '12,5', '1,00', '1 000', '1.2.3', '--3', '3-', '+3', 'three', '12abc', '1,234,5'])(
    'refuses %j',
    (raw) => {
      expect(parseNumberInput(raw)).toBeNaN();
    },
  );
});

describe('wholeNumberError: one wording while typing and after Save', () => {
  it('says what is wrong in the words the quantity field uses', () => {
    expect(wholeNumberError('')).toBeNull();
    expect(wholeNumberError('3')).toBeNull();
    expect(wholeNumberError('1,250')).toBeNull();
    expect(wholeNumberError('1e3')).toBe('Enter a number, like 3.');
    expect(wholeNumberError('three')).toBe('Enter a number, like 3.');
    expect(wholeNumberError('-')).toBe('Enter a number, like 3.');
    expect(wholeNumberError('1.5')).toBe('Use a whole number, like 3.');
    expect(wholeNumberError('-2')).toBe('Can’t be negative.');
    expect(wholeNumberError('0', 1)).toBe('Must be at least 1.');
    expect(wholeNumberError('12', 0, 10)).toBe('Can’t be more than 10.');
  });
});
