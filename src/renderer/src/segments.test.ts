import { test, it, expect, describe } from 'vitest';

import { buildChaptersFromSegmentDurations, convertSegmentsToChaptersWithGaps, getKeyframePreRollOffset, partitionIntoOverlappingRanges, formatSegNum, getExtractedFramesSegPrefix, combineOverlappingSegments, invertSegments } from './segments';

it('converts segments to chapters with gaps', () => {
  expect(convertSegmentsToChaptersWithGaps([
    {
      start: 104.612,
      end: 189.053,
      name: 'label 1',
    },
    {
      start: 300.448,
      end: 476.194,
      name: 'label 2',
    },
    {
      start: 567.075,
      end: 704.264,
      name: 'label 3',
    },
    {
      start: 704.264,
      end: 855.455,
      name: 'label 4',
    },
  ])).toMatchSnapshot();
});

it('converts segments to chapters with no gaps when adjacent', () => {
  expect(convertSegmentsToChaptersWithGaps([
    {
      start: 0,
      end: 2,
      name: 'label 1',
    },
    {
      start: 2,
      end: 3,
      name: 'label 2',
    },
  ])).toMatchSnapshot();
});

it('converts segments to chapters with single long segment', () => {
  expect(convertSegmentsToChaptersWithGaps([
    {
      start: 0,
      end: 1,
      name: 'label 1',
    },
  ])).toMatchSnapshot();
});

it('detects overlapping segments', () => {
  expect(partitionIntoOverlappingRanges([
    { start: 0, end: 1 },
  ])).toStrictEqual([]);

  expect(partitionIntoOverlappingRanges([
    { start: 0, end: 1 },
    { start: 1, end: 2 },
  ])).toStrictEqual([]);

  expect(partitionIntoOverlappingRanges([
    { start: 0, end: 1 },
    { start: 0.5, end: 2 },
    { start: 2, end: 3 },
  ])).toStrictEqual([
    [
      { start: 0, end: 1 },
      { start: 0.5, end: 2 },
    ],
  ]);

  expect(partitionIntoOverlappingRanges([
    { start: 0, end: 2 },
    { start: 0.5, end: 1 },
  ])).toStrictEqual([
    [
      { start: 0, end: 2 },
      { start: 0.5, end: 1 },
    ],
  ]);

  expect(partitionIntoOverlappingRanges([
    { start: 9, end: 10.5 },
    { start: 11, end: 12 },
    { start: 11.5, end: 12.5 },
    { start: 11.5, end: 13 },
    { start: 15, end: 17 },
    { start: 17, end: 20 },
    { start: 17.5, end: 18.5 },
    { start: 18, end: 19.5 },
    { start: 19, end: 19.5 },
    { start: 19.5, end: 22 },
    { start: 22, end: 25 },
  ])).toStrictEqual([
    [{ start: 11, end: 12 }, { start: 11.5, end: 13 }, { start: 11.5, end: 12.5 }],
    [{ start: 17, end: 20 }, { start: 17.5, end: 18.5 }, { start: 18, end: 19.5 }, { start: 19, end: 19.5 }, { start: 19.5, end: 22 }],
  ]);
});

it('detects overlapping segments, undefined end', () => {
  expect(partitionIntoOverlappingRanges([
    { start: 1, end: undefined },
    { start: 1.5, end: undefined },
  ])).toStrictEqual([]);
});

test('formatSegNum', () => {
  expect(formatSegNum(0, 9)).toBe('1');
  expect(formatSegNum(0, 10)).toBe('01');

  expect(formatSegNum(0, 10, 2)).toBe('01');
  expect(formatSegNum(0, 10, 3)).toBe('001');
});

test('getExtractedFramesSegPrefix', () => {
  // only one segment in the file: keep the old file names
  expect(getExtractedFramesSegPrefix({ originalIndex: 0, numSegments: 1 })).toBe('');
  // https://github.com/mifi/lossless-cut/issues/3216
  expect(getExtractedFramesSegPrefix({ originalIndex: 0, numSegments: 2 })).toBe('seg1-');
  expect(getExtractedFramesSegPrefix({ originalIndex: 1, numSegments: 12 })).toBe('seg02-');
  expect(getExtractedFramesSegPrefix({ originalIndex: 1, numSegments: 2, minLength: 3 })).toBe('seg002-');
});

describe('invertSegments', () => {
  test('normal', () => {
    expect(invertSegments([
      { start: 1, name: 'Marker 1' },
      { start: 2, end: 3, name: 'Segment 2' },
      { start: 5, name: 'Segment 3' },
    ], true, true, 100)).toMatchSnapshot();
  });

  test('none', () => {
    expect(invertSegments([], true, true, 100)).toMatchSnapshot();
  });

  test('adjacent', () => {
    expect(invertSegments([
      { start: 2, end: 3, name: 'Segment 1' },
      { start: 3, end: 4, name: 'Segment 2' },
    ], true, true, 100)).toMatchSnapshot();
  });

  test('overlap 1', () => {
    expect(invertSegments([
      { start: 2, end: 3.5 },
      { start: 3, end: 4 },
    ], true, true, 100)).toMatchSnapshot();
  });

  test('overlap 2', () => {
    expect(invertSegments([
      { start: 2, end: 5 },
      { start: 3, end: 4 },
    ], true, true, 100)).toMatchSnapshot();
  });

  test('undefined duration', () => {
    expect(invertSegments([
      { start: 3, name: 'Marker 1' },
    ], true, true)).toMatchSnapshot();
  });

  test('undefined duration 2', () => {
    expect(invertSegments([
      { start: 3 },
    ], false, false)).toMatchSnapshot();
  });
});

