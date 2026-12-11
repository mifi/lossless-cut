import { it, describe, expect, test } from 'vitest';

import type { Otio } from './edlFormats';
import { parseSrtToSegments, formatSrt, parseYouTube, formatYouTube, parseMplayerEdl, parseXmeml, parseFcpXml, parseCsv, parseCsvTime, getFrameValParser, formatCsvFrames, getFrameCountRaw, parsePbf, parseDvAnalyzerSummaryTxt, parseCutlist, parseDjiGps1, parseOtio, parseDjiGps2, parseMatroskaChapters, formatMatroskaChapters } from './edlFormats';
import { readFixture, readFixtureBinary } from './test/util';
import otioFixture from './test/fixtures/otio';
import { UserFacingError } from '../errors';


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

describe('Matroska chapters XML', () => {
  // made with: mkvmerge --chapters simple.txt + mkvextract chapters (MKVToolNix v82). Starts with a UTF-8 BOM, has no ChapterTimeEnd
  it('parses mkvextract output', async () => {
    expect(parseMatroskaChapters((await readFixture('matroska-chapters.xml')).trim())).toStrictEqual([
      { start: 0, end: 10.5, name: 'Intro' },
      { start: 10.5, end: 21.125, name: 'Main & "Part" <2>' },
      { start: 21.125, end: undefined, name: 'Ending' },
    ]);
  });

  // also accepted by mkvmerge, and covers: several editions, ChapterTimeEnd, unsorted and nested
  // chapters, a disabled chapter, a chapter without a name, several languages and a numeric name
  it('parses the default edition and its enabled top-level chapters', async () => {
    expect(parseMatroskaChapters(await readFixture('matroska-chapters-editions.xml'))).toStrictEqual([
      { start: 0, end: 5.25, name: 'Opening & titles' },
      { start: 10, end: 20.5, name: '' },
      { start: 20.5, end: 25, name: '2024' },
    ]);
  });

  it('uses the first edition if none is marked as default', () => {
    const xml = (editionFlag: string) => `<Chapters>
      <EditionEntry><ChapterAtom><ChapterTimeStart>00:00:01.000</ChapterTimeStart></ChapterAtom></EditionEntry>
      <EditionEntry>${editionFlag}<ChapterAtom><ChapterTimeStart>00:00:02.000</ChapterTimeStart></ChapterAtom></EditionEntry>
    </Chapters>`;
    expect(parseMatroskaChapters(xml(''))).toStrictEqual([{ start: 1, end: undefined, name: '' }]);
    expect(parseMatroskaChapters(xml('<EditionFlagDefault>1</EditionFlagDefault>'))).toStrictEqual([{ start: 2, end: undefined, name: '' }]);
  });

  it('parses times with hours and fewer or no fractional digits', () => {
    const xml = `<Chapters><EditionEntry>
      <ChapterAtom><ChapterTimeStart>01:02:03</ChapterTimeStart><ChapterTimeEnd>1:02:04.123456789</ChapterTimeEnd></ChapterAtom>
    </EditionEntry></Chapters>`;
    expect(parseMatroskaChapters(xml)).toStrictEqual([{ start: 3723, end: 3724.123456789, name: '' }]);
  });

  it('handles an edition without chapters', () => {
    expect(parseMatroskaChapters('<Chapters><EditionEntry></EditionEntry></Chapters>')).toStrictEqual([]);
  });

  it('rejects files that are not Matroska chapters', () => {
    expect(() => parseMatroskaChapters('<xmeml version="4"></xmeml>')).toThrow(UserFacingError);
    expect(() => parseMatroskaChapters('<Chapters><EditionEntry><ChapterAtom><ChapterTimeStart>12.5</ChapterTimeStart></ChapterAtom></EditionEntry></Chapters>')).toThrow(UserFacingError);
  });

  it('formats segments as chapters', () => {
    expect(formatMatroskaChapters([
      { start: 3723.5, end: 3725, name: 'Q&A <live> "1"' },
      { start: 0, end: 1.25, name: 'Intro' },
      { start: 2, name: '' },
    ])).toBe(`<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE Chapters SYSTEM "matroskachapters.dtd">
<Chapters>
  <EditionEntry>
    <ChapterAtom>
      <ChapterTimeStart>00:00:00.000000000</ChapterTimeStart>
      <ChapterTimeEnd>00:00:01.250000000</ChapterTimeEnd>
      <ChapterDisplay>
        <ChapterString>Intro</ChapterString>
        <ChapterLanguage>und</ChapterLanguage>
      </ChapterDisplay>
    </ChapterAtom>
    <ChapterAtom>
      <ChapterTimeStart>00:00:02.000000000</ChapterTimeStart>
    </ChapterAtom>
    <ChapterAtom>
      <ChapterTimeStart>01:02:03.500000000</ChapterTimeStart>
      <ChapterTimeEnd>01:02:05.000000000</ChapterTimeEnd>
      <ChapterDisplay>
        <ChapterString>Q&amp;A &lt;live&gt; &quot;1&quot;</ChapterString>
        <ChapterLanguage>und</ChapterLanguage>
      </ChapterDisplay>
    </ChapterAtom>
  </EditionEntry>
</Chapters>
`);
  });

  it('round trips segments through export and import', () => {
    const segments = [
      { start: 0, end: 10.5, name: 'Intro' },
      { start: 12.04, end: 60, name: 'Ünïcödé & <tags>' },
      { start: 60, end: 7384.123456789, name: '' },
    ];
    expect(parseMatroskaChapters(formatMatroskaChapters(segments))).toStrictEqual(segments);
  });
});
