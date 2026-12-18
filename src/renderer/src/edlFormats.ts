import { XMLParser } from 'fast-xml-parser';
import i18n from 'i18next';
import invariant from 'tiny-invariant';
import { Duration } from 'luxon';

import { parse as csvParse } from 'csv-parse/browser/esm/sync';
import { stringify as csvStringify } from 'csv-stringify/browser/esm/sync';
import sortBy from 'lodash/sortBy';
import type { ICueSheet, ITrack } from 'cue-parser/lib/types';
import { z } from 'zod';

import { formatDuration } from './util/duration';
import { filterNonMarkers, invertSegments, isDurationValid, sortSegments } from './segments';
import type { GetFrameCount, SegmentBase, SegmentTags } from './types';
import parseCmx3600 from './cmx3600';
import { UserFacingError } from '../errors';


export const getTimeFromFrameNum = (detectedFps: number, frameNum: number) => frameNum / detectedFps;

export function getFrameCountRaw(detectedFps: number | undefined, sec: number) {
  if (detectedFps == null) return undefined;
  return Math.round(sec * detectedFps);
}

function parseTime(str: string) {
  const timeMatch = /^\D*(?:(?:(\d+):)?(\d{1,2}):)?(\d+)(?:\.(\d{1,3}))?:?/.exec(str);
  if (!timeMatch) return undefined;

  const rest = str.slice(timeMatch[0].length);

  const [, hourStr, minStr, secStr, msStr] = timeMatch;
  const hour = hourStr != null ? parseInt(hourStr, 10) : 0;
  const min = minStr != null ? parseInt(minStr, 10) : 0;
  const sec = parseFloat(msStr != null ? `${secStr}.${msStr}` : secStr!);

  const time = (((hour * 60) + min) * 60 + sec);
  return { time, rest };
}

export function parseCsvTime(str: string) {
  const parsed = parseTime(str.trim());
  return parsed?.time;
}

export const getFrameValParser = (fps: number) => (str: string) => {
  if (str === '') return undefined;
  const frameCount = parseFloat(str);
  return getTimeFromFrameNum(fps, frameCount);
};

const csvHeader = [
  'Start',
  'End',
  'Name',
] as const;

export function parseCsv(csvStr: string, parseTimeFn: (a: string) => number | undefined) {
  const rows: string[][] = csvParse(csvStr, {});

  if (rows.length === 0) throw new UserFacingError(i18n.t('No rows found'));
  invariant(rows.every((row) => row.length > 0), 'One row had no columns.');

  // from header
  let tagsKeys: string[] | undefined;

  const mapped = rows.flatMap(([start, end, name, ...tagsColumns], rowIndex) => {
    invariant(start != null, `Row ${rowIndex + 1} has no start time`);

    if (rowIndex === 0
      && start === csvHeader[0]
      && (end == null || end === csvHeader[1])
      && (name == null || name === csvHeader[2])
    ) {
      if (end === csvHeader[1] && name === csvHeader[2]) {
        tagsKeys = tagsColumns.map((tag) => tag.trim());
      }
      // skip header row
      return [];
    }

    return [{
      start: parseTimeFn(start) ?? 0,
      ...(end != null && { end: parseTimeFn(end) }),
      ...(name != null && { name: name?.trim() }),
      ...(tagsColumns.length > 0 && {
        tags: Object.fromEntries(tagsColumns.flatMap((tagValue, tagIndex) => {
          if (tagValue.trim() === '') return [];
          return [[
            tagsKeys?.[tagIndex] ?? `tag${tagIndex + 1}`,
            tagValue.trim(),
          ]];
        })),
      }),
    }];
  });

  if (mapped.some(({ start, end }) => Number.isNaN(start) || (end !== undefined && Number.isNaN(end)))) {
    console.log(mapped);
    throw new UserFacingError(i18n.t('Invalid start or end value. Must contain a number of seconds'));
  }

  return mapped;
}

