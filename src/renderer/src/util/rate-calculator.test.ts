import { describe, it, expect } from 'vitest';

import { adjustRate, DEFAULT_PLAYBACK_RATE, toggleRate } from './rate-calculator';

it('inverts for reverse direction', () => {
  const r = adjustRate(1, -1, 2);
  expect(r).toBeLessThan(1);
});

it('uses default rate', () => {
  const r = adjustRate(1, 1);
  expect(r).toBe(DEFAULT_PLAYBACK_RATE);
});

it('allows multiplier override', () => {
  const r = adjustRate(1, 1, Math.PI);
  expect(r).toBe(Math.PI);
});

describe('speeding up', () => {
  it('sets rate to 1 if close to 1', () => {
    expect(adjustRate(1 / DEFAULT_PLAYBACK_RATE + 0.01, 1)).toBe(1);
  });

  it('sets rate to 1 if passing 1', () => {
    expect(adjustRate(0.5, 1, 2)).toBe(1);
  });

  it('will not play faster than 16', () => {
    expect(adjustRate(15.999999, 1, 2)).toBe(16);
  });
});

describe('slowing down', () => {
  it('sets rate to 1 if close to 1', () => {
    expect(adjustRate(DEFAULT_PLAYBACK_RATE + 0.01, -1)).toBe(1);
  });

  it('sets rate to 1 if passing 1', () => {
    expect(adjustRate(1.1, -1, 2)).toBe(1);
  });

  it('will not play slower than 0.1', () => {
    expect(adjustRate(0.1111, -1, 2)).toBe(0.1);
  });
});

describe('toggling', () => {
  it('goes back and forth between the normal and the custom rate', () => {
    expect(toggleRate(3, 1, 3)).toBe(1);
    expect(toggleRate(1, 1, 3)).toBe(3);
  });

  it('uses the output rate as the normal rate', () => {
    expect(toggleRate(3, 1.5, 3)).toBe(1.5);
    expect(toggleRate(1.5, 1.5, 3)).toBe(3);
  });

  it('stays at the normal rate when no custom rate was used yet', () => {
    expect(toggleRate(1, 1, undefined)).toBe(1);
  });
});
