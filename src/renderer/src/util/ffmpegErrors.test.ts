import { test, expect } from 'vitest';

import { getMuxNotSupportedReason, hasMuxHeaderError } from './ffmpegErrors';


// Real stderr from the bundled ffmpeg (abbreviated)
const webmStderr = `Input #0, mov,mp4,m4a,3gp,3g2,mj2, from 'in.mp4':
  Stream #0:0[0x1](und): Video: h264 (High) (avc1 / 0x31637661), yuv444p(progressive), 320x240, 22 kb/s, 25 fps
Stream mapping:
  Stream #0:0 -> #0:0 (copy)
[webm @ 0x55c1837c9440] Only VP8 or VP9 or AV1 video and Vorbis or Opus audio and WebVTT subtitles are supported for WebM.
[out#0/webm @ 0x55c1837ba440] Could not write header (incorrect codec parameters ?): Invalid argument
Conversion failed!
`;

const ipodStderr = `[ipod @ 0x5599fffb1000] Warning, extension is not .m4a nor .m4v Quicktime/Ipod might not play the file
[ipod @ 0x5599fffb1000] Could not find tag for codec mp3 in stream #0, codec not currently supported in container
[out#0/ipod @ 0x5599fffb0f00] Could not write header (incorrect codec parameters ?): Invalid argument
Conversion failed!
`;

test('hasMuxHeaderError', () => {
  expect(hasMuxHeaderError(webmStderr)).toBe(true);
  expect(hasMuxHeaderError('[out#0/wav @ 0x564953d14ec0] Could not write header (incorrect codec parameters ?): Function not implemented')).toBe(true);
  // ffmpeg < 6.1
  expect(hasMuxHeaderError('Could not write header for output file #0 (incorrect codec parameters ?): Invalid argument')).toBe(true);
  // I/O errors are not about the codecs
  expect(hasMuxHeaderError('[out#0/mp4 @ 0x55c1837ba440] Could not write header (incorrect codec parameters ?): Input/output error')).toBe(false);
  expect(hasMuxHeaderError('Conversion failed!')).toBe(false);
});

test('getMuxNotSupportedReason', () => {
  expect(getMuxNotSupportedReason(webmStderr)).toBe('Only VP8 or VP9 or AV1 video and Vorbis or Opus audio and WebVTT subtitles are supported for WebM.');
  // the last line from the muxer
  expect(getMuxNotSupportedReason(ipodStderr.replaceAll('\n', '\r\n'))).toBe('Could not find tag for codec mp3 in stream #0, codec not currently supported in container');
  // lines from other muxers/decoders are ignored
  expect(getMuxNotSupportedReason('[mp4 @ 0x1] something\n[out#0/wav @ 0x2] Could not write header (incorrect codec parameters ?): Invalid argument')).toBeUndefined();
  expect(getMuxNotSupportedReason('[webm @ 0x1] Only VP8 [...]\nCould not write header for output file #0 (incorrect codec parameters ?): Invalid argument')).toBeUndefined();
  expect(getMuxNotSupportedReason('Conversion failed!')).toBeUndefined();
});