export async function parseCutlist(clStr: string) {
  // first parse INI-File into "iniValue" object
  const regex = {
    section: /^\s*\[\s*([^\]]*)\s*]\s*$/,
    param: /^\s*([^=]+?)\s*=\s*(.*?)\s*$/,
    comment: /^\s*;.*$/,
  };
  const iniValue: Record<string, string | undefined | Record<string, string | undefined>> = {};

  const lines = clStr.split(/[\n\r]+/);
  let section: string | undefined;
  lines.forEach((line) => {
    if (regex.comment.test(line)) {
      return;
    }
    if (regex.param.test(line)) {
      const match = line.match(regex.param) || [];
      const [, key, value] = match;
      if (key) {
        if (section) {
          const sectionObj = iniValue[section];
          invariant(sectionObj != null && typeof sectionObj !== 'string');
          sectionObj[key] = value;
        } else {
          iniValue[key] = value;
        }
      }
    } else if (regex.section.test(line)) {
      const match = line.match(regex.section) || [];
      const [, sectionMatch] = match;
      if (sectionMatch) {
        iniValue[sectionMatch] = {};
        section = sectionMatch;
      }
    } else if (line.length === 0 && section) {
      section = undefined;
    }
  });

  // end INI-File parse

  const cutArr: { start: number, end: number, name: string }[] = [];
  for (let i = 0; ; i += 1) {
    const cutEntry = iniValue[`Cut${i}`];
    if (cutEntry && typeof cutEntry !== 'string') {
      const start = parseFloat(cutEntry['Start']!);
      const end = Math.round((start + parseFloat(cutEntry['Duration']!) + Number.EPSILON) * 100) / 100;
      invariant(!Number.isNaN(start), 'Invalid Start');
      invariant(!Number.isNaN(end), 'Invalid End');
      cutArr.push({
        start,
        end,
        name: `Cut ${i}`,
      });
    } else {
      break;
    }
  }

  return cutArr;
}

export async function parseMplayerEdl(text: string) {
  const allRows = text.split('\n').flatMap((line) => {
    const match = /^\s*(\S+)\s+(\S+)\s+([0-3])\s*$/.exec(line);
    if (!match) return [];
    const start = parseFloat(match[1]!);
    const end = parseFloat(match[2]!);
    const type = parseInt(match[3]!, 10);
    if (Number.isNaN(start) || Number.isNaN(end) || start < 0 || end < 0 || start >= end) return [];
    return [{ start, end, type }];
  });

  const cutAwaySegments = allRows.filter((row) => row.type === 0);
  const muteSegments = allRows.filter((row) => row.type === 1);
  const sceneMarkers = allRows.filter((row) => row.type === 2);
  const commercialBreaks = allRows.filter((row) => row.type === 3);

  const inverted = invertSegments(sortSegments(cutAwaySegments), true, true);

  const map = (segments: SegmentBase[], name: string, type: 0 | 1 | 2 | 3) => segments.map(({ start, end }) => ({ start, end, name, tags: { mplayerEdlType: String(type) } }));

  const out = [
    ...map(inverted, 'Cut', 0),
    ...map(muteSegments, 'Mute', 1),
    ...map(sceneMarkers, 'Scene Marker', 2),
    ...map(commercialBreaks, 'Commercial Break', 3),
  ];
  if (out.length === 0) throw new UserFacingError(i18n.t('Invalid EDL data found'));
  return out;
}

const cmxFrameRates = [24000 / 1001, 24, 25, 30000 / 1001, 30, 48, 50, 60000 / 1001, 60];

function getCmxFrameRate(fps: number | undefined) {
  if (fps == null) return undefined;
  // Also accept rates rounded to three decimal places (e.g. 23.976 or 29.97).
  return cmxFrameRates.find((rate) => Math.abs(rate - fps) < 0.0005);
}

