import { expect, test } from 'vitest';

import { adjustCutTimes, getReadIntervalsArgs, parseFfprobePackets, parseStartTime } from './frames';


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

test('adjustCutTimes', () => {
  const adjust = (fps: number, cutFromAdjustmentFrames: number, cutToAdjustmentFrames: number) => {
    const { cutFromWithAdjustment, cutDuration } = adjustCutTimes({ cutFrom: 2, cutTo: 4, cutFromAdjustmentFrames, cutToAdjustmentFrames, frameDuration: 1 / fps });
    return [cutFromWithAdjustment.toFixed(6), cutDuration.toFixed(6)];
  };

  expect(adjust(30, 0, 0)).toStrictEqual(['2.000000', '2.000000']);
  // the length of the shift depends on the frame rate
  expect(adjust(24, 3, 0)).toStrictEqual(['2.125000', '1.875000']);
  expect(adjust(60, 3, 0)).toStrictEqual(['2.050000', '1.950000']);
  expect(adjust(60, 0, -3)).toStrictEqual(['2.000000', '1.950000']);

  // never negative or 0
  expect(adjust(4, 5, -5)).toStrictEqual(['3.250000', '0.033333']);
  expect(adjust(60, 10, -120)).toStrictEqual(['2.166667', '0.016667']);

  // a frame that is longer than the segment must not make the segment longer
  expect(adjust(0.1, 0, 0)).toStrictEqual(['2.000000', '2.000000']);
});
