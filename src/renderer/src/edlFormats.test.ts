import { it, describe, expect, test } from 'vitest';

import type { Otio } from './edlFormats';
import { parseSrtToSegments, formatSrt, parseYouTube, formatYouTube, parseMplayerEdl, parseXmeml, parseFcpXml, formatFcpXml, getFcpXmlFrameDuration, pathToFileUrl, parseCsv, parseCsvTime, getFrameValParser, formatCsvFrames, getFrameCountRaw, parsePbf, parseDvAnalyzerSummaryTxt, parseCutlist, parseDjiGps1, parseOtio, parseDjiGps2 } from './edlFormats';
import { readFixture, readFixtureBinary } from './test/util';
import otioFixture from './test/fixtures/otio';


const expectYouTube1 = [
  { start: 0, end: 1, name: '00:01 Test 1' },
  { start: 1, end: 2, name: '"Test 2":' },
  { start: 2, end: 4, name: '00:57 double' },
  { start: 4, end: 5, name: '' },
  { start: 5, end: 6, name: '' },
  { start: 6, end: 6.01, name: '6 label' },
  { start: 6.01, end: 61, name: '6.01 label' },
  { start: 61, end: 61.012, name: 'Test 3' },
  { start: 61.012, end: 62.012, name: 'Test 6' },
  { start: 62.012, end: 132, name: 'Test 7' },
  { start: 132, end: 3661.012, name: 'Integer' },
  { start: 3661.012, end: 10074, name: 'Test - 4' },
  { start: 10074, end: undefined, name: 'Short - hour and hyphen' },
];

describe('parseYouTube', () => {
  it('parses different cases', () => {
    const str = `
  Jump to chapters:
  0:00 00:01 Test 1
  00:01 "Test 2":
  00:02 00:57 double
  00:01:01 Test 3
  01:01:01.012 Test - 4
  00:01:01.012 Test 5
     01:01.012 Test 6
    :01:02.012 Test 7
  2:47:54 - Short - hour and hyphen
  00:57:01.0123 Invalid 2
  00:57:01. Invalid 3
  01:15:: Invalid 4
  0132 Integer
  00:03
  00:04     
  00:05 
  6 6 label
  6.01 6.01 label
  `;
    const edl = parseYouTube(str);
    expect(edl).toStrictEqual(expectYouTube1);
  });

  it('eol', () => {
    const str = ' 00:00 Test 1\n00:01 Test 2';
    const edl = parseYouTube(str);
    expect(edl).toStrictEqual([
      { start: 0, end: 1, name: 'Test 1' },
      { start: 1, end: undefined, name: 'Test 2' },
    ]);
  });

  it('colon after time', () => {
    const str = ' 00:00: Test 1';
    const edl = parseYouTube(str);
    expect(edl).toStrictEqual([
      { start: 0, end: undefined, name: 'Test 1' },
    ]);
  });

  // possibly https://github.com/mifi/lossless-cut/issues/2344
  it('Windows crlf', () => {
    const str = ' 00:00: Test 1\r\n00:01: Test 2';
    const edl = parseYouTube(str);
    expect(edl).toStrictEqual([
      { start: 0, end: 1, name: 'Test 1' },
      { start: 1, end: undefined, name: 'Test 2' },
    ]);
  });
});

it('formatYouTube', () => {
  expect(formatYouTube([
    { start: 1, name: 'Label 🎉' },
    { start: 3 },
    { start: 10000, name: '' },
  ]).split('\n')).toStrictEqual([
    '0:01 Label 🎉',
    '0:03',
    '2:46:40',
  ]);
  expect(formatYouTube([
    { start: 0 },
  ]).split('\n')).toStrictEqual([
    '0:00',
  ]);
});

it('formatYouTube 2', () => {
  expect(formatYouTube(expectYouTube1).split('\n')).toStrictEqual([
    '0:00 00:01 Test 1',
    '0:01 "Test 2":',
    '0:02 00:57 double',
    '0:04',
    '0:05',
    '0:06 6 label',
    '0:06 6.01 label',
    '1:01 Test 3',
    '1:01 Test 6',
    '1:02 Test 7',
    '2:12 Integer',
    '1:01:01 Test - 4',
    '2:47:54 Short - hour and hyphen',
  ]);
});