export function formatEdlCmx3600({ segments, fps, fileDuration, sourceFileName }: {
  segments: SegmentBase[],
  fps: number | undefined,
  fileDuration?: number | undefined,
  sourceFileName: string,
}) {
  const frameRate = getCmxFrameRate(fps);
  if (frameRate == null) throw new UserFacingError(i18n.t('CMX 3600 export requires a supported video frame rate.'));

  const keepSegments = filterNonMarkers(segments);
  if (keepSegments.length === 0) throw new UserFacingError(i18n.t('No segments to export.'));
  if (keepSegments.length > 999) throw new UserFacingError(i18n.t('CMX 3600 export supports up to 999 events.'));

  const nominalFps = Math.round(frameRate);
  const framesPerDay = 24 * 60 * 60 * nominalFps;
  const sourceName = sourceFileName.replaceAll(/[\r\n\u{2028}\u{2029}]+/gu, ' ').trim();

  function timecode(frame: number) {
    const seconds = Math.floor(frame / nominalFps);
    return [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60, frame % nominalFps]
      .map((part) => String(part).padStart(2, '0')).join(':');
  }

  let recordIn = 0;
  const events = keepSegments.map(({ start, end }, index) => {
    if (!Number.isFinite(start) || !Number.isFinite(end) || start < 0 || end <= start) {
      throw new UserFacingError(i18n.t('CMX 3600 EDL segments must have a valid start and end.'));
    }
    if (isDurationValid(fileDuration) && end > fileDuration) {
      throw new UserFacingError(i18n.t('CMX 3600 EDL segments must be within the media duration.'));
    }
    const sourceIn = getFrameCountRaw(frameRate, start)!;
    const sourceOut = getFrameCountRaw(frameRate, end)!;
    if (sourceOut === sourceIn) throw new UserFacingError(i18n.t('A CMX 3600 EDL segment is shorter than one frame after rounding.'));

    // Use the snapped source duration so source and record frame counts always agree.
    const recordOut = recordIn + (sourceOut - sourceIn);
    if (sourceOut >= framesPerDay || recordOut >= framesPerDay) {
      throw new UserFacingError(i18n.t('CMX 3600 export requires all timecodes to be below 24 hours.'));
    }

    const eventNumber = String(index + 1).padStart(3, '0');
    const times = [sourceIn, sourceOut, recordIn, recordOut].map((frame) => timecode(frame)).join(' ');
    recordIn = recordOut;
    const row = `${eventNumber}  AX       V     C        ${times}`;
    return sourceName === '' ? row : `${row}\n* FROM CLIP NAME: ${sourceName}\n* FROM FILE: ${sourceName}`;
  });

  return `TITLE: ${sourceName || 'LosslessCut'}\nFCM: NON-DROP FRAME\n\n${events.join('\n\n')}\n`;
}

export async function parseEdlCmx3600(text: string, fps: number) {
  const cmx = parseCmx3600(text);
  const frameRate = getCmxFrameRate(fps);

  const parseTimecode = (t: string, nonDropFrame: boolean) => {
    const match = /^(\d+)[:;](\d+)[:;](\d+)[:;](\d+)$/.exec(t);
    invariant(match, `Invalid EDL line: ${t}`);
    const hours = parseInt(match[1]!, 10);
    const minutes = parseInt(match[2]!, 10);
    const seconds = parseInt(match[3]!, 10);
    const frames = parseInt(match[4]!, 10);
    if (nonDropFrame && frameRate != null && !Number.isSafeInteger(frameRate) && !t.includes(';')) {
      // Non-drop labels group frames at the nominal rate, even when playback is slower.
      const wholeSeconds = hours * 3600 + minutes * 60 + seconds;
      return getTimeFromFrameNum(frameRate, wholeSeconds * Math.round(frameRate) + frames);
    }
    return Duration.fromObject({ hours, minutes, seconds: seconds + (frames / fps) }).as('seconds');
  };

  return cmx.events.map((event) => ({
    start: parseTimecode(event.sourceIn, event.nonDropFrame),
    end: parseTimecode(event.sourceOut, event.nonDropFrame),
    name: event.eventNumber,
    tags: { reel: event.reelNumber, trackType: event.trackType, transition: event.transition },
  }));
}

export async function parseEdl(text: string, fps: number) {
  if (text.startsWith('TITLE: ')) return parseEdlCmx3600(text, fps);
  return parseMplayerEdl(text);
}

export function parseCuesheet(cuesheet: ICueSheet) {
  // There are 75 such frames per second of audio.
  // https://en.wikipedia.org/wiki/Cue_sheet_(computing)
  const fps = 75;

  const { tracks } = cuesheet.files![0]!;

  function getTime(track: ITrack) {
    const index = track.indexes![0];
    if (!index) return undefined;
    const { time } = index;
    if (!time) return undefined;

    return (time.min * 60) + time.sec + time.frame / fps;
  }

  return tracks!.map((track, i) => {
    const nextTrack = tracks![i + 1];
    const end = nextTrack && getTime(nextTrack);

    return { name: track.title, start: getTime(track) ?? 0, end, tags: { performer: track.performer, title: track.title } };
  });
}

// See https://github.com/mifi/lossless-cut/issues/993
export function parsePbf(buf: Buffer) {
  const text = buf.toString('utf16le');

  return text.split('\n').flatMap((line) => {
    const match = /^\d+=(\d+)\*([^*]+)*([^*]+)?/.exec(line);
    if (match) return [{ start: parseInt(match[1]!, 10) / 1000, name: match[2] }];
    return [];
  });
}

