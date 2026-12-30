import { expect, test } from 'vitest';

import { getReadIntervalsArgs, parseFfprobePackets, parseLeadingVideoOffset, parseStartTime } from './frames';


test('parseStartTime', () => {
  expect(parseStartTime('6.376778')).toBe(6.376778);
  expect(parseStartTime('-0.021333')).toBe(-0.021333);
  expect(parseStartTime('N/A')).toBe(0);
  expect(parseStartTime(undefined)).toBe(0);
});

test('getReadIntervalsArgs', () => {
  // both start and end are absolute (end is not a duration, and not relative to the first packet read)
  expect(getReadIntervalsArgs({ from: 5.9, to: 15.5, startTime: 0 })).toStrictEqual(['-read_intervals', '5.900000%15.500000']);
  expect(getReadIntervalsArgs({ from: 3, to: 13, startTime: 6.376778 })).toStrictEqual(['-read_intervals', '9.376778%19.376778']);
  expect(getReadIntervalsArgs({ from: 3, to: undefined, startTime: 0 })).toStrictEqual([]);
  expect(getReadIntervalsArgs({ startTime: 1 })).toStrictEqual([]);
});

test('parseFfprobePackets', () => {
  const packets = [
    { pts_time: '6.400000', flags: 'K__' },
    { pts_time: '6.440000', flags: '___' },
    { pts_time: 'N/A', flags: '___' },
    { flags: '___' },
  ];

  // MPEG-TS with non-zero start time: times are relative to the file's start time
  const frames = parseFfprobePackets({ packets, startTime: 6.376778 });
  expect(frames).toHaveLength(2);
  expect(frames[0]!.keyframe).toBe(true);
  expect(frames[0]!.time).toBeCloseTo(0.023222, 6);
  expect(frames[1]!.keyframe).toBe(false);
  expect(frames[1]!.time).toBeCloseTo(0.063222, 6);

  expect(parseFfprobePackets({ packets, startTime: 0 })[0]!.time).toBe(6.4);
  expect(parseFfprobePackets({ startTime: 0 })).toStrictEqual([]);
});

test('parseLeadingVideoOffset', () => {
  // B-frame H.264 + AAC segment: opening video packet starts after earliest audio packet
  expect(parseLeadingVideoOffset({
    packets: [
      { stream_index: 0, codec_type: 'video', pts_time: '0.080000' },
      { stream_index: 1, codec_type: 'audio', pts_time: '0.008000' },
      { stream_index: 1, codec_type: 'audio', pts_time: '0.029000' },
      { stream_index: 0, codec_type: 'video', pts_time: '0.200000' },
    ],
    videoStreamIndex: 0,
    videoStartTime: '0.080000',
  })).toBeCloseTo(0.072, 6);

  // Open-GOP / out-of-order B-frame: uses earliest video packet PTS
  expect(parseLeadingVideoOffset({
    packets: [
      { stream_index: 0, codec_type: 'video', pts_time: '0.120000' },
      { stream_index: 1, codec_type: 'audio', pts_time: '0.000000' },
      { stream_index: 0, codec_type: 'video', pts_time: '0.080000' },
    ],
    videoStreamIndex: 0,
  })).toBeCloseTo(0.08, 6);

  // Ignores unrelated subtitle / attached_pic packets at t=0
  expect(parseLeadingVideoOffset({
    packets: [
      { stream_index: 2, codec_type: 'subtitle', pts_time: '0.000000' },
      { stream_index: 3, codec_type: 'video', pts_time: '0.000000' },
      { stream_index: 0, codec_type: 'video', pts_time: '0.080000' },
    ],
    videoStreamIndex: 0,
  })).toBe(0);

  // No-B-frame / video-ahead-of-audio / empty / invalid inputs clamp to 0
  expect(parseLeadingVideoOffset({
    packets: [
      { stream_index: 0, codec_type: 'video', pts_time: '0.000000' },
      { stream_index: 1, codec_type: 'audio', pts_time: '0.013000' },
    ],
    videoStreamIndex: 0,
  })).toBe(0);
  expect(parseLeadingVideoOffset({ packets: [], videoStreamIndex: 0 })).toBe(0);
  expect(parseLeadingVideoOffset({ packets: [{ stream_index: 0, codec_type: 'video', pts_time: 'N/A' }], videoStreamIndex: 0 })).toBe(0);

  // Falls back to stream start_time if no video packets appear in the probe window
  expect(parseLeadingVideoOffset({
    packets: [{ stream_index: 1, codec_type: 'audio', pts_time: '0.000000' }],
    videoStreamIndex: 0,
    videoStartTime: '0.080000',
  })).toBeCloseTo(0.08, 6);
});
