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

// When concatenating lossless segments with B-frames and/or audio streams, ffmpeg's concat
// demuxer anchors each segment's earliest packet at the cumulative format duration, so the
// segment's opening video frame can start slightly later than that anchor (e.g. ~67-93 ms
// for H.264 B-frame reordering + AAC priming). Measure that delay from actual packets.
export function parseLeadingVideoOffset({ packets, videoStreamIndex, videoStartTime }: {
  packets?: { stream_index?: number, codec_type?: string, pts_time?: string }[] | undefined,
  videoStreamIndex: number,
  videoStartTime?: string | undefined,
}) {
  const validPackets = (packets ?? [])
    .filter((p) => p.stream_index === videoStreamIndex || p.codec_type === 'audio')
    .map((p) => ({ streamIndex: p.stream_index, pts: parseFloat(p.pts_time ?? '') }))
    .filter((p) => Number.isFinite(p.pts));

  if (validPackets.length === 0) return 0;

  const earliestPacketPts = Math.min(...validPackets.map((p) => p.pts));
  const videoPackets = validPackets.filter((p) => p.streamIndex === videoStreamIndex);
  const parsedVideoStart = parseFloat(videoStartTime ?? '');
  const videoPts = videoPackets.length > 0
    ? Math.min(...videoPackets.map((p) => p.pts))
    : (Number.isFinite(parsedVideoStart) ? parsedVideoStart : undefined);

  if (videoPts == null || !Number.isFinite(videoPts)) return 0;
  return Math.max(0, videoPts - earliestPacketPts);
}