// XMLParser returns a single object instead of an array when an element occurs only once
type XmlList<T> = T | T[] | undefined;
const xmlList = <T>(value: XmlList<T>): T[] => (value == null ? [] : [value].flat() as T[]);

// https://developer.apple.com/library/archive/documentation/AppleApplications/Reference/FinalCutPro_XML/VersionsoftheInterchangeFormat/VersionsoftheInterchangeFormat.html
export function parseXmeml(xmlStr: string) {
  // eslint-disable-next-line unicorn-js/prefer-single-object-destructuring -- TODO fix (new rule in @mifi/lint-config)
  const xml = new XMLParser().parse(xmlStr);

  // TODO maybe support media.audio also?
  const { xmeml } = xml;
  if (!xmeml) throw new Error('Root element <xmeml> not found in file');

  let sequence;

  if (xmeml.project?.children?.sequence) {
    sequence = xmeml.project.children.sequence;
  } else if (xmeml.sequence) {
    sequence = xmeml.sequence;
  } else {
    throw new Error('No <sequence> element found');
  }

  if (!sequence?.media?.video?.track) {
    throw new Error('No <track> element found');
  }

  // todo
  const mainTrack: { clipitem?: XmlList<{ in: number, out: number, rate: { timebase: number } }> } = Array.isArray(sequence.media.video.track) ? sequence.media.video.track[0] : sequence.media.video.track;

  return xmlList(mainTrack.clipitem).map((item) => ({ start: item.in / item.rate.timebase, end: item.out / item.rate.timebase }));
}

export function parseFcpXml(xmlStr: string) {
  const { fcpxml } = new XMLParser({ ignoreAttributes: false }).parse(xmlStr);
  if (!fcpxml) throw new Error('Root element <fcpxml> not found in file');

  // e.g. "1001/30000s" or "10s"
  function getTime(str: string | undefined) {
    if (str == null) throw new Error('Missing attribute');
    const match = /^(\d+)\/(\d+)s$/.exec(str);
    if (match) return parseInt(match[1]!, 10) / parseInt(match[2]!, 10);
    const secMatch = /^(\d+(?:\.\d+)?)s$/.exec(str);
    if (secMatch) return parseFloat(secMatch[1]!);
    throw new Error('Invalid attribute');
  }

  // todo
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  return xmlList<any>(fcpxml.library?.event?.project?.sequence?.spine?.['asset-clip']).map((assetClip) => {
    // start is optional and defaults to 0
    const start = assetClip['@_start'] != null ? getTime(assetClip['@_start']) : 0;
    const duration = getTime(assetClip['@_duration']);
    const end = start + duration;
    return { start, end };
  });
}

export function parseYouTube(str: string) {
  function parseLine(lineStr: string) {
    const timeParsed = parseTime(lineStr);
    if (timeParsed == null) return undefined;

    const { time, rest } = timeParsed;

    const nameMatch = /^[\s-]+([^\n]*)$/.exec(rest);
    if (!nameMatch) return undefined;

    const [, name] = nameMatch;

    return { time, name };
  }

  const lines = str.split(/\r?\n/).map((line) => parseLine(line)).flatMap((line) => (line ? [line] : []));

  const linesSorted = sortBy(lines, (l) => l.time);

  const edl = linesSorted.map((line, i) => {
    const nextLine = linesSorted[i + 1];
    return { start: line.time, end: nextLine?.time, name: line.name };
  });

  return edl.filter((ed) => ed.start !== ed.end);
}

export function formatYouTube(segments: { start: number, name?: string }[]) {
  return segments.map((segment) => {
    const timeStr = formatDuration({ seconds: segment.start, showFraction: false, shorten: true });
    const namePart = segment.name ? ` ${segment.name}` : '';
    return `${timeStr}${namePart}`;
  }).join('\n');
}

// because null/undefined is also valid values (start/end of timeline)
const safeFormatDuration = (duration: number | undefined) => (duration != null ? formatDuration({ seconds: duration }) : '');

type Segment = SegmentBase & { tags?: SegmentTags | undefined };

const segmentToColumns = (segments: Segment[], formatTime: (t: number | undefined) => string) => {
  const tagsColumnNames = sortBy([...new Set(segments.flatMap((segment) => (segment.tags != null ? Object.keys(segment.tags) : [])))]);
  const header = [
    ...csvHeader,
    ...tagsColumnNames,
  ];

  return [
    header,
    ...segments.map(({ start, end, name, tags }) => [
      formatTime(start),
      formatTime(end),
      name ?? '',
      ...tagsColumnNames.map((key) => tags?.[key] ?? ''),
    ]),
  ];
};


