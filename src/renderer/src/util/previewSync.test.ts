import { describe, expect, test } from 'vitest';

import { getPreviewRateFactor } from './previewSync';

describe('getPreviewRateFactor', () => {
  test('in sync', () => {
    expect(getPreviewRateFactor(0, 1)).toBe(1);
    expect(getPreviewRateFactor(0.05, 1)).toBe(1);
    expect(getPreviewRateFactor(-0.05, 1)).toBe(1);
  });

  test('behind', () => {
    expect(getPreviewRateFactor(0.5, 1)).toBe(1.5);
    expect(getPreviewRateFactor(0.2, 1)).toBe(1.05);
    expect(getPreviewRateFactor(0.2, 1.5)).toBe(1.05);
  });

  test('ahead', () => {
    expect(getPreviewRateFactor(-0.2, 1)).toBe(0.95);
  });

  test('keeps correcting until almost in sync', () => {
    expect(getPreviewRateFactor(0.05, 1.05)).toBe(1.05);
    expect(getPreviewRateFactor(0.05, 1.5)).toBe(1.05);
    expect(getPreviewRateFactor(-0.05, 0.95)).toBe(0.95);
    expect(getPreviewRateFactor(0.02, 1.05)).toBe(1);
    expect(getPreviewRateFactor(-0.02, 0.95)).toBe(1);
  });

  test('stops correcting on overshoot', () => {
    expect(getPreviewRateFactor(-0.05, 1.05)).toBe(1);
    expect(getPreviewRateFactor(0.05, 0.95)).toBe(1);
  });
});
