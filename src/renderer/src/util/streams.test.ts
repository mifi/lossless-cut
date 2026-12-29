import { test, expect } from 'vitest';

import { enableAudioTrack, enableVideoTrack, getAudioCutOptions, getEffectiveAvoidNegativeTs, getKeyframeCutSeekCompensation, getMapStreamsArgs, getStreamIdsToCopy, isCopyingOnlyAudioStreams, hasFileEdits, hasStreamEdits } from './streams';
import type { FFprobeStreamDisposition } from '../../../common/ffprobe';
import type { ChromiumHTMLVideoElement, LiteFFprobeStream } from '../types';


const makeDisposition = (override?: Partial<FFprobeStreamDisposition>): FFprobeStreamDisposition => ({
  default: 0,
  dub: 0,
  original: 0,
  comment: 0,
  lyrics: 0,
  karaoke: 0,
  forced: 0,
  hearing_impaired: 0,
  visual_impaired: 0,
  clean_effects: 0,
  attached_pic: 0,
  timed_thumbnails: 0,
  captions: 0,
  descriptions: 0,
  metadata: 0,
  dependent: 0,
  still_image: 0,
  ...override,
});

const streams1: LiteFFprobeStream[] = [
  { index: 0, codec_type: 'video', codec_tag: '0x0000', codec_name: 'mjpeg', time_base: '', disposition: makeDisposition({ attached_pic: 1 }) },
  { index: 1, codec_type: 'audio', codec_tag: '0x6134706d', codec_name: 'aac', time_base: '', disposition: makeDisposition() },
  { index: 2, codec_type: 'video', codec_tag: '0x31637661', codec_name: 'h264', time_base: '', disposition: makeDisposition() },
  { index: 3, codec_type: 'video', codec_tag: '0x0000', codec_name: 'hevc', time_base: '', disposition: makeDisposition() },
  { index: 4, codec_type: 'audio', codec_tag: '0x6134706d', codec_name: 'aac', time_base: '', disposition: makeDisposition() },
  { index: 5, codec_type: 'attachment', codec_tag: '0x0000', codec_name: 'ttf', time_base: '', disposition: makeDisposition() },
  { index: 6, codec_type: 'data', codec_tag: '0x64636d74', codec_name: '', time_base: '', disposition: makeDisposition() },
  { index: 7, codec_type: 'subtitle', codec_tag: '0x0000', codec_name: 'subrip', time_base: '', disposition: makeDisposition() },
];

const path = '/path/to/file';

const allFilesMeta = { [path]: { streams: streams1 } };

// Some files haven't got a valid video codec tag set, so change it to hvc1 (default by ffmpeg is hev1 which doesn't work in QuickTime)
// https://github.com/mifi/lossless-cut/issues/1032
// https://stackoverflow.com/questions/63468587/what-hevc-codec-tag-to-use-with-fmp4-hvc1-or-hev1
// https://stackoverflow.com/questions/32152090/encode-h265-to-hvc1-codec
test('getMapStreamsArgs', () => {
  const outFormat = 'mp4';

  expect(getMapStreamsArgs({
    allFilesMeta,
    copyFileStreams: [{ path, streamIds: streams1.map((stream) => stream.index) }],
    outFormat,
  })).toStrictEqual([
    '-map', '0:0', '-c:0', 'copy',
    '-map', '0:1', '-c:1', 'copy',
    '-map', '0:2', '-c:2', 'copy',
    '-map', '0:3', '-c:3', 'copy',
    '-map', '0:4', '-c:4', 'copy',
    '-map', '0:5', '-c:5', 'copy',
    '-map', '0:6', '-c:6', 'copy',
    '-map', '0:7', '-c:7', 'mov_text',
  ]);
});

test('getMapStreamsArgs, flac re-encode sets frame size', () => {
  const flacStreams: LiteFFprobeStream[] = [
    { index: 0, codec_type: 'video', codec_tag: '0x0000', codec_name: 'mjpeg', time_base: '', disposition: makeDisposition({ attached_pic: 1 }) },
    { index: 1, codec_type: 'audio', codec_tag: '0x0000', codec_name: 'flac', time_base: '', disposition: makeDisposition() },
  ];
  expect(getMapStreamsArgs({
    allFilesMeta: { [path]: { streams: flacStreams } },
    copyFileStreams: [{ path, streamIds: [0, 1] }],
    outFormat: 'flac',
    needFlac: true,
  })).toStrictEqual([
    '-map', '0:0', '-c:0', 'copy',
    '-map', '0:1', '-c:1', 'flac', '-frame_size:1', '4608',
  ]);
});

