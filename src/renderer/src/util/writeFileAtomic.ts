import type * as FsPromises from 'node:fs/promises';
import { nanoid } from 'nanoid';

import { fsOperationWithRetry } from './fsOperationWithRetry';

export type WriteFileAtomicFs = Pick<typeof FsPromises, 'writeFile' | 'rename' | 'unlink' | 'realpath' | 'stat' | 'chmod'>;

const isEnoent = (err: unknown) => err instanceof Error && 'code' in err && err.code === 'ENOENT';

// Returns undefined if the file doesn't exist (yet)
async function ifExists<T>(operation: () => Promise<T>) {
  try {
    return await operation();
  } catch (err) {
    if (isEnoent(err)) return undefined;
    throw err;
  }
}

// Write to a temp file next to the target, then rename it over the target, so that the target is never left
// truncated or with mixed content (e.g. if the app crashes, the disk is full, or two writes overlap).
// - If the target is a symlink, the file it points to is replaced (so the link stays), and the temp file is
//   next to that file, because rename is only atomic within the same file system.
// - The existing file's permissions are kept.
// - The temp file is hidden (dot-prefixed), so a leftover (after a crash) doesn't show up e.g. when opening the folder.
// - On Windows, rename replaces an existing file, but it can fail with EPERM/EBUSY while another process
//   (e.g. anti-virus) has the target open, or while another rename onto it is in progress, so it is retried.
export default async function writeFileAtomic(fs: WriteFileAtomicFs, path: string, data: string) {
  const targetPath = (await ifExists(async () => fs.realpath(path))) ?? path;
  // don't import a path module, so that this can be unit tested without electron (paths can use either separator on Windows)
  const nameIndex = Math.max(targetPath.lastIndexOf('/'), targetPath.lastIndexOf('\\')) + 1;
  const tmpPath = `${targetPath.slice(0, nameIndex)}.${targetPath.slice(nameIndex)}.${nanoid(8)}.tmp`;

  const existingStat = await ifExists(async () => fs.stat(targetPath));

  try {
    await fs.writeFile(tmpPath, data);
    if (existingStat != null) await fs.chmod(tmpPath, existingStat.mode % 0o10000);
    await fsOperationWithRetry(async () => fs.rename(tmpPath, targetPath));
  } catch (err) {
    try {
      await fs.unlink(tmpPath);
    } catch {
      // the temp file may not have been created, or it was already renamed
    }
    throw err;
  }
}
