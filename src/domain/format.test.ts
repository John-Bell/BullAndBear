import { describe, expect, it } from 'vitest';
import { formatQuarterLabel } from './format';

describe('formatQuarterLabel', () => {
  it('formats Opening (0) and sequential quarters into Q1-Q4 · Year N labels', () => {
    expect(formatQuarterLabel(0)).toBe('Opening');
    expect(formatQuarterLabel(1)).toBe('Q1 · Year 1');
    expect(formatQuarterLabel(4)).toBe('Q4 · Year 1');
    expect(formatQuarterLabel(5)).toBe('Q1 · Year 2');
    expect(formatQuarterLabel(16)).toBe('Q4 · Year 4');
  });
});
