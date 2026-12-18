import { describe, it, expect } from 'vitest';

import { readFixture } from './test/util';
import { formatEdlCmx3600, parseEdl, parseEdlCmx3600 } from './edlFormats';
import parseCmx3600 from './cmx3600';
import { UserFacingError } from '../errors';


it('parseEdlCmx3600', async () => {
  const fps = 30;
  await expect(parseEdlCmx3600(await readFixture('edl/12_16 TL01 MUSIC.edl'), fps)).resolves.toMatchSnapshot();
  await expect(parseEdlCmx3600(await readFixture('edl/070816_EG101_HEISTS_ROUGH_CUT_SOURCES_PART 1.edl'), fps)).resolves.toMatchSnapshot();
  await expect(parseEdlCmx3600(await readFixture('edl/cmx3600_5994.edl'), fps)).resolves.toMatchSnapshot();
  await expect(parseEdlCmx3600(await readFixture('edl/cmx3600.edl'), fps)).resolves.toMatchSnapshot();
  await expect(parseEdlCmx3600(await readFixture('edl/pull001_201109_exr.edl'), fps)).resolves.toMatchSnapshot();
});

it('applies fractional non-drop timing only while the explicit FCM mode is active', async () => {
  const edl = [
    'TITLE: Mixed counting modes',
    '001 AX V C 01:00:00:00 01:00:01:00 00:00:00:00 00:00:01:00',
    'FCM: NON-DROP FRAME',
    '002 AX V C 01:00:00:00 01:00:01:00 00:00:01:00 00:00:02:00',
    'FCM: DROP FRAME',
    '003 AX V C 01:00:00;00 01:00:01;00 00:00:02;00 00:00:03;00',
  ].join('\n');
  const segments = await parseEdlCmx3600(edl, 30000 / 1001);
  expect(segments.map(({ start }) => start)).toStrictEqual([3600, 3603.6, 3600]);
});

