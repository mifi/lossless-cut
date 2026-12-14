// e.g. "[out#0/webm @ 0x55c1837ba440] Could not write header (incorrect codec parameters ?): Invalid argument"
// or from ffmpeg < 6.1: "Could not write header for output file #0 (incorrect codec parameters ?): Invalid argument"
// Only these errors mean that the muxer refused the streams (e.g. "Function not implemented" for opus in WAV), others can be I/O errors
const muxHeaderErrorRegex = /^(?:\[out#\d+\/(\w+) @ 0x[\da-f]+\] Could not write header|Could not write header for output file #\d+) \(incorrect codec parameters \?\): (?:Invalid argument|Function not implemented)/;

const splitLines = (stderr: string) => stderr.split(/\r?\n|\r/);

/** The muxer refused the streams, usually because the output format doesn't support one of the codecs */
export const hasMuxHeaderError = (stderr: string) => splitLines(stderr).some((line) => muxHeaderErrorRegex.test(line));

/** The muxer's own explanation, logged right before the header error, e.g. "[webm @ 0x55c1837c9440] Only VP8 or VP9 or AV1 video and Vorbis or Opus audio and WebVTT subtitles are supported for WebM." */
export function getMuxNotSupportedReason(stderr: string) {
  const lines = splitLines(stderr);
  const headerErrorIndex = lines.findIndex((line) => muxHeaderErrorRegex.test(line));
  // the old error format doesn't tell which muxer it is
  const muxer = lines[headerErrorIndex]?.match(muxHeaderErrorRegex)?.[1];
  if (muxer == null) return undefined;
  const muxerLinePrefix = new RegExp(`^\\[${muxer} @ 0x[\\da-f]+\\] `);
  return lines.slice(0, headerErrorIndex).findLast((line) => muxerLinePrefix.test(line))?.replace(muxerLinePrefix, '');
}