// https://kodi.wiki/view/Edit_decision_list
// eslint-disable-next-line unicorn-js/prefer-https -- TODO fix (new rule in @mifi/lint-config)
// http://www.mplayerhq.hu/DOCS/HTML/en/edl.html
it('parseMplayerEdl', async () => {
  // TODO support more durations (frames and timestamps):
  /*
  const str = `\
5.3     7.1     0
15      16.7    1
7:00    13:42   3
1       4:15.3  2
12:00.1         2
`;
  const str = `\
#127   #170    0
#360   #400    1
#10080 #19728  3
#1     #6127   2
#17282         2
`;
*/

  const str = await readFixture('mplayer.edl');

  await expect(parseMplayerEdl(str)).resolves.toStrictEqual([
    { start: 0,
      end: 5.3,
      name: 'Cut',
      tags: { mplayerEdlType: '0' },
    },
    { start: 7.1,
      end: undefined,
      name: 'Cut',
      tags: { mplayerEdlType: '0' },
    },
    {
      end: 16.7,
      start: 15,
      name: 'Mute',
      tags: { mplayerEdlType: '1' },
    },
    {
      end: 255.3,
      start: 1,
      name: 'Scene Marker',
      tags: { mplayerEdlType: '2' },
    },
    {
      end: 822,
      start: 420,
      name: 'Commercial Break',
      tags: { mplayerEdlType: '3' },
    },
  ]);
});

it('parseMplayerEdl, starting at 0', async () => {
  const str2 = '  0   1.1    0\n';

  await expect(parseMplayerEdl(str2)).resolves.toStrictEqual([{
    start: 1.1,
    end: undefined,
    name: 'Cut',
    tags: {
      mplayerEdlType: '0',
    },
  }]);
});

it('parses xmeml 1', async () => {
  expect(parseXmeml(await readFixture('Final Cut Pro XMEML.xml'))).toMatchSnapshot();
});

it('parses xmeml 2', async () => {
  expect(parseXmeml(await readFixture('Final Cut Pro XMEML 2.xml'))).toMatchSnapshot();
});

// see https://github.com/mifi/lossless-cut/issues/1195
it('parses xmeml - with multiple tracks', async () => {
  expect(parseXmeml(await readFixture('Final Cut Pro XMEML 3.xml'))).toMatchSnapshot();
});

// see https://github.com/mifi/lossless-cut/issues/1195
it('parses fcpxml 1.9', async () => {
  expect(parseFcpXml(await readFixture('FCPXML_1_9.fcpxml'))).toMatchSnapshot();
});

it('parses xmeml with single clipitem', () => {
  const xml = `
  <xmeml version="4">
    <sequence>
      <media>
        <video>
          <track>
            <clipitem>
              <in>30</in>
              <out>90</out>
              <rate><timebase>30</timebase></rate>
            </clipitem>
          </track>
        </video>
      </media>
    </sequence>
  </xmeml>`;
  expect(parseXmeml(xml)).toStrictEqual([{ start: 1, end: 3 }]);
});

it('parses fcpxml with single asset-clip, whole second times and missing start', () => {
  const getXml = (assetClips: string) => `
  <fcpxml version="1.9">
    <library>
      <event>
        <project>
          <sequence>
            <spine>${assetClips}</spine>
          </sequence>
        </project>
      </event>
    </library>
  </fcpxml>`;
  expect(parseFcpXml(getXml('<asset-clip offset="0s" name="Single" start="10/2s" duration="20/2s"/>'))).toStrictEqual([{ start: 5, end: 15 }]);
  expect(parseFcpXml(getXml('<asset-clip offset="0s" start="0s" duration="10s"/><asset-clip offset="10s" duration="2.5s"/>'))).toStrictEqual([{ start: 0, end: 10 }, { start: 0, end: 2.5 }]);
});

