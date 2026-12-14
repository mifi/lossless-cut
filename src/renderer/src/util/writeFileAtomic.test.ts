import * as fs from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';

import writeFileAtomic from './writeFileAtomic';

let dir: string;
let path: string;

beforeEach(async () => {
  dir = await fs.mkdtemp(join(tmpdir(), 'writeFileAtomic-'));
  path = join(dir, 'file-proj.llc');
});

afterEach(async () => {
  await fs.rm(dir, { recursive: true, force: true });
});

it('writes a new file and replaces an existing one, without leaving temp files', async () => {
  await writeFileAtomic(fs, path, 'first');
  await expect(fs.readFile(path, 'utf8')).resolves.toBe('first');
  await writeFileAtomic(fs, path, 'second');
  await expect(fs.readFile(path, 'utf8')).resolves.toBe('second');
  await expect(fs.readdir(dir)).resolves.toStrictEqual(['file-proj.llc']);
});

it('keeps the existing file and removes the temp file if the rename fails', async () => {
  await fs.writeFile(path, 'original');
  const error = Object.assign(new Error('rename failed'), { code: 'EPERM' });
  await expect(writeFileAtomic({ ...fs, rename: async () => { throw error; } }, path, 'new')).rejects.toBe(error);
  await expect(fs.readFile(path, 'utf8')).resolves.toBe('original');
  await expect(fs.readdir(dir)).resolves.toStrictEqual(['file-proj.llc']);
});

it('never leaves mixed content when writes overlap', async () => {
  const long = `${'L'.repeat(3000)}}`;
  const short = `${'S'.repeat(1000)}}`;
  for (let i = 0; i < 100; i += 1) {
    // eslint-disable-next-line no-await-in-loop
    await Promise.all([writeFileAtomic(fs, path, long), writeFileAtomic(fs, path, short)]);
    // eslint-disable-next-line no-await-in-loop
    expect([long, short]).toContain(await fs.readFile(path, 'utf8'));
  }
  await expect(fs.readdir(dir)).resolves.toStrictEqual(['file-proj.llc']);
});