export function formatCsvFrames({ cutSegments, getFrameCount }: { cutSegments: Segment[], getFrameCount: GetFrameCount }) {
  const safeFormatFrameCount = (seconds: number | undefined) => String((seconds != null ? getFrameCount(seconds) : undefined) ?? '');

  return csvStringify(segmentToColumns(cutSegments, safeFormatFrameCount));
}

export function formatCsvSeconds(cutSegments: Segment[]) {
  return csvStringify(segmentToColumns(cutSegments, String));
}

export function formatCsvHuman(cutSegments: Segment[]) {
  return csvStringify(segmentToColumns(cutSegments, safeFormatDuration));
}

export function formatTsvHuman(cutSegments: Segment[]) {
  return csvStringify(segmentToColumns(cutSegments, safeFormatDuration), { delimiter: '\t' });
}

export function parseDvAnalyzerSummaryTxt(txt: string) {
  const lines = txt.split(/\r?\n/);

  let headerFound = false;

  const times: { time: number, name: string, tags: Record<string, string> }[] = [];
  for (const line of lines) {
    if (headerFound) {
      const match = /^(\d{2}):(\d{2}):(\d{2}).(\d{3})\s+(\S+)\s+-\s+(\S+)\s+(\S+\s+\S+)\s+-\s+(\S+\s+\S+)/.exec(line);
      if (!match) break;
      const h = parseInt(match[1]!, 10);
      const m = parseInt(match[2]!, 10);
      const s = parseInt(match[3]!, 10);
      const ms = parseInt(match[4]!, 10);
      const total = s + ((m + (h * 60)) * 60) + (ms / 1000);
      const recordedStart = match[7]!;
      const recordedEnd = match[8]!;
      times.push({ time: total, name: recordedStart, tags: { recordedStart, recordedEnd } });
    }
    if (/^Absolute time\s+DV timecode range\s+Recorded date\/time range\s+Frame range\s*$/.test(line)) headerFound = true;
  }

  const edl = times.map(({ time, name, tags }, i) => {
    const nextTime = times[i + 1];
    return { start: time, end: nextTime?.time, name, tags };
  });

  return edl;
}

// eslint-disable-next-line unicorn-js/prefer-https -- TODO fix (new rule in @mifi/lint-config)
// http://www.textfiles.com/uploads/kds-srt.txt
export function parseSrt(text: string) {
  const ret: { start: number, end: number, lines: string[], index: number | undefined }[] = [];

  // working state
  let subtitleIndexAt: number | undefined;
  let start: number | undefined;
  let end: number | undefined;
  let lines: string[] = [];

  const flush = () => {
    if (start != null && end != null && lines.length > 0) {
      ret.push({ start, end, lines, index: subtitleIndexAt });
    }
    start = undefined;
    end = undefined;
    subtitleIndexAt = undefined;
    lines = [];
  };

  for (const lineRaw of text.trim().split(/\r?\n/)) {
    const line = lineRaw.trim();
    if (line === '') {
      flush();
    } else if (subtitleIndexAt != null && subtitleIndexAt > 0) {
      const match = /^(\d+:\d+:\d+[,.]\d+\s+)-->(\s+\d+:\d+:\d+[,.]\d+)$/.exec(line);
      if (match) {
        const fixComma = (v: string | undefined) => v!.replaceAll(',', '.');
        start = parseTime(fixComma(match[1]))?.time;
        end = parseTime(fixComma(match[2]))?.time;
      } else if (start != null && end != null) {
        lines.push(line);
      }
    } else if (/^\d+$/.test(line)) {
      const parsedIndex = parseInt(line, 10);
      if (!Number.isNaN(parsedIndex) && parsedIndex > 0) {
        subtitleIndexAt = parsedIndex;
      }
    }
  }

  flush();

  return ret;
}

export function parseSrtToSegments(text: string) {
  return parseSrt(text).map(({ start, end, lines, index }) => ({
    start,
    end,
    name: lines.join('\r\n'),
    tags: { index: index != null ? String(index) : undefined },
  }));
}

export function formatSrt(segments: SegmentBase[]) {
  return segments.reduce((acc, segment, index) => `${acc}${index > 0 ? '\r\n' : ''}${index + 1}\r\n${formatDuration({ seconds: segment.start }).replaceAll('.', ',')} --> ${formatDuration({ seconds: segment.end }).replaceAll('.', ',')}\r\n${segment.name || '-'}\r\n`, '');
}