describe('formatEdlCmx3600', () => {
  const sourceFileName = 'Interview 01.mp4';

  it('writes ordered straight cuts and keeps source and record timecodes separate', async () => {
    const fps = 25;
    const segments = [
      { start: 12.4, end: 13 },
      { start: 2, end: 3.2 },
    ];
    const edl = formatEdlCmx3600({ segments, fps, sourceFileName });
    expect(edl).toBe([
      'TITLE: Interview 01.mp4',
      'FCM: NON-DROP FRAME',
      '',
      '001  AX       V     C        00:00:12:10 00:00:13:00 00:00:00:00 00:00:00:15',
      '* FROM CLIP NAME: Interview 01.mp4',
      '* FROM FILE: Interview 01.mp4',
      '',
      '002  AX       V     C        00:00:02:00 00:00:03:05 00:00:00:15 00:00:01:20',
      '* FROM CLIP NAME: Interview 01.mp4',
      '* FROM FILE: Interview 01.mp4',
      '',
    ].join('\n'));
    const imported = await parseEdl(edl, fps);
    expect(imported.map(({ start, end }) => ({ start, end }))).toStrictEqual(segments);
  });

  it.each([
    { fps: 23.976, nominalFps: 24 },
    { fps: 29.97, nominalFps: 30 },
    { fps: 59.94, nominalFps: 60 },
  ])('uses $nominalFps non-drop labels at $fps fps without losing frames at one hour', async ({ fps, nominalFps }) => {
    const actualFps = (nominalFps * 1000) / 1001;
    const start = 3603.6;
    const end = (3600 * nominalFps + nominalFps + 1) / actualFps;
    const edl = formatEdlCmx3600({ segments: [{ start, end }], fps, sourceFileName });

    expect(parseCmx3600(edl).events).toMatchObject([{
      sourceIn: '01:00:00:00',
      sourceOut: '01:00:01:01',
      recordIn: '00:00:00:00',
      recordOut: '00:00:01:01',
    }]);
    const [imported] = await parseEdl(edl, actualFps);
    expect(imported!.start).toBeCloseTo(start, 9);
    expect(imported!.end).toBeCloseTo(end, 9);
  });

  it('accumulates record time from the snapped source endpoints', () => {
    const edl = formatEdlCmx3600({
      segments: [{ start: 0.02, end: 0.105 }, { start: 59.98, end: 60.05 }],
      fps: 24,
      sourceFileName,
    });
    expect(parseCmx3600(edl).events).toMatchObject([
      { sourceIn: '00:00:00:00', sourceOut: '00:00:00:03', recordIn: '00:00:00:00', recordOut: '00:00:00:03' },
      { sourceIn: '00:01:00:00', sourceOut: '00:01:00:01', recordIn: '00:00:00:03', recordOut: '00:00:00:04' },
    ]);
  });

  it('ignores markers and keeps title and file comments on single lines', () => {
    const edl = formatEdlCmx3600({
      segments: [{ start: 2 }, { start: 0, end: 1 }],
      fps: 24,
      sourceFileName: '  Clip\r\n01.mp4  ',
    });
    expect(edl).toContain('TITLE: Clip 01.mp4\n');
    expect(edl).toContain('* FROM FILE: Clip 01.mp4\n');
    expect(parseCmx3600(edl).events).toHaveLength(1);
  });

  it.each([undefined, 0, -24, NaN, Infinity, 27, 29.5])('rejects unsupported frame rates (%s)', (fps) => {
    expect(() => formatEdlCmx3600({ segments: [{ start: 0, end: 1 }], fps, sourceFileName })).toThrow(UserFacingError);
  });

  it.each([
    { start: -1, end: 1 },
    { start: NaN, end: 1 },
    { start: 0, end: Infinity },
    { start: 2, end: 1 },
    { start: 1, end: 1 },
    { start: 0, end: 0.01 },
  ])('rejects an invalid or collapsed range ($start to $end)', (segment) => {
    expect(() => formatEdlCmx3600({ segments: [segment], fps: 24, sourceFileName })).toThrow(UserFacingError);
  });

  it('rejects empty and marker-only selections', () => {
    expect(() => formatEdlCmx3600({ segments: [], fps: 24, sourceFileName })).toThrow(UserFacingError);
    expect(() => formatEdlCmx3600({ segments: [{ start: 1 }], fps: 24, sourceFileName })).toThrow(UserFacingError);
  });

  it('accepts a cut at EOF and rejects source ranges beyond the known media duration', () => {
    const options = { fps: 25, fileDuration: 12, sourceFileName };
    const edl = formatEdlCmx3600({ ...options, segments: [{ start: 2, end: 12 }] });
    expect(parseCmx3600(edl).events[0]?.sourceOut).toBe('00:00:12:00');
    expect(() => formatEdlCmx3600({ ...options, segments: [{ start: 2, end: 13 }] })).toThrow(UserFacingError);
  });

  it('supports exactly 999 events and rejects a 1000th event', () => {
    const segment = { start: 0, end: 1 };
    const segments = Array.from({ length: 999 }, () => segment);
    const edl = formatEdlCmx3600({ segments, fps: 24, sourceFileName });
    expect(parseCmx3600(edl).events.at(-1)?.eventNumber).toBe('999');
    expect(() => formatEdlCmx3600({ segments: [...segments, segment], fps: 24, sourceFileName })).toThrow(UserFacingError);
  });

  it('accepts the last representable frame and rejects source and record wraparound', () => {
    const options = { fps: 25, sourceFileName };
    const edl = formatEdlCmx3600({ ...options, segments: [{ start: 86399, end: 86399.96 }] });
    expect(parseCmx3600(edl).events[0]?.sourceOut).toBe('23:59:59:24');
    expect(() => formatEdlCmx3600({ ...options, segments: [{ start: 86399, end: 86400 }] })).toThrow(UserFacingError);
    const halfDay = { start: 0, end: 43200 };
    expect(() => formatEdlCmx3600({ ...options, segments: [halfDay, halfDay] })).toThrow(UserFacingError);
  });
});