describe('combineOverlappingSegments', () => {
  test('non touching', () => {
    expect(combineOverlappingSegments([
      { start: 1, end: 2 },
      { start: 3, end: 4 },
    ])).toMatchSnapshot();
  });
  test('overlapping and non overlapping', () => {
    expect(combineOverlappingSegments([
      { start: 1, end: 2 },
      { start: 1.5, end: 3 },
      { start: 4, end: 5 },
    ])).toMatchSnapshot();
  });
  test('adjacent', () => {
    expect(combineOverlappingSegments([
      { start: 1, end: 2 },
      { start: 2, end: 3 },
      { start: 3, end: 4 },
    ])).toMatchSnapshot();
  });

  test('various', () => {
    const segments = [
      {
        start: 0,
      },
      {
        start: 838,
        end: 1101,
      },
      {
        start: 1101,
        end: 1244,
      },
      {
        start: 1216,
        end: 1487,
      },
      {
        start: 1487,
      },
      {
        start: 1625,
      },
      {
        start: 503,
        end: 669,
      },
      {
        start: 392,
        end: 716,
      },
      {
        start: 229,
        end: 784,
      },
      {
        start: 0,
        end: 87,
      },
      {
        start: 1561,
        end: 1831,
      },
      {
        start: 2027,
      },
    ];

    expect(combineOverlappingSegments(segments)).toMatchSnapshot();
  });
});

describe('getKeyframePreRollOffset', () => {
  it('returns the leading pre-roll when the keyframe precedes the cut point', () => {
    expect(getKeyframePreRollOffset({ desiredCutFrom: 12, keyframeTime: 10 })).toBe(2);
    expect(getKeyframePreRollOffset({ desiredCutFrom: 10, keyframeTime: 10 })).toBe(0);
  });

  it('clamps to zero when the keyframe is missing, non-finite, or after the cut point', () => {
    expect(getKeyframePreRollOffset({ desiredCutFrom: 14.95, keyframeTime: 15 })).toBe(0);
    expect(getKeyframePreRollOffset({ desiredCutFrom: 12, keyframeTime: undefined })).toBe(0);
    expect(getKeyframePreRollOffset({ desiredCutFrom: 12, keyframeTime: NaN })).toBe(0);
  });
});

describe('buildChaptersFromSegmentDurations', () => {
  it('builds contiguous chapters from durations when no offsets are provided', () => {
    expect(buildChaptersFromSegmentDurations({
      durations: [10, 15, 20],
      defaultChapterNames: ['Ch 1', 'Ch 2', 'Ch 3'],
    })).toStrictEqual([
      { start: 0, end: 10, name: 'Ch 1' },
      { start: 10, end: 25, name: 'Ch 2' },
      { start: 25, end: 45, name: 'Ch 3' },
    ]);
  });

  it('shifts subsequent chapters past leading keyframe pre-roll without gaps (#2646)', () => {
    expect(buildChaptersFromSegmentDurations({
      durations: [12.08, 14.2],
      defaultChapterNames: ['Ch 1-2', 'Ch 3-4'],
      segmentStartOffsets: [0, 2],
    })).toStrictEqual([
      { start: 0, end: 14.08, name: 'Ch 1-2' },
      { start: 14.08, end: 26.28, name: 'Ch 3-4' },
    ]);
  });

  it('handles multiple segments with different pre-roll offsets', () => {
    const chapters = buildChaptersFromSegmentDurations({
      durations: [6.12, 7.16, 8.24],
      defaultChapterNames: ['Seg 1', 'Seg 2', 'Seg 3'],
      segmentStartOffsets: [0, 1, 2],
    });
    expect(chapters).toHaveLength(3);
    expect(chapters[0]?.name).toBe('Seg 1');
    expect(chapters[0]?.start).toBeCloseTo(0, 6);
    expect(chapters[0]?.end).toBeCloseTo(7.12, 6);
    expect(chapters[1]?.name).toBe('Seg 2');
    expect(chapters[1]?.start).toBeCloseTo(7.12, 6);
    expect(chapters[1]?.end).toBeCloseTo(15.28, 6);
    expect(chapters[2]?.name).toBe('Seg 3');
    expect(chapters[2]?.start).toBeCloseTo(15.28, 6);
    expect(chapters[2]?.end).toBeCloseTo(21.52, 6);
    expect(chapters[0]?.end).toBe(chapters[1]?.start);
    expect(chapters[1]?.end).toBe(chapters[2]?.start);
  });

  it('keeps the first chapter anchored at zero and ignores invalid or overflowing offsets', () => {
    expect(buildChaptersFromSegmentDurations({
      durations: [10, 12, 5, 8],
      defaultChapterNames: ['A', 'B', 'C', 'D'],
      segmentStartOffsets: [3, -1, 5, Infinity],
    })).toStrictEqual([
      { start: 0, end: 10, name: 'A' },
      { start: 10, end: 22, name: 'B' },
      { start: 22, end: 27, name: 'C' },
      { start: 27, end: 35, name: 'D' },
    ]);
  });
});
