import { formatFfmpegNumber } from '../../../common/util';


// Our times (timeline, segments, ffmpeg's input `-ss`) are relative to the file's start time, but ffprobe's packet `pts_time`
// and `-read_intervals` are absolute. This matters for files with a non-zero start time, like MPEG-TS #3210
// So we add the start time to the intervals, and subtract it from `pts_time`.
// Note: we don't use ffprobe's relative `+` interval syntax, because the end would then be relative to the first packet read
// (the keyframe before `from`), and it fails for files without a start time.

export function parseStartTime(startTime: string | undefined) {
  const parsed = parseFloat(startTime ?? '');
  return Number.isNaN(parsed) ? 0 : parsed;
}

export const getReadIntervalsArgs = ({ from, to, startTime }: { from?: number | undefined, to?: number | undefined, startTime: number }) => (
  from != null && to != null ? ['-read_intervals', `${formatFfmpegNumber(from + startTime)}%${formatFfmpegNumber(to + startTime)}`] : []
);

export const parseFfprobePackets = ({ packets, startTime }: {
  packets?: { flags: string, pts_time?: string }[] | undefined,
  startTime: number,
}) => (packets ?? [])
  .map((p) => ({
    keyframe: p.flags.startsWith('K'),
    time: parseFloat(p.pts_time ?? '') - startTime,
  }))
  .filter((p) => !Number.isNaN(p.time));

export interface TimeInterval {
  from: number,
  to: number,
}

export function mergeTimeIntervals(intervals: TimeInterval[]): TimeInterval[] {
  const sorted = [...intervals].sort((a, b) => a.from - b.from);
  const merged: TimeInterval[] = [];
  sorted.forEach((interval) => {
    const last = merged[merged.length - 1];
    if (last != null && interval.from <= last.to) {
      last.to = Math.max(last.to, interval.to);
    } else {
      merged.push({ ...interval });
    }
  });
  return merged;
}

// Find the nearest keyframe in the given direction, but only if the whole way from `time` to
// that keyframe is covered by intervals whose keyframes have been loaded. Otherwise the nearest
// *loaded* keyframe may be far away (e.g. in a previously visited part of the file) and seeking
// to it would skip every keyframe in the unloaded region in between. See #1311.
export function findKeyframeSeekTime({ keyframeTimes, time, direction, loadedIntervals }: {
  keyframeTimes: number[],
  time: number,
  direction: number,
  loadedIntervals: TimeInterval[],
}) {
  const candidates = keyframeTimes.filter((keyframeTime) => (direction > 0 ? keyframeTime >= time : keyframeTime <= time));
  if (candidates.length === 0) return undefined;
  const nearest = direction > 0 ? Math.min(...candidates) : Math.max(...candidates);
  const from = Math.min(time, nearest);
  const to = Math.max(time, nearest);
  const isCovered = mergeTimeIntervals(loadedIntervals).some((interval) => interval.from <= from && interval.to >= to);
  return isCovered ? nearest : undefined;
}
