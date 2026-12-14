import type * as FsPromises from 'node:fs/promises';
import { nanoid } from 'nanoid';

export type WriteFileAtomicFs = Pick<typeof FsPromises, 'writeFile' | 'rename' | 'unlink'>;

// Write to a temp file next to the target, then rename it over the target, so that the target is never left
// truncated or with mixed content (e.g. if the app crashes, the disk is full, or two writes overlap).
// The temp file is in the same directory because rename is only atomic within the same file system.
// On Windows, rename replaces an existing file, but it can fail with EPERM/EBUSY while another process
// (e.g. anti-virus) has the target open, so pass a `rename` that retries.
export default async function writeFileAtomic(fs: WriteFileAtomicFs, path: string, data: string) {
  const tmpPath = `${path}.${nanoid(8)}.tmp`;
  try {
    await fs.writeFile(tmpPath, data);
    await fs.rename(tmpPath, path);
  } catch (err) {
    try {
      await fs.unlink(tmpPath);
    } catch {
      // the temp file may not have been created, or it was already renamed
    }
    throw err;
  }
}