test('getMapStreamsArgs, subtitles to matroska', () => {
  const outFormat = 'matroska';

  const streams: LiteFFprobeStream[] = [
    { index: 0, codec_type: 'subtitle', codec_tag: '0x67337874', codec_name: 'mov_text', time_base: '', disposition: makeDisposition() },
  ];

  expect(getMapStreamsArgs({
    allFilesMeta: { [path]: { streams } },
    copyFileStreams: [{ path, streamIds: streams.map((stream) => stream.index) }],
    outFormat,
  })).toStrictEqual([
    '-map', '0:0', '-c:0', 'srt',
  ]);
});

test('getMapStreamsArgs, disposition', () => {
  const outFormat = 'mp4';

  expect(getMapStreamsArgs({
    allFilesMeta,
    copyFileStreams: [{ path, streamIds: [0] }],
    outFormat,
    manuallyCopyDisposition: true,
  })).toStrictEqual([
    '-map', '0:0',
    '-c:0', 'copy',
    '-disposition:0', 'attached_pic',
  ]);
});

test('getMapStreamsArgs, smart cut', () => {
  const outFormat = 'mp4';

  expect(getMapStreamsArgs({
    allFilesMeta,
    copyFileStreams: [{ path, streamIds: [1, 2, 4, 5, 6, 7] }], // only 1 video stream and the rest
    outFormat,
    manuallyCopyDisposition: true,
    getVideoArgs: ({ streamIndex, outputIndex }) => {
      if (streamIndex === 2) {
        return [
          `-c:${outputIndex}`, 'h264',
          `-b:${outputIndex}`, '123456789',
        ];
      }
      return undefined;
    },
  })).toStrictEqual([
    '-map', '0:1',
    '-c:0', 'copy',
    '-map', '0:2',
    '-c:1', 'h264',
    '-b:1', '123456789',
    '-map', '0:4',
    '-c:2', 'copy',
    '-map', '0:5',
    '-c:3', 'copy',
    '-map', '0:6',
    '-c:4', 'copy',
    '-map', '0:7',
    '-c:5', 'mov_text',
  ]);
});

test('getStreamIdsToCopy, includeAllStreams false', () => {
  const { streamIdsToCopy, excludedStreamIds } = getStreamIdsToCopy({ streams: streams1, includeAllStreams: false });
  expect(streamIdsToCopy).toStrictEqual([2, 1, 7]);
  expect(excludedStreamIds).toStrictEqual([0, 3, 4, 5, 6]);
});

test('srt output', () => {
  expect(getMapStreamsArgs({
    allFilesMeta: { [path]: { streams: [{ index: 0, codec_type: 'subtitle', codec_tag: '0x67337874', codec_name: 'mov_text', time_base: '', disposition: makeDisposition() }] } },
    copyFileStreams: [{ path, streamIds: [0] }],
    outFormat: 'srt',
  })).toStrictEqual([
    '-map', '0:0', '-c:0', 'srt',
  ]);
});

test('webvtt output', () => {
  expect(getMapStreamsArgs({
    allFilesMeta: { [path]: { streams: [{ index: 0, codec_type: 'subtitle', codec_tag: '0x67337874', codec_name: 'mov_text', time_base: '', disposition: makeDisposition() }] } },
    copyFileStreams: [{ path, streamIds: [0] }],
    outFormat: 'webvtt',
  })).toStrictEqual([
    '-map', '0:0', '-c:0', 'webvtt',
  ]);
});

test('ass output', () => {
  expect(getMapStreamsArgs({
    allFilesMeta: { [path]: { streams: [{ index: 0, codec_type: 'subtitle', codec_tag: '0x67337874', codec_name: 'mov_text', time_base: '', disposition: makeDisposition() }] } },
    copyFileStreams: [{ path, streamIds: [0] }],
    outFormat: 'ass',
  })).toStrictEqual([
    '-map', '0:0', '-c:0', 'ass',
  ]);
});

// stream 0 of `streams1` is an attached_pic (cover art) mjpeg stream
// https://github.com/mifi/lossless-cut/issues/3009
test('getEffectiveAvoidNegativeTs, downgrades to auto when copying cover art', () => {
  expect(getEffectiveAvoidNegativeTs({
    avoidNegativeTs: 'make_zero',
    allFilesMeta,
    copyFileStreams: [{ path, streamIds: [0, 1] }],
  })).toBe('auto');

  expect(getEffectiveAvoidNegativeTs({
    avoidNegativeTs: 'make_non_negative',
    allFilesMeta,
    copyFileStreams: [{ path, streamIds: [0, 1] }],
  })).toBe('auto');
});

