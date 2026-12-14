import { expect, it } from 'vitest';

import { fsOperationWithRetry } from './fsOperationWithRetry';

const failingOperation = (code: string, failures: number) => {
  let attempts = 0;
  const operation = async () => {
    attempts += 1;
    if (attempts <= failures) throw Object.assign(new Error(code), { code });
    return 'done';
  };
  return { operation, getAttempts: () => attempts };
};

it('retries when the file is locked', async () => {
  const { operation, getAttempts } = failingOperation('EPERM', 2);
  await expect(fsOperationWithRetry(operation, { minTimeout: 1, maxTimeout: 1 })).resolves.toBe('done');
  expect(getAttempts()).toBe(3);
});

it('does not retry other errors', async () => {
  const { operation, getAttempts } = failingOperation('ENOENT', 1);
  await expect(fsOperationWithRetry(operation, { minTimeout: 1, maxTimeout: 1 })).rejects.toThrow('ENOENT');
  expect(getAttempts()).toBe(1);
});
