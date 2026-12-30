import { nanoid } from 'nanoid';
import sortBy from 'lodash/sortBy';
import minBy from 'lodash/minBy';
import maxBy from 'lodash/maxBy';
import invariant from 'tiny-invariant';

import type { DefiniteSegmentBase, PlaybackMode, SegmentBase, SegmentTags, SegmentToExport, StateSegment } from './types';


export const isDurationValid = (duration?: number): duration is number => duration != null && Number.isFinite(duration) && duration > 0;

export const createSegment = (props?: {
  start?: number | undefined,
  end?: number | undefined,
  name?: string | undefined,
  tags?: unknown | undefined,
  initial?: true,
  selected?: boolean,
}): Omit<StateSegment, 'segColorIndex'> => ({
  start: props?.start ?? 0,
  end: props?.end,
  name: props?.name || '',
  segId: nanoid(),
  selected: props?.selected ?? true,

  // `tags` is an optional object (key-value). Values must always be string
  // See https://github.com/mifi/lossless-cut/issues/879
  tags: props?.tags != null && typeof props.tags === 'object'
    ? Object.fromEntries(Object.entries(props.tags).map(([key, value]) => [key, String(value)]))
    : undefined,

  ...(props?.initial && { initial: true }),
});

export const addSegmentColorIndex = (segment: Omit<StateSegment, 'segColorIndex'>, segColorIndex: number): StateSegment => ({
  ...segment,
  segColorIndex,
});

export const mapSaveableSegments = (segments: StateSegment[]) => segments.map(({
  start, end, name, tags, selected,
}) => ({
  start, end, name, tags, selected,
}));

// in the past we had non-string tags
export const getSegmentTags = (segment: { tags?: SegmentTags | undefined }) => (
  Object.fromEntries(Object.entries(segment.tags || {}).flatMap(([tag, value]) => (value != null ? [[tag, String(value)]] : [])))
);

export const sortSegments = <T extends { start: number }>(segments: T[]) => sortBy(segments, 'start');

// https://stackoverflow.com/a/30472982/6519037
export function partitionIntoOverlappingRanges<T extends SegmentBase>(array: T[]) {
  const [firstItem] = array;
  invariant(firstItem != null);

  const ret: T[][] = [
    [firstItem],
  ];

  const getSegmentEnd = (s: T) => s.end ?? s.start; // assume markers have a length of 0;

  const getMaxEnd = (array2: T[]) => {
    // note: this also mutates array2
    array2.sort((a, b) => {
      if (getSegmentEnd(a) < getSegmentEnd(b)) return 1;
      if (getSegmentEnd(a) > getSegmentEnd(b)) return -1;
      return 0;
    });
    invariant(array2[0] != null);
    return getSegmentEnd(array2[0]);
  };

  for (let i = 1, g = 0; i < array.length; i += 1) {
    const item = array[i]!;
    const { start } = item;
    const prevStart = array[i - 1]!.start;
    if (start >= prevStart && start < getMaxEnd(ret[g]!)) {
      ret[g]!.push(item);
    } else {
      g += 1;
      ret[g] = [item];
    }
  }

  return ret.filter((group) => group.length > 1).map((group) => sortBy(group, (seg) => seg.start));
}

export function combineSelectedSegments(existingSegments: StateSegment[]) {
  const selectedSegments = existingSegments.filter((segment) => segment.selected);
  const firstSegment = minBy(selectedSegments, (seg) => seg.start);
  const lastSegment = maxBy(selectedSegments, (seg) => seg.end ?? seg.start);

  return existingSegments.flatMap((existingSegment) => {
    if (lastSegment != null) {
      if (existingSegment === firstSegment) {
        return [{
          ...firstSegment,
          start: firstSegment.start,
          end: lastSegment.end ?? lastSegment.start, // for markers use their start
        }];
      }

      if (existingSegment.selected) {
        return []; // remove other selected segments
      }
    }

    // pass through non selected segments
    return [existingSegment];
  });
}

