import { describe, expect, it } from 'vitest';
import { normalizeReviewScore } from './score';

describe('normalizeReviewScore', () => {
  it('keeps stored 0-100 scores on the scale the UI prints', () => {
    expect(normalizeReviewScore(8)).toBe(8);
    expect(normalizeReviewScore(85)).toBe(85);
    expect(normalizeReviewScore(0)).toBe(0);
    expect(normalizeReviewScore(100)).toBe(100);
  });

  it('rounds and clamps out-of-range input to the 0-100 domain', () => {
    expect(normalizeReviewScore(84.6)).toBe(85);
    expect(normalizeReviewScore(-4)).toBe(0);
    expect(normalizeReviewScore(140)).toBe(100);
    expect(normalizeReviewScore(Number.NaN)).toBe(0);
  });
});
