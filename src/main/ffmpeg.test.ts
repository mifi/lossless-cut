import { once } from 'node:events';
import { Readable } from 'node:stream';
import { execa } from 'execa';
// eslint-disable-next-line import-js/no-extraneous-dependencies
import { describe, expect, test, vi } from 'vitest';

import { detectSceneChanges } from './ffmpeg.ts';

vi.mock('electron', () => ({ app: {} }));
vi.mock('./logger.js', () => ({ default: { info: vi.fn<() => void>() } }));
vi.mock('execa', () => ({ execa: vi.fn<typeof execa>() }));

function detectScenes(timestamps: number[], error?: Error) {
  const stdout = Readable.from(timestamps.map((time, i) => `frame:${i} pts:${i} pts_time:${time}\n`));
  const completed = (async () => {
    await once(stdout, 'end');
    if (error) throw error;
  })();
  vi.mocked(execa).mockReturnValueOnce(Object.assign(completed, { stdout, stderr: null }) as unknown as ReturnType<typeof execa>);

  const segments: { start: number, end: number }[] = [];
  const detection = detectSceneChanges({
    filePath: 'fixture.mp4',
    streamId: undefined,
    minChange: 0.3,
    onProgress: vi.fn<(progress: number) => void>(),
    onSegmentDetected: (segment) => {
      segments.push(segment);
    },
    from: 10,
    to: 20,
    ffmpegHwaccel: 'none',
  });
  return { detection, segments };
}

describe('detectSceneChanges', () => {
  test('preserves the scenes before the first change and after the last change', async () => {
    const { detection, segments } = detectScenes([2, 7]);
    await detection;
    expect(segments).toStrictEqual([{ start: 10, end: 12 }, { start: 12, end: 17 }, { start: 17, end: 20 }]);
  });

  test('ignores duplicate timestamps and changes at or beyond the range boundaries', async () => {
    const { detection, segments } = detectScenes([0, 2, 2, 7, 10, 11]);
    await detection;
    expect(segments).toStrictEqual([{ start: 10, end: 12 }, { start: 12, end: 17 }, { start: 17, end: 20 }]);
  });

  test('keeps the selected range as one scene when there are no changes', async () => {
    const { detection, segments } = detectScenes([]);
    await detection;
    expect(segments).toStrictEqual([{ start: 10, end: 20 }]);
  });

  test('does not emit an unscanned final scene if FFmpeg fails', async () => {
    const error = new Error('Detection interrupted');
    const { detection, segments } = detectScenes([2], error);
    await expect(detection).rejects.toBe(error);
    expect(segments).toStrictEqual([{ start: 10, end: 12 }]);
  });
});