// Made by ChatGPT
export function combineOverlappingSegments<T extends SegmentBase>(existingSegments: T[]): T[] {
  if (existingSegments.length === 0) return [];

  // Sort segments by start time
  const sortedSegments = [...existingSegments];
  sortedSegments.sort((a, b) => a.start - b.start);

  let currentSegment = sortedSegments[0]!;

  const combinedSegments: T[] = [];

  // eslint-disable-next-line oxc/no-accumulating-spread -- TODO fix (new rule in @mifi/lint-config)
  for (let i = 1; i < sortedSegments.length; i += 1) {
    const nextSegment = sortedSegments[i]!;

    const currentSegmentEndOrStart = currentSegment.end ?? currentSegment.start;

    // Check if the current segment overlaps with the next segment
    if (currentSegmentEndOrStart > nextSegment.start) {
      currentSegment = {
        ...currentSegment,
        end: Math.max(currentSegmentEndOrStart, nextSegment.end ?? nextSegment.start),
      };
    } else {
      // Push the current segment to the combined list and move to the next segment
      combinedSegments.push(currentSegment);
      currentSegment = nextSegment;
    }
  }

  // Push the last segment
  combinedSegments.push(currentSegment);

  return combinedSegments;
}

export function hasAnySegmentOverlap(sortedSegments: { start: number, end: number }[]) {
  if (sortedSegments.length === 0) return false;

  const overlappingGroups = partitionIntoOverlappingRanges(sortedSegments);
  return overlappingGroups.length > 0;
}

export function invertSegments(
  sortedSegmentsIn: ({ start: number, end?: number | undefined, segId?: string | undefined, name?: string | undefined })[],
  includeFirstSegment: boolean,
  includeLastSegment: boolean,
  duration?: number,
) {
  const sortedSegments = sortedSegmentsIn.map((seg) => ({ ...seg, end: seg.end ?? seg.start }));

  if ((sortedSegments.length === 0) || hasAnySegmentOverlap(sortedSegments)) return [];

  const ret: { start: number, end?: number | undefined, segId?: string | undefined, name?: string | undefined }[] = [];

  if (includeFirstSegment) {
    const firstSeg = sortedSegments[0]!;
    if (firstSeg.start > 0) {
      ret.push({
        start: 0,
        end: firstSeg.start,
        ...(firstSeg.segId != null && { segId: `start-${firstSeg.segId}` }),
      });
    }
  }

  sortedSegments.forEach((segment, i) => {
    if (i === 0) return;
    const previousSeg = sortedSegments[i - 1]!;
    ret.push({
      start: previousSeg.end,
      end: segment.start,
      ...(previousSeg.segId != null && segment.segId != null && { segId: `${previousSeg.segId}-${segment.segId}` }),
      ...(previousSeg.name != null && { name: previousSeg.name }),
    });
  });

  if (includeLastSegment) {
    const lastSeg = sortedSegments.at(-1)!;
    if (duration == null || (lastSeg.end != null && lastSeg.end < duration)) {
      ret.push({
        start: lastSeg.end,
        end: duration,
        ...(lastSeg.segId != null && { segId: `${lastSeg.segId}-end` }),
        ...(lastSeg.name != null && { name: lastSeg.name }),
      });
    }
  }

  // Filter out zero length resulting segments
  // https://github.com/mifi/lossless-cut/issues/909
  return ret.filter(({ start, end }) => end == null || end > start);
}

// because chapters need to be contiguous in formats like MP4, we insert "gap" segments in-between, so that end times will be correct
export function convertSegmentsToChaptersWithGaps(sortedSegments: (DefiniteSegmentBase & { name?: string | undefined })[]) {
  const invertedSegmentsWithoutName = invertSegments(sortedSegments, true, false).map(({ end, name: _ignored, ...seg }) => {
    invariant(end != null); // to please typescript
    return { ...seg, end };
  });

  // inverted segments will be "gap" segments. Merge together with normal segments
  return sortSegments([...sortedSegments, ...invertedSegmentsWithoutName]);
}

export function getKeyframePreRollOffset({ desiredCutFrom, keyframeTime }: {
  desiredCutFrom: number,
  keyframeTime: number | undefined,
}) {
  if (keyframeTime == null || !Number.isFinite(desiredCutFrom) || !Number.isFinite(keyframeTime)) return 0;
  return Math.max(0, desiredCutFrom - keyframeTime);
}

