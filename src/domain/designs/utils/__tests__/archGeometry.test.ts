import { describe, expect, it } from 'vitest';

import { calculateArcLength, calculateCircularArchYAtX } from '../archGeometry';

describe('archGeometry', () => {
  it('calculates circular arch radius and length from chord width and rise height', () => {
    const result = calculateArcLength(1600, 620);

    expect(result.radiusMm).toBeCloseTo(826.13, 2);
    expect(result.arcLengthMm).toBeCloseTo(2178.7, 2);
  });

  it('returns the top y position on the same circular arch', () => {
    expect(calculateCircularArchYAtX(800, 1600, 620)).toBeCloseTo(0, 6);
    expect(calculateCircularArchYAtX(0, 1600, 620)).toBeCloseTo(620, 6);
    expect(calculateCircularArchYAtX(1600, 1600, 620)).toBeCloseTo(620, 6);
  });
});
