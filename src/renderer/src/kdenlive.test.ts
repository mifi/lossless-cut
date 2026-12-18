import i18n from 'i18next';
import { beforeAll, describe, expect, it, test } from 'vitest';

import parseKdenlive from './kdenlive';
import { readFixture } from './test/util';


// or else the translated error messages will be empty
beforeAll(async () => {
  await i18n.init({ lng: 'en' });
});

const media = (id: string, { properties = '', resource = 'video.mp4', service = 'avformat-novalidate' } = {}) => `
  <chain id="${id}" out="00:09:59.960">
    <property name="resource">${resource}</property>
    <property name="mlt_service">${service}</property>
    ${properties}
  </chain>`;

const defaultProfile = '<profile frame_rate_num="25" frame_rate_den="1"/>';

// the same structure as Kdenlive makes, with one audio track (A1) and two video tracks (V1 and V2)
const getProject = ({ producers = media('clip'), a1 = '', v1 = '', v2 = '', v1Hide = 'audio', profile = defaultProfile }: {
  producers?: string, a1?: string, v1?: string, v2?: string, v1Hide?: string, profile?: string,
}) => `<?xml version='1.0' encoding='utf-8'?>
  <mlt LC_NUMERIC="C" producer="main_bin">
    ${profile}
    <producer id="black_track"><property name="mlt_service">color</property></producer>
    ${producers}
    <playlist id="a1">${a1}</playlist>
    <tractor id="tractorA1"><track hide="video" producer="a1"/></tractor>
    <playlist id="v1">${v1}</playlist>
    <tractor id="tractorV1"><track hide="${v1Hide}" producer="v1"/></tractor>
    <playlist id="v2">${v2}</playlist>
    <tractor id="tractorV2"><track hide="audio" producer="v2"/></tractor>
    <tractor id="timeline">
      <track producer="black_track"/>
      <track producer="tractorA1"/>
      <track producer="tractorV1"/>
      <track producer="tractorV2"/>
    </tractor>
  </mlt>`;

const entry = (inStr: string, outStr: string, producer = 'clip') => `<entry producer="${producer}" in="${inStr}" out="${outStr}"/>`;

it('parses a project with sequences, proxy clip, title and a mix between two clips', async () => {
  // in timeline order. The second clip is on the second playlist of the same track, due to the mix
  expect(parseKdenlive(await readFixture('kdenlive.kdenlive'))).toStrictEqual([
    { start: 5, end: 10 },
    { start: 20, end: 23 },
    { start: 60.4, end: 70.04 },
  ]);
});

// https://github.com/KDE/kdenlive/blob/master/dev-docs/fileformat.md
it('parses old projects with frame numbers and <multitrack>', () => {
  expect(parseKdenlive(`
    <mlt>
      <profile frame_rate_num="30" frame_rate_den="1"/>
      <producer id="1"><property name="mlt_service">avformat</property><property name="resource">video.mp4</property></producer>
      <playlist id="main bin"><entry producer="1" in="0" out="899"/></playlist>
      <playlist id="black_track"/>
      <playlist id="playlist1"><entry producer="1" in="30" out="59"/><blank length="10"/><entry producer="1" in="90" out="104"/></playlist>
      <tractor id="maintractor"><multitrack><track producer="black_track"/><track producer="playlist1"/></multitrack></tractor>
    </mlt>`)).toStrictEqual([{ start: 1, end: 2 }, { start: 3, end: 3.5 }]);
});

describe('times', () => {
  it('includes the out frame', () => {
    expect(parseKdenlive(getProject({ v1: entry('00:00:01.000', '00:00:01.000') }))).toStrictEqual([{ start: 1, end: 1.04 }]);
  });

  it('supports comma as decimal separator', () => {
    expect(parseKdenlive(getProject({ v1: entry('00:00:01,000', '00:00:01,960') }))).toStrictEqual([{ start: 1, end: 2 }]);
  });

  it('uses in and out from the producer when missing', () => {
    expect(parseKdenlive(getProject({ v1: '<entry producer="clip"/>' }))).toStrictEqual([{ start: 0, end: 600 }]);
  });

  // the clock values are what MLT writes for these frame numbers (time_clock_from_frames)
  it.each([
    { num: 30000, inStr: '00:03:00.033', inFrame: 5395, outStr: '00:03:00.067', outFrame: 5396 },
    { num: 30000, inStr: '00:00:59.993', inFrame: 1798, outStr: '00:01:00.033', outFrame: 1799 },
    { num: 24000, inStr: '00:01:00.042', inFrame: 1439, outStr: '00:01:00.083', outFrame: 1440 },
    { num: 60000, inStr: '00:02:00.017', inFrame: 7193, outStr: '00:02:00.033', outFrame: 7194 },
  ])('converts non-integer frame rates to the same frames as MLT - $num/1001 $inStr', ({ num, inStr, inFrame, outStr, outFrame }) => {
    const profile = `<profile frame_rate_num="${num}" frame_rate_den="1001"/>`;
    const fps = num / 1001;
    expect(parseKdenlive(getProject({ profile, v1: entry(inStr, outStr) }))).toStrictEqual([{ start: inFrame / fps, end: (outFrame + 1) / fps }]);
  });

  it('throws on invalid time', () => {
    expect(() => parseKdenlive(getProject({ v1: entry('abc', '00:00:02.000') }))).toThrow('Invalid time: abc');
  });
});