// When lossless keyframe cuts start before the requested cut point, each segment file
// carries leading pre-roll footage before its intended start (#2646). Shifting subsequent
// chapter boundaries forward by that pre-roll (and extending the preceding chapter) keeps
// chapters contiguous and aligned with the requested cut points.
export function buildChaptersFromSegmentDurations({ durations, defaultChapterNames, segmentStartOffsets }: {
  durations: number[],
  defaultChapterNames: (string | undefined)[],
  segmentStartOffsets?: (number | undefined)[] | undefined,
}) {
  const chapters: { start: number, end: number, name: string | undefined }[] = [];
  let timeAt = 0;

  for (const [i, duration] of durations.entries()) {
    const rawOffset = i > 0 ? segmentStartOffsets?.[i] : undefined;
    const offset = rawOffset != null && Number.isFinite(rawOffset) && rawOffset > 0 && rawOffset < duration
      ? rawOffset
      : 0;
    const start = timeAt + offset;
    const end = timeAt + duration;

    const prevChapter = chapters.at(-1);
    if (offset > 0 && prevChapter != null) {
      prevChapter.end = start;
    }

    chapters.push({
      start,
      end,
      name: defaultChapterNames[i],
    });

    timeAt += duration;
  }

  return chapters;
}

export function getPlaybackAction({ playbackMode, currentTime, playingSegment }: {
  playbackMode: PlaybackMode,
  currentTime: number,
  playingSegment: { start: number, end: number },
}) {
  switch (playbackMode) {
    case 'loop-segment-start-end': {
      const maxSec = 3; // max time each side (start/end)
      const sec = Math.min(maxSec, (playingSegment.end - playingSegment.start) / 3) * 2;

      const startWindowEnd = playingSegment.start + sec / 2;
      const endWindowStart = playingSegment.end - sec / 2;

      if (currentTime >= playingSegment.end) {
        return { seekTo: playingSegment.start };
      }
      if (currentTime < endWindowStart && currentTime >= startWindowEnd) {
        return { seekTo: endWindowStart };
      }
      break;
    }

    case 'loop-segment': {
      if (currentTime >= playingSegment.end) {
        return { seekTo: playingSegment.start };
      }
      break;
    }

    case 'play-segment-once': {
      if (currentTime >= playingSegment.end) {
        return { seekTo: playingSegment.end, exit: true };
      }
      break;
    }

    case 'play-selected-segments':
    case 'loop-selected-segments': {
      if (currentTime >= playingSegment.end) {
        return { nextSegment: true };
      }
      break;
    }

    default:
  }

  return undefined; // no action
}

export const getNumDigits = (value: number) => Math.floor(value > 0 ? Math.log10(value) : 0) + 1;

export function formatSegNum(segIndex: number, numSegments: number, minLength = 0) {
  const numDigits = getNumDigits(numSegments);
  return `${segIndex + 1}`.padStart(Math.max(numDigits, minLength), '0');
}

// Frame numbers start from 1 for every segment, so if the file has more than one segment, we put the segment number before
// the frame number (like `SEG_SUFFIX` when exporting), or frames extracted from different segments overwrite each other.
// https://github.com/mifi/lossless-cut/issues/3216
export const getExtractedFramesSegPrefix = ({ originalIndex, numSegments, minLength }: { originalIndex: number, numSegments: number, minLength?: number }) => (
  numSegments > 1 ? `seg${formatSegNum(originalIndex, numSegments, minLength)}-` : ''
);

export const filterNonMarkers = <T extends { end?: number | undefined }>(segments: T[]) => segments.flatMap(({ end, ...rest }) => (end != null ? [{
  ...rest,
  end,
}] : []));

export function makeDurationSegments(segmentDuration: number, totalDuration: number) {
  const edl: { start: number, end: number }[] = [];
  for (let start = 0; start < totalDuration; start += segmentDuration) {
    const end = start + segmentDuration;
    edl.push({ start, end: Math.min(end, totalDuration) });
  }
  return edl;
}

export const isInitialSegment = (segments: StateSegment[]) => segments.length === 0 || (segments.length === 1 && segments[0]!.initial);

export const getGuaranteedSegments = <T extends SegmentToExport>(segments: T[], fileDuration: number | undefined) => (segments.length > 0 ? segments : [{ start: 0, end: fileDuration ?? 0, name: '', originalIndex: 0 }]);
