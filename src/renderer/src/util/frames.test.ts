import { expect, test } from 'vitest';

import { getReadIntervalsArgs, parseFfprobePackets } from './frames';


test('getReadIntervalsArgs', () => {
  expect(getReadIntervalsArgs({ from: 3, to: 13 })).toStrictEqual(['-read_intervals', '+3.000000%+10.000000']);
  expect(getReadIntervalsArgs({ from: 0, to: 0.5 })).toStrictEqual(['-read_intervals', '+0.000000%+0.500000']);
  expect(getReadIntervalsArgs({ from: 3, to: undefined })).toStrictEqual([]);
  expect(getReadIntervalsArgs({})).toStrictEqual([]);
});

test('parseFfprobePackets', () => {
  const packets = [
    { pts_time: '6.400000', flags: 'K__' },
    { pts_time: '6.440000', flags: '___' },
    { pts_time: 'N/A', flags: '___' },
    { flags: '___' },
  ];

  // MPEG-TS with non-zero start time: times are relative to the file's start time
  const frames = parseFfprobePackets({ packets, format: { start_time: '6.376778' } });
  expect(frames).toHaveLength(2);
  expect(frames[0]!.keyframe).toBe(true);
  expect(frames[0]!.time).toBeCloseTo(0.023222, 6);
  expect(frames[1]!.keyframe).toBe(false);
  expect(frames[1]!.time).toBeCloseTo(0.063222, 6);

  // start time 0, or missing
  expect(parseFfprobePackets({ packets, format: { start_time: '0.000000' } })[0]!.time).toBe(6.4);
  expect(parseFfprobePackets({ packets, format: { start_time: 'N/A' } })[0]!.time).toBe(6.4);
  expect(parseFfprobePackets({ packets })[0]!.time).toBe(6.4);

  expect(parseFfprobePackets({})).toStrictEqual([]);
});