// https://github.com/mifi/lossless-cut/issues/1024
const csvFramesStr = `\
0,155,EP106_SQ010_SH0010
156,251,EP106_SQ010_SH0020
252,687,EP106_SQ010_SH0030
688,747,EP106_SQ020_SH0010
`;

it('parses csv with frames', () => {
  const fps = 30;
  const parsed = parseCsv(csvFramesStr, getFrameValParser(fps));

  expect(parsed).toStrictEqual([
    { end: 5.166666666666667, name: 'EP106_SQ010_SH0010', start: 0 },
    { end: 8.366666666666667, name: 'EP106_SQ010_SH0020', start: 5.2 },
    { end: 22.9, name: 'EP106_SQ010_SH0030', start: 8.4 },
    { end: 24.9, name: 'EP106_SQ020_SH0010', start: 22.933333333333334 },
  ]);

  const formatted = formatCsvFrames({
    cutSegments: parsed,
    getFrameCount: (sec) => getFrameCountRaw(fps, sec),
  });
  expect(formatted).toBe(`${['Start', 'End', 'Name'].join(',')}\n${csvFramesStr}`);
});

const csvTimestampStr = `\
00:01:54.612,00:03:09.053,A
  00:05:00.448,00:07:56.194,B  
00:09:27.075,00:11:44.264,C
0,1,D
1.01,1.99,E
0:2,0:3,F
`;

it('parses csv with timestamps', () => {
  const parsed = parseCsv(csvTimestampStr, parseCsvTime);

  expect(parsed).toStrictEqual([
    { end: 189.053, name: 'A', start: 114.612 },
    { end: 476.194, name: 'B', start: 300.448 },
    { end: 704.264, name: 'C', start: 567.075 },
    { end: 1, name: 'D', start: 0 },
    { end: 1.99, name: 'E', start: 1.01 },
    { start: 2, name: 'F', end: 3 },
  ]);
});

it('parses csv with 2 columns (no name)', () => {
  const parsed = parseCsv('1,2\n3,4\n', parseCsvTime);

  expect(parsed).toStrictEqual([
    { start: 1, end: 2 },
    { start: 3, end: 4 },
  ]);
});

it('parses csv with 1 column (markers)', () => {
  const parsed = parseCsv('1\n2\n3\n', parseCsvTime);
  expect(parsed).toStrictEqual([
    { start: 1 },
    { start: 2 },
    { start: 3 },
  ]);
});

const csvWithTagsHeader = 'Start,End,Name,group,Name';
const csvWithTags = `\
1,2,Name1,group1,This is a tag which is also called Name
3,4,Name2,,Name
5,6,Name3,"Group 2",`;

it('parses csv with tags', () => {
  const csv = `${csvWithTagsHeader}\n${csvWithTags}\n`;

  const parsed = parseCsv(csv, parseCsvTime);
  expect(parsed).toStrictEqual([
    { start: 1, end: 2, name: 'Name1', tags: { group: 'group1', Name: 'This is a tag which is also called Name' } },
    { start: 3, end: 4, name: 'Name2', tags: { Name: 'Name' } },
    { start: 5, end: 6, name: 'Name3', tags: { group: 'Group 2' } },
  ]);
});

it('parses csv with tags but no header', () => {
  const parsed = parseCsv(csvWithTags, parseCsvTime);
  expect(parsed).toStrictEqual([
    { start: 1, end: 2, name: 'Name1', tags: { tag1: 'group1', tag2: 'This is a tag which is also called Name' } },
    { start: 3, end: 4, name: 'Name2', tags: { tag2: 'Name' } },
    { start: 5, end: 6, name: 'Name3', tags: { tag1: 'Group 2' } },
  ]);
});

