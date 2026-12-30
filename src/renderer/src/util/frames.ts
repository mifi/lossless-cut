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

// Applies the "Shift all start times" / "Shift all end times" export options
export function adjustCutTimes({ cutFrom, cutTo, cutFromAdjustmentFrames, cutToAdjustmentFrames, frameDuration }: {
  cutFrom: number,
  cutTo: number,
  cutFromAdjustmentFrames: number,
  cutToAdjustmentFrames: number,
  frameDuration: number,
}) {
  const cutFromWithAdjustment = cutFrom + cutFromAdjustmentFrames * frameDuration;
  const cutToWithAdjustment = cutTo + cutToAdjustmentFrames * frameDuration;

  // ffmpeg >= 8.1 rejects a negative `-t`, e.g. with cut from/to adjustment on a short segment, so ensure at least one frame.
  // But no more than 1/30 sec, because a frame can be longer than the segment (e.g. a still image with audio)
  const minDuration = Math.min(frameDuration, 1 / 30);

  return { cutFromWithAdjustment, cutDuration: Math.max(cutToWithAdjustment - cutFromWithAdjustment, minDuration) };
}
