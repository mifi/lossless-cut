import { formatFfmpegNumber } from '../../../common/util';


// Our times (timeline, segments, ffmpeg's input `-ss`) are relative to the file's start time, but ffprobe's packet `pts_time`
// and absolute `-read_intervals` are not. This matters for files with a non-zero start time, like MPEG-TS #3210
// So we read intervals relative to the start time (ffprobe's `+` syntax), and subtract the start time from `pts_time`.

export const getReadIntervalsArgs = ({ from, to }: { from?: number | undefined, to?: number | undefined }) => (
  from != null && to != null ? ['-read_intervals', `+${formatFfmpegNumber(from)}%+${formatFfmpegNumber(Math.max(to - from, 0))}`] : []
);

export function parseFfprobePackets({ packets, format }: {
  packets?: { flags: string, pts_time?: string }[] | undefined,
  format?: { start_time?: string } | undefined,
}) {
  const startTime = parseFloat(format?.start_time ?? '');
  const startTimeOffset = Number.isNaN(startTime) ? 0 : startTime;

  return (packets ?? [])
    .map((p) => ({
      keyframe: p.flags.startsWith('K'),
      time: parseFloat(p.pts_time ?? '') - startTimeOffset,
    }))
    .filter((p) => !Number.isNaN(p.time));
}
