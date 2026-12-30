import { expect, test } from 'vitest';

import { findKeyframeSeekTime, getReadIntervalsArgs, mergeTimeIntervals, parseFfprobePackets, parseStartTime } from './frames';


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

test('mergeTimeIntervals', () => {
  expect(mergeTimeIntervals([])).toStrictEqual([]);
  expect(mergeTimeIntervals([{ from: 50, to: 120 }, { from: 0, to: 60 }, { from: 200, to: 260 }]))
    .toStrictEqual([{ from: 0, to: 120 }, { from: 200, to: 260 }]);
  expect(mergeTimeIntervals([{ from: 0, to: 60 }, { from: 60, to: 120 }]))
    .toStrictEqual([{ from: 0, to: 120 }]);
});

test('findKeyframeSeekTime', () => {
  // Keyframes every 2 seconds around the start of the file, plus a window loaded earlier around 30 minutes
  const keyframeTimes = [0, 2, 4, 56, 58, 60, 1800, 1802];
  const loadedIntervals = [{ from: 0, to: 60 }, { from: 1770, to: 1830 }];

  // Normal single steps inside a loaded window are unaffected
  expect(findKeyframeSeekTime({ keyframeTimes, time: 2.1, direction: 1, loadedIntervals })).toBe(4);
  expect(findKeyframeSeekTime({ keyframeTimes, time: 57.9, direction: -1, loadedIntervals })).toBe(56);

  // Repeatedly seeking forwards past the edge of the loaded window must not jump to the
  // previously loaded window 30 minutes away, skipping every keyframe in between (#1311)
  expect(findKeyframeSeekTime({ keyframeTimes, time: 60.1, direction: 1, loadedIntervals })).toBeUndefined();
  // Same when seeking backwards from the start of a loaded window
  expect(findKeyframeSeekTime({ keyframeTimes, time: 1799.9, direction: -1, loadedIntervals })).toBeUndefined();

  // Once the window around the cursor has been loaded, seeking can continue
  expect(findKeyframeSeekTime({
    keyframeTimes: [...keyframeTimes, 62, 64],
    time: 60.1,
    direction: 1,
    loadedIntervals: [...loadedIntervals, { from: 30, to: 90 }],
  })).toBe(62);

  // Genuinely sparse keyframes are fine as long as the region between them has been loaded
  // (e.g. after reading all keyframes)
  expect(findKeyframeSeekTime({
    keyframeTimes: [0, 600, 1200],
    time: 0.1,
    direction: 1,
    loadedIntervals: [{ from: 0, to: 3600 }],
  })).toBe(600);

  // No candidate, or no loaded region covering the way to it
  expect(findKeyframeSeekTime({ keyframeTimes, time: 1802.1, direction: 1, loadedIntervals })).toBeUndefined();
  expect(findKeyframeSeekTime({ keyframeTimes, time: 2.1, direction: 1, loadedIntervals: [] })).toBeUndefined();
});
