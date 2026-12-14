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