const cutlistStr = `
[General]
Application=SomeApplication.exe
Version=0.0.0.1
FramesPerSecond=25
IntendedCutApplicationName=SomeApplication
IntendedCutApplication=SomeApplication.exe
VDUseSmartRendering=1
IntendedCutApplicationVersion=1.7.8
comment1=The following parts of the movie will be kept, the rest will be cut out.
comment2=All values are given in seconds.
NoOfCuts=2
ApplyToFile=Some_File_Name.avi
OriginalFileSizeBytes=123456

[Cut0]
Start=849.12
StartFrame=21228
Duration=1881.84
DurationFrames=47046

[Cut1]
Start=3147.72
StartFrame=78693
Duration=944.6
DurationFrames=23615

[Info]
Author=AuthorName
RatingByAuthor=0
EPGError=0
ActualContent=
MissingBeginning=0
MissingEnding=0
MissingVideo=0
MissingAudio=0
OtherError=0
OtherErrorDescription=
SuggestedMovieName=
UserComment=cutted with XXXX

[Meta]
CutlistId=12345
GeneratedOn=1900-01-01 00:00:01
GeneratedBy=cutlist v0.0.0
`;

it('parses cutlist', async () => {
  const parsed = await parseCutlist(cutlistStr);

  expect(parsed).toStrictEqual([
    { end: 2730.96, name: 'Cut 0', start: 849.12 },
    { end: 4092.32, name: 'Cut 1', start: 3147.72 },
  ]);
});

it('parses pbf', async () => {
  expect(parsePbf(await readFixtureBinary('test1.pbf'))).toMatchSnapshot();
  expect(parsePbf(await readFixtureBinary('test2.pbf'))).toMatchSnapshot();
  expect(parsePbf(await readFixtureBinary('test3.pbf'))).toMatchSnapshot();
  expect(parsePbf(await readFixtureBinary('potplayer bookmark format utf16le issue 867.pbf'))).toMatchSnapshot();
});

it('parses srt', async () => {
  expect(parseSrtToSegments(await readFixture('sample.srt'))).toMatchSnapshot();
});

it('format srt', async () => {
  expect(formatSrt(parseSrtToSegments(await readFixture('sample.srt')))).toMatchSnapshot();
});

// https://github.com/mifi/lossless-cut/issues/1664
it('parses DV Analyzer Summary.txt', async () => {
  expect(parseDvAnalyzerSummaryTxt(await readFixture('DV Analyzer Summary.txt', 'utf8'))).toMatchSnapshot();
});

test('parseDjiGps1', () => {
  expect(parseDjiGps1(['F/2.8, SS 776.89, ISO 100, EV -1.0, GPS (15.0732, 67.9771, 19), D 67.78m, H 20.30m, H.S 1.03m/s, V.S 0.00m/s'])).toMatchSnapshot();
  // https://github.com/mifi/lossless-cut/issues/2072#issuecomment-2325755148
  expect(parseDjiGps1(['F/2.8, SS 678.52, ISO 100, EV 0, DZOOM 1.000, GPS (-3.9130, 56.5019, 26), D 0.57m, H 102.40m, H.S 0.00m/s, V.S -0.00m/s'])).toMatchSnapshot();
});

test('parseDjiGps2', () => {
  // SRT format DJI Air 3
  expect(parseDjiGps2([
    '<font size="28">FrameCnt: 446, DiffTime: 34ms',
    '2025-09-15 14:35:09.229',
    '[iso: 120] [shutter: 1/3388.79] [fnum: 1.7] [ev: 0] [color_md : default] [focal_len: 24.00] [latitude: 62.229033] [longitude: 6.552877] [rel_alt: 3.700 abs_alt: 1245.046] [ct: 5341] </font>',
  ])).toMatchSnapshot();
});

test('otio', () => {
  expect(parseOtio(otioFixture satisfies Otio)).toMatchSnapshot();
});