export function parseDjiGps1(lines: string[]) {
  const firstLine = lines[0];
  if (firstLine == null) return undefined;

  const gpsMatch = /^\s*([^,]+),\s*SS\s+([^,]+),\s*ISO\s+([^,]+),\s*EV\s+([^,]+)(?:,\s*DZOOM\s+([^,]+))?,\s*GPS\s+\(([^,]+),\s*([^,]+),\s*([^,]+)\),\s*D\s+([^m]+)m,\s*H\s+([^m]+)m,\s*H\.S\s+([^m]+)m\/s,\s*V\.S\s+([^m]+)m\/s\s*$/.exec(firstLine);
  if (!gpsMatch) return undefined;
  return {
    f: gpsMatch[1]!,
    ss: parseFloat(gpsMatch[2]!),
    iso: parseInt(gpsMatch[3]!, 10),
    ev: parseFloat(gpsMatch[4]!),
    dzoom: gpsMatch[5] != null ? parseFloat(gpsMatch[5]) : undefined,
    lng: parseFloat(gpsMatch[6]!),
    lat: parseFloat(gpsMatch[7]!),
    alt: parseFloat(gpsMatch[8]!),
    distance: parseFloat(gpsMatch[9]!),
    height: parseFloat(gpsMatch[10]!),
    horizontalSpeed: parseFloat(gpsMatch[11]!),
    verticalSpeed: parseFloat(gpsMatch[12]!),
  };
}

export function parseDjiGps2(lines: string[]) {
  const { font } = new XMLParser().parse(lines.join('\n')) as { font: unknown };
  invariant(typeof font === 'string');
  const line = font.split('\n', 3)[2];
  invariant(line != null);
  const records: Record<string, string> = {};
  const pairsMatch = line.match(/([^\s:[]+\s*:\s*[^\s\]]+)+/g);
  if (pairsMatch == null) return undefined;
  for (const match of pairsMatch) {
    const split = match.split(':');
    if (split.length !== 2) continue;
    const [key, value] = split;
    if (key != null && value != null) {
      records[key.trim()] = value.trim();
    }
  }
  const altitude = parseFloat(records['abs_alt']!);
  const lat = parseFloat(records['latitude']!);
  const lng = parseFloat(records['longitude']!);
  invariant(!Number.isNaN(lat));
  invariant(!Number.isNaN(lng));
  return {
    altitude: Number.isNaN(altitude) ? undefined : altitude,
    lat,
    lng,
  };
}

const otioSchema = z.object({
  OTIO_SCHEMA: z.string().refine((val) => val.startsWith('Timeline.'), { message: 'Invalid OTIO schema' }),
  name: z.string(),
  tracks: z.object({
    OTIO_SCHEMA: z.string().refine((val) => val.startsWith('Stack.'), { message: 'Invalid OTIO schema for tracks' }),
    children: z.array(
      z.object({
        OTIO_SCHEMA: z.string().refine((val) => val.startsWith('Track.'), { message: 'Invalid OTIO schema for track' }),
        children: z.array(
          z.object({
            OTIO_SCHEMA: z.string().refine((val) => val.startsWith('Clip.'), { message: 'Invalid OTIO schema for clip' }),
            name: z.string(),
            source_range: z.object({
              start_time: z.object({
                value: z.number(),
                rate: z.number(),
              }),
              duration: z.object({
                value: z.number(),
                rate: z.number(),
              }),
            }),
          }),
        ),
      }),
    ),
  }),
});

export type Otio = z.infer<typeof otioSchema>;

// implemented by OpenAI:
export function parseOtio(data: unknown): SegmentBase[] {
  const schema = otioSchema.parse(data);

  const segments: (SegmentBase & { tags: SegmentTags })[] = [];

  schema.tracks.children.forEach((track) => {
    track.children.forEach((clip) => {
      const start = clip.source_range.start_time.value / clip.source_range.start_time.rate;
      const duration = clip.source_range.duration.value / clip.source_range.duration.rate;
      const end = start + duration;

      segments.push({
        start,
        end,
        name: clip.name,
        tags: {
          otioTrack: track.OTIO_SCHEMA.replace(/^Track\./, ''),
          otioClip: clip.OTIO_SCHEMA.replace(/^Clip\./, ''),
        },
      });
    });
  });

  return segments;
}
