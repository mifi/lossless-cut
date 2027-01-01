// eslint-disable-next-line import-js/no-extraneous-dependencies
import { describe, expect, test } from 'vitest';

import { keyboardActionSchema, keyBindingSchema } from './types.ts';

describe('keyboardActionSchema', () => {
  test('accepts fixInvalidTimestamps', () => {
    expect(keyboardActionSchema.parse('fixInvalidTimestamps')).toBe('fixInvalidTimestamps');
    expect(keyBindingSchema.parse({ keys: 'D', action: 'fixInvalidTimestamps' })).toStrictEqual({ keys: 'D', action: 'fixInvalidTimestamps' });
  });

  test('rejects unknown actions', () => {
    expect(keyboardActionSchema.safeParse('notAnAction').success).toBe(false);
  });
});