describe('formatFcpXml', () => {
  const filePath = '/Users/me/Movies/My Video.mp4';
  const fileName = 'My Video.mp4';

  test('getFcpXmlFrameDuration', () => {
    expect(getFcpXmlFrameDuration(25)).toStrictEqual({ num: 1, den: 25 });
    expect(getFcpXmlFrameDuration(29.97)).toStrictEqual({ num: 1001, den: 30000 });
    expect(getFcpXmlFrameDuration(30000 / 1001)).toStrictEqual({ num: 1001, den: 30000 });
    expect(getFcpXmlFrameDuration(23.976)).toStrictEqual({ num: 1001, den: 24000 });
    expect(getFcpXmlFrameDuration(60)).toStrictEqual({ num: 1, den: 60 });
    expect(getFcpXmlFrameDuration(undefined)).toStrictEqual({ num: 1, den: 30 });
    expect(getFcpXmlFrameDuration(0)).toStrictEqual({ num: 1, den: 30 });
  });

  test('pathToFileUrl', () => {
    expect(pathToFileUrl('/Users/me/My Video.mp4')).toBe('file:///Users/me/My%20Video.mp4');
    expect(pathToFileUrl(String.raw`C:\Users\me\clip #1.mp4`)).toBe('file:///C:/Users/me/clip%20%231.mp4');
  });

  test('matches snapshot', () => {
    expect(formatFcpXml({
      cutSegments: [{ start: 1, end: 3, name: 'Intro' }, { start: 10, end: 12.5, name: 'A & B <test>' }],
      fps: 25,
      fileDuration: 60,
      filePath,
      fileName,
    })).toMatchSnapshot();
  });

  test('round trip through parseFcpXml keeps source times and order', () => {
    const cutSegments = [{ start: 5, end: 8 }, { start: 1, end: 2.4 }, { start: 20, end: 21 }];
    const xml = formatFcpXml({ cutSegments, fps: 25, fileDuration: 30, filePath, fileName });
    expect(parseFcpXml(xml)).toStrictEqual(cutSegments);
  });

  test('round trip with NTSC frame rate stays frame accurate', () => {
    const fps = 30000 / 1001;
    // times that are exactly on a frame
    const cutSegments = [{ start: (30 * 1001) / 30000, end: (90 * 1001) / 30000 }];
    const xml = formatFcpXml({ cutSegments, fps, fileDuration: 10, filePath, fileName });
    expect(xml).toContain('frameDuration="1001/30000s"');
    expect(xml).toContain('start="30030/30000s"');
    expect(xml).toContain('duration="60060/30000s"');
    const [parsed] = parseFcpXml(xml);
    expect(parsed!.start).toBeCloseTo(cutSegments[0]!.start, 10);
    expect(parsed!.end).toBeCloseTo(cutSegments[0]!.end, 10);
  });

  test('rounds times to the nearest frame', () => {
    const xml = formatFcpXml({ cutSegments: [{ start: 1.01, end: 2.03 }], fps: 25, fileDuration: 10, filePath, fileName });
    expect(xml).toContain('start="25/25s" duration="26/25s"');
  });

  test('places clips one after another on the timeline', () => {
    const xml = formatFcpXml({ cutSegments: [{ start: 0, end: 2 }, { start: 10, end: 11 }], fps: 25, fileDuration: 20, filePath, fileName });
    expect(xml).toContain('offset="0s" start="0s" duration="50/25s"');
    expect(xml).toContain('offset="50/25s" start="250/25s" duration="25/25s"');
    expect(xml).toContain('<sequence format="r1" duration="75/25s"');
  });

  test('skips markers and segments shorter than one frame', () => {
    const xml = formatFcpXml({ cutSegments: [{ start: 1 }, { start: 2, end: 2.01 }, { start: 3, end: 4 }], fps: 25, fileDuration: 10, filePath, fileName });
    expect(parseFcpXml(xml)).toStrictEqual([{ start: 3, end: 4 }]);
  });

  test('asset duration covers segments beyond an unknown file duration', () => {
    const xml = formatFcpXml({ cutSegments: [{ start: 0, end: 4 }], fps: 25, fileDuration: undefined, filePath, fileName });
    expect(xml).toContain('<asset id="r2" name="My Video.mp4" start="0s" duration="100/25s"');
  });

  test('throws when there is nothing to export', () => {
    expect(() => formatFcpXml({ cutSegments: [{ start: 1 }], fps: 25, fileDuration: 10, filePath, fileName })).toThrow('No segments');
  });
});
