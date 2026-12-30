import { test, expect, vi } from 'vitest';

import { mapRecommendedDefaultFormat } from './ffmpeg';
import type { FFprobeStream } from '../../common/ffprobe';

vi.hoisted(() => {
  vi.stubGlobal('window', { require: () => ({ require: () => ({ ffmpeg: {} }) }) });
});
vi.mock('./util', () => ({}));
vi.mock('./mainApi', () => ({ default: {} }));

const makeStreams = (...codecNames: string[]) => codecNames.map((codecName) => ({ codec_name: codecName }) as FFprobeStream);

const recommend = (sourceFormat: string, ...codecNames: string[]) => mapRecommendedDefaultFormat({ sourceFormat, streams: makeStreams(...codecNames) }).format;

test('mapRecommendedDefaultFormat recommends Matroska for audio that neither MP4 nor MOV can hold', () => {
  expect(recommend('mp4', 'h264', 'adpcm_ima_wav')).toBe('matroska');
  expect(recommend('mp4', 'h264', 'adpcm_ms')).toBe('matroska');
  expect(recommend('mp4', 'h264', 'pcm_s16le', 'adpcm_ima_wav')).toBe('matroska');
});

test('mapRecommendedDefaultFormat keeps recommending MOV for audio that MOV can hold', () => {
  expect(recommend('mp4', 'h264', 'pcm_s16le')).toBe('mov');
  expect(recommend('mp4', 'h264', 'adpcm_ima_qt')).toBe('mov');
  expect(recommend('mp4', 'h264', 'pcm_mulaw')).toBe('mov');
});

test('mapRecommendedDefaultFormat keeps the source format otherwise', () => {
  expect(recommend('mp4', 'h264', 'aac')).toBe('mp4');
  expect(recommend('avi', 'mjpeg', 'adpcm_ima_wav')).toBe('avi');
});