test('getEffectiveAvoidNegativeTs, passes through when not copying cover art', () => {
  expect(getEffectiveAvoidNegativeTs({
    avoidNegativeTs: 'make_zero',
    allFilesMeta,
    copyFileStreams: [{ path, streamIds: [1, 2] }],
  })).toBe('make_zero');

  expect(getEffectiveAvoidNegativeTs({
    avoidNegativeTs: 'make_non_negative',
    allFilesMeta,
    copyFileStreams: [{ path, streamIds: [1, 2] }],
  })).toBe('make_non_negative');
});

test('getEffectiveAvoidNegativeTs, leaves other values alone', () => {
  const copyFileStreams = [{ path, streamIds: [0, 1] }];

  expect(getEffectiveAvoidNegativeTs({ avoidNegativeTs: 'auto', allFilesMeta, copyFileStreams })).toBe('auto');
  expect(getEffectiveAvoidNegativeTs({ avoidNegativeTs: 'disabled', allFilesMeta, copyFileStreams })).toBe('disabled');
  expect(getEffectiveAvoidNegativeTs({ avoidNegativeTs: undefined, allFilesMeta, copyFileStreams })).toBeUndefined();
});

// see `streams1`: 0 is cover art, 1 and 4 are audio, 2 and 3 are video, 7 is subtitle
test('isCopyingOnlyAudioStreams, true for audio (with or without cover art)', () => {
  expect(isCopyingOnlyAudioStreams({ allFilesMeta, copyFileStreams: [{ path, streamIds: [1] }] })).toBe(true);
  expect(isCopyingOnlyAudioStreams({ allFilesMeta, copyFileStreams: [{ path, streamIds: [1, 4] }] })).toBe(true);
  expect(isCopyingOnlyAudioStreams({ allFilesMeta, copyFileStreams: [{ path, streamIds: [0, 1] }] })).toBe(true);
  expect(isCopyingOnlyAudioStreams({ allFilesMeta, copyFileStreams: [{ path, streamIds: [0] }] })).toBe(true); // cover art alone is a single keyframe, so harmless
});

test('isCopyingOnlyAudioStreams, false when copying video, subtitles, unknown streams or nothing', () => {
  expect(isCopyingOnlyAudioStreams({ allFilesMeta, copyFileStreams: [{ path, streamIds: [1, 2] }] })).toBe(false);
  expect(isCopyingOnlyAudioStreams({ allFilesMeta, copyFileStreams: [{ path, streamIds: [1, 7] }] })).toBe(false);
  expect(isCopyingOnlyAudioStreams({ allFilesMeta, copyFileStreams: [{ path, streamIds: [1, 99] }] })).toBe(false);
  expect(isCopyingOnlyAudioStreams({ allFilesMeta, copyFileStreams: [{ path, streamIds: [] }] })).toBe(false);
  expect(isCopyingOnlyAudioStreams({ allFilesMeta, copyFileStreams: [] })).toBe(false);
});

test('keyframe cut discards audio before the cut when the video is disabled (#3431)', () => {
  const options = (streamIds: number[]) => getAudioCutOptions({ cuttingStart: true, ssBeforeInput: true, allFilesMeta, copyFileStreams: [{ path, streamIds }] });
  const args = ['-copypriorss:a', '0', '-copyinkf:a', '-abort_on', 'empty_output'];
  expect(options([1])).toStrictEqual({ args, checkForAudio: false });
  expect(options([1, 4])).toStrictEqual({ args, checkForAudio: false });
  const withCover = { args: [...args, '-bsf:v', 'setts=pts=0:dts=0'], checkForAudio: true };
  expect(options([0, 1])).toStrictEqual(withCover);
  expect(options([0, 1, 4])).toStrictEqual(withCover);
  expect(options([1, 2])).toStrictEqual({ args: [] }); // keep audio in sync with the video
  expect(options([1, 7])).toStrictEqual({ args: [] }); // subtitles
  expect(options([1, 6])).toStrictEqual({ args: [] }); // data
  expect(options([0])).toStrictEqual({ args: [] }); // cover art alone
  expect(options([1, 99])).toStrictEqual({ args: [] });
});

test('audio cut flags leave other seek modes and inputs alone', () => {
  const opts = { cuttingStart: true, ssBeforeInput: true, allFilesMeta, copyFileStreams: [{ path, streamIds: [1] }] };
  expect(getAudioCutOptions({ ...opts, cuttingStart: false })).toStrictEqual({ args: [] });
  expect(getAudioCutOptions({ ...opts, ssBeforeInput: false })).toStrictEqual({ args: ['-copyinkf'] });
  expect(getAudioCutOptions({ ...opts, copyFileStreams: [...opts.copyFileStreams, { path: 'other', streamIds: [] }] })).toStrictEqual(getAudioCutOptions(opts));
  expect(getAudioCutOptions({ ...opts, allFilesMeta: { [path]: { streams: streams1.slice(0, 2) } } })).toStrictEqual({ args: [] }); // audio file with cover art
  expect(getAudioCutOptions({
    ...opts,
    allFilesMeta: { ...allFilesMeta, other: { streams: streams1 } },
    copyFileStreams: [...opts.copyFileStreams, { path: 'other', streamIds: [4] }],
  })).toStrictEqual({ args: [] });
});

