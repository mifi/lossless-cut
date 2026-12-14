import * as fs from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { basename, dirname, join } from 'node:path';
import { afterEach, beforeEach, expect, it } from 'vitest';

import writeFileAtomic from './writeFileAtomic';

let dir: string;
let path: string;

beforeEach(async () => {
  // realpath because tmpdir can be a symlink (macOS) or a short 8.3 path (Windows), and writeFileAtomic resolves the real path
  dir = await fs.realpath(await fs.mkdtemp(join(tmpdir(), 'writeFileAtomic-')));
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
  const error = Object.assign(new Error('rename failed'), { code: 'EACCES' }); // not retried
  await expect(writeFileAtomic({ ...fs, rename: async () => { throw error; } }, path, 'new')).rejects.toBe(error);
  await expect(fs.readFile(path, 'utf8')).resolves.toBe('original');
  await expect(fs.readdir(dir)).resolves.toStrictEqual(['file-proj.llc']);
});

it('retries the rename if the target is locked (e.g. by anti-virus on Windows)', async () => {
  await fs.writeFile(path, 'original');
  let attempts = 0;
  await writeFileAtomic({
    ...fs,
    rename: async (from, to) => {
      attempts += 1;
      if (attempts === 1) throw Object.assign(new Error('locked'), { code: 'EPERM' });
      return fs.rename(from, to);
    },
  }, path, 'new');
  expect(attempts).toBe(2);
  await expect(fs.readFile(path, 'utf8')).resolves.toBe('new');
  await expect(fs.readdir(dir)).resolves.toStrictEqual(['file-proj.llc']);
});

// On Windows, overlapping renames onto the same file can fail with EPERM, so this also relies on the rename being retried
it('never leaves mixed content when writes overlap', { timeout: 30_000 }, async () => {
  const long = `${'L'.repeat(3000)}}`;
  const short = `${'S'.repeat(1000)}}`;
  for (let i = 0; i < 30; i += 1) {
    // eslint-disable-next-line no-await-in-loop
    await Promise.all([writeFileAtomic(fs, path, long), writeFileAtomic(fs, path, short)]);
    // eslint-disable-next-line no-await-in-loop
    expect([long, short]).toContain(await fs.readFile(path, 'utf8'));
  }
  await expect(fs.readdir(dir)).resolves.toStrictEqual(['file-proj.llc']);
});

it('replaces the target of a symlink, keeping the link', async ({ skip }) => {
  const targetPath = join(dir, 'target.llc');
  await fs.writeFile(targetPath, 'original');
  try {
    await fs.symlink(targetPath, path);
  } catch (err) {
    // creating symlinks on Windows requires admin or developer mode
    if (process.platform === 'win32' && err instanceof Error && 'code' in err && err.code === 'EPERM') skip('no permission to create symlinks');
    throw err;
  }
  await writeFileAtomic(fs, path, 'new');
  await expect(fs.lstat(path).then((stat) => stat.isSymbolicLink())).resolves.toBe(true);
  await expect(fs.readFile(targetPath, 'utf8')).resolves.toBe('new');
  await expect(fs.readdir(dir).then((names) => names.toSorted((a, b) => a.localeCompare(b)))).resolves.toStrictEqual(['file-proj.llc', 'target.llc']);
});

it.skipIf(process.platform === 'win32')('keeps the permissions of the existing file', async () => {
  await fs.writeFile(path, 'original');
  await fs.chmod(path, 0o600);
  await writeFileAtomic(fs, path, 'new');
  await expect(fs.stat(path).then((stat) => stat.mode % 0o1000)).resolves.toBe(0o600);
});

it('uses a hidden temp file in the same directory', async () => {
  const writtenPaths: string[] = [];
  await writeFileAtomic({ ...fs, writeFile: async (p, data) => { writtenPaths.push(p as string); return fs.writeFile(p, data); } }, path, 'data');
  expect(writtenPaths).toHaveLength(1);
  expect(dirname(writtenPaths[0]!)).toBe(dir);
  expect(basename(writtenPaths[0]!)).toMatch(/^\.file-proj\.llc\.[\w-]{8}\.tmp$/);
});