describe('tracks', () => {
  it('does not duplicate clips that are on both a video and an audio track', () => {
    const clips = `${entry('0', '24')}<blank length="25"/>${entry('100', '124')}`;
    expect(parseKdenlive(getProject({ a1: clips, v1: clips }))).toStrictEqual([{ start: 0, end: 1 }, { start: 4, end: 5 }]);
  });

  it('uses the audio tracks if there is no video', () => {
    expect(parseKdenlive(getProject({ a1: entry('0', '24') }))).toStrictEqual([{ start: 0, end: 1 }]);
  });

  it('ignores hidden tracks', () => {
    expect(parseKdenlive(getProject({ v1: entry('0', '24'), v1Hide: 'both', v2: entry('100', '124') }))).toStrictEqual([{ start: 4, end: 5 }]);
  });

  it('does not use a hidden track, even if there are no other clips', () => {
    expect(() => parseKdenlive(getProject({ v1: entry('0', '24'), v1Hide: 'both' }))).toThrow('No clips found');
  });

  it('sorts clips from multiple tracks by their position on the timeline', () => {
    expect(parseKdenlive(getProject({
      v1: `${entry('500', '524')}<blank length="25"/>${entry('0', '24')}`,
      v2: `<blank length="25"/>${entry('250', '274')}`,
    }))).toStrictEqual([{ start: 20, end: 21 }, { start: 10, end: 11 }, { start: 0, end: 1 }]);
  });

  it('only imports the sequence that the last tractor points to', () => {
    const xml = getProject({ v1: entry('0', '24') }).replace('</mlt>', `
      <playlist id="other"><entry producer="clip" in="100" out="124"/></playlist>
      <tractor id="otherSequence"><track producer="other"/></tractor>
      <tractor id="project"><track producer="timeline" in="0" out="24"/></tractor>
    </mlt>`);
    expect(parseKdenlive(xml)).toStrictEqual([{ start: 0, end: 1 }]);
  });
});

describe('clips', () => {
  it('ignores clips that are not media files, but not the time they take', () => {
    expect(parseKdenlive(getProject({
      producers: media('clip') + media('color', { service: 'color', resource: '0xff0000ff' }) + media('image', { service: 'qimage', resource: 'logo.png' }),
      // color clip ends at 2 seconds
      v1: `${entry('0', '49', 'color')}${entry('100', '124')}`,
      v2: `${entry('0', '24', 'image')}${entry('200', '224')}`,
    }))).toStrictEqual([{ start: 8, end: 9 }, { start: 4, end: 5 }]);
  });

  it('ignores disabled clips', () => {
    const producers = media('clip') + media('disabled', { properties: '<property name="set.test_audio">1</property><property name="set.test_image">1</property>' });
    expect(parseKdenlive(getProject({ producers, v1: entry('0', '24', 'disabled') + entry('50', '74') }))).toStrictEqual([{ start: 2, end: 3 }]);
  });

  it('treats a proxy and its original as the same file', () => {
    const producers = media('clip') + media('proxied', { resource: 'proxy.mov', properties: '<property name="kdenlive:originalurl">video.mp4</property>' });
    expect(parseKdenlive(getProject({ producers, v1: entry('0', '24') + entry('50', '74', 'proxied') }))).toStrictEqual([{ start: 0, end: 1 }, { start: 2, end: 3 }]);
  });

  it('ignores the audio of other files', () => {
    const producers = media('clip') + media('music', { resource: 'music.mp3' });
    expect(parseKdenlive(getProject({ producers, v1: entry('0', '24'), a1: entry('0', '24', 'music') }))).toStrictEqual([{ start: 0, end: 1 }]);
  });
});

describe('unsupported projects', () => {
  test('more than one file', () => {
    const producers = media('clip') + media('clip2', { resource: 'video2.mp4' });
    expect(() => parseKdenlive(getProject({ producers, v1: entry('0', '24') + entry('0', '24', 'clip2') }))).toThrow('more than one file');
  });

  test.each([
    ['timewarp', media('clip', { service: 'timewarp', resource: '2:video.mp4', properties: '<property name="warp_speed">2</property>' })],
    ['time remapping', media('clip', { properties: '<link id="link0"><property name="mlt_service">timeremap</property></link>' })],
    ['old slow motion', media('clip', { service: 'framebuffer', resource: 'video.mp4?0.5' })],
  ])('speed changes - %s', (_name, producers) => {
    expect(() => parseKdenlive(getProject({ producers, v1: entry('0', '24') }))).toThrow('changed speed');
  });

  test('nested sequences', () => {
    const producers = `${media('clip')}<playlist id="nested"/><tractor id="sequence"><track producer="nested"/></tractor>`;
    expect(() => parseKdenlive(getProject({ producers, v1: entry('0', '24', 'sequence') }))).toThrow('nested sequences');
  });
});

describe('invalid files', () => {
  it.each([
    ['not MLT XML', '<xmeml/>', 'Root element <mlt> not found'],
    ['no profile', '<mlt><tractor id="t"/></mlt>', 'frame rate'],
    ['no timeline', `<mlt>${defaultProfile}</mlt>`, 'No <tractor> element found'],
    ['empty timeline', getProject({}), 'No clips found'],
    ['missing track', `<mlt>${defaultProfile}<tractor id="t"><track producer="nope"/></tractor></mlt>`, 'Track not found: nope'],
    ['circular reference', `<mlt>${defaultProfile}<tractor id="t"><track producer="t"/></tractor></mlt>`, 'Circular reference: t'],
    ['missing producer', getProject({ v1: entry('0', '24', 'nope') }), 'Producer not found: nope'],
  ])('throws - %s', (_name, xml, message) => {
    expect(() => parseKdenlive(xml)).toThrow(message);
  });
});