test('getKeyframeCutSeekCompensation', () => {
  const bFrames = [{ has_b_frames: 2 }, {}];
  const compensation = 3 / 23 + 0.001;

  expect(getKeyframeCutSeekCompensation({ formatName: 'matroska,webm', streams: bFrames, cutFrom: 6 })).toBe(compensation);
  // no B-frames
  expect(getKeyframeCutSeekCompensation({ formatName: 'matroska,webm', streams: [{ has_b_frames: 0 }, {}], cutFrom: 6 })).toBe(0);
  // formats with AVFMT_SEEK_TO_PTS, or not handled
  expect(getKeyframeCutSeekCompensation({ formatName: 'mov,mp4,m4a,3gp,3g2,mj2', streams: bFrames, cutFrom: 6 })).toBe(0);
  expect(getKeyframeCutSeekCompensation({ formatName: undefined, streams: bFrames, cutFrom: 6 })).toBe(0);
  // not cutting start
  expect(getKeyframeCutSeekCompensation({ formatName: 'matroska,webm', streams: bFrames, cutFrom: 0 })).toBe(0);
});

test('hasStreamEdits', () => {
  expect(hasStreamEdits(undefined)).toBe(false);
  // lingering params that don't affect the export
  expect(hasStreamEdits({ metadata: {}, bsfH264Mp4toannexb: false, crop: { left: 0, right: 0, top: 0, bottom: 0 }, aspectRatio: { num: 16, den: 0 } })).toBe(false);
  expect(hasStreamEdits({ metadata: { language: 'eng' } })).toBe(true);
  expect(hasStreamEdits({ metadata: { title: '' } })).toBe(true); // empty means delete
  expect(hasStreamEdits({ metadata: {}, tag: 'hvc1' })).toBe(true);
  expect(hasStreamEdits({ metadata: {}, disposition: 'attached_pic' })).toBe(false);
  expect(hasStreamEdits({ metadata: {}, crop: { left: 2, right: 0, top: 0, bottom: 0 } })).toBe(true);
});

test('hasFileEdits', () => {
  expect(hasFileEdits(undefined)).toBe(false);
  expect(hasFileEdits({ metadata: {}, paramsByStream: new Map([[0, { metadata: { title: 'a' } }]]) })).toBe(false); // track edits don't count
  expect(hasFileEdits({ metadata: {}, paramsByStream: new Map(), offset: 0 })).toBe(false);
  expect(hasFileEdits({ metadata: {}, paramsByStream: new Map(), offset: 1.5 })).toBe(true);
  expect(hasFileEdits({ metadata: { title: 'a' }, paramsByStream: new Map() })).toBe(true);
});

// html5 track ids are 1-indexed (ffmpeg stream index + 1)
const makeVideoElement = () => ({
  videoTracks: [{ id: '1', selected: true }, { id: '2', selected: false }],
  audioTracks: [{ id: '3', enabled: true }, { id: '4', enabled: false }],
}) as unknown as ChromiumHTMLVideoElement & { videoTracks: { id: string, selected: boolean }[], audioTracks: { id: string, enabled: boolean }[] };

test('enableVideoTrack', () => {
  const video = makeVideoElement();
  enableVideoTrack(video, 1);
  expect(video.videoTracks.map((t) => t.selected)).toStrictEqual([false, true]);
  // no native track for this stream (FFmpeg-assisted playback): leave native tracks alone
  enableVideoTrack(video, 5);
  expect(video.videoTracks.map((t) => t.selected)).toStrictEqual([false, true]);
  enableVideoTrack(video, undefined);
  expect(video.videoTracks.map((t) => t.selected)).toStrictEqual([true, false]);
});

test('enableAudioTrack', () => {
  const video = makeVideoElement();
  enableAudioTrack(video, 3);
  expect(video.audioTracks.map((t) => t.enabled)).toStrictEqual([false, true]);
  // no native track for this stream (FFmpeg-assisted playback): leave native tracks alone
  enableAudioTrack(video, 5);
  expect(video.audioTracks.map((t) => t.enabled)).toStrictEqual([false, true]);
  enableAudioTrack(video, undefined);
  expect(video.audioTracks.map((t) => t.enabled)).toStrictEqual([true, false]);
});
