import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
// eslint-disable-next-line import-js/no-extraneous-dependencies
import { test, expect, vi } from 'vitest';

import { packageFamilyName } from './devirtualizePath.js';

vi.mock('electron', () => ({ app: {} }));

// https://learn.microsoft.com/en-us/windows/apps/desktop/modernize/package-identity-overview#publisher-id
function getPublisherId(publisher: string) {
  const hash = createHash('sha256').update(publisher, 'utf16le').digest().subarray(0, 8);
  // 64 bits + 1 padding bit = 13 Crockford base32 characters
  const bits = `${[...hash].map((byte) => byte.toString(2).padStart(8, '0')).join('')}0`;
  return bits.match(/.{5}/g)!.map((chunk) => '0123456789abcdefghjkmnpqrstvwxyz'[parseInt(chunk, 2)]).join('');
}

test('packageFamilyName matches build.appx in package.json', () => {
  const { identityName, publisher } = JSON.parse(readFileSync(new URL('../../package.json', import.meta.url), 'utf8')).build.appx;
  expect(packageFamilyName).toBe(`${identityName}_${getPublisherId(publisher)}`);
});
