import type { FFprobeStream } from '../../../common/ffprobe';
import type { Suggestion } from '../components/SuggestionTextField';
import { isMov } from './streams';


// Common metadata keys (as named by ffmpeg) to suggest
export const fileMetadataKeys = ['title', 'artist', 'album_artist', 'album', 'composer', 'genre', 'date', 'track', 'comment', 'description', 'copyright', 'creation_time'] as const;
export const streamMetadataKeys = ['title', 'language', 'handler_name', 'creation_time'] as const;

// Keys that the MP4/MOV muxer stores natively (without `-movflags use_metadata_tags`)
const movNativeFileKeys = new Set<string>([...fileMetadataKeys, 'grouping', 'lyrics', 'synopsis', 'show', 'episode_id', 'network', 'disc', 'encoder']);
// track title is only written in MOV mode
const getMovNativeStreamKeys = (outFormat: string | undefined) => new Set<string>(['language', 'handler_name', 'creation_time', ...(outFormat === 'mov' ? ['title'] : [])]);

export const getNonNativeMovMetadataKeys = ({ metadata, outFormat, isStream }: { metadata: Record<string, string> | undefined, outFormat: string | undefined, isStream: boolean }) => {
  const nativeKeys = isStream ? getMovNativeStreamKeys(outFormat) : movNativeFileKeys;
  return Object.entries(metadata ?? {}).filter(([key, value]) => value !== '' && !nativeKeys.has(key)).map(([key]) => key);
};

// Existing metadata with the user's changes applied ('' means deleted)
export const getEffectiveMetadata = (existing: Record<string, string> | undefined, custom: Record<string, string> | undefined) => (
  Object.fromEntries(Object.entries({ ...existing, ...custom }).filter(([, value]) => value !== ''))
);

// Keys written by the muxer/encoder (or describing an attachment), describing the file/track's own data.
// creation_time is included, because copying it would give the output another recording's date
const muxerWrittenMetadataKeys = ['encoder', 'major_brand', 'minor_version', 'compatible_brands', 'vendor_id', 'timecode', 'iTunSMPB', 'iTunNORM', 'creation_time', 'filename', 'mimetype'] as const;
// Matroska track statistics, optionally with a language suffix (e.g. BPS-eng), plus any _STATISTICS_* key
const matroskaStatisticsKeys = ['DURATION', 'NUMBER_OF_FRAMES', 'NUMBER_OF_BYTES', 'BPS', 'ENCODER', 'ENCODER_SETTINGS'] as const;

const nonCopyableMetadataKeys = new Set<string>([...muxerWrittenMetadataKeys, ...matroskaStatisticsKeys].map((key) => key.toLowerCase()));

// handler_name is often the track name in MP4/MOV, but is usually a muxer default like "SoundHandler",
// "Core Media Video" or "\u0010DJI.Subtitle" (used to detect GPS tracks), which shouldn't be copied
const isDefaultHandlerName = (value: string) => /handler|core media|iso media|dji\./i.test(value);

const isCopyableMetadata = (key: string, value: string) => {
  const [firstKey, descriptor] = key.toLowerCase().split('-', 2);
  // Since ffmpeg 9.1, MP3 comment frames with a descriptor are named comment-<descriptor>-<language>, e.g. comment-iTunSMPB-eng
  const baseKey = firstKey === 'comment' && descriptor ? descriptor : firstKey!;
  if (baseKey === 'handler_name') return !isDefaultHandlerName(value);
  return !nonCopyableMetadataKeys.has(baseKey) && !baseKey.startsWith('_statistics_');
};

// The source's metadata without keys that describe its own data, so it can be copied to another track/file
export const getCopyableMetadata = (metadata: Record<string, string>) => (
  Object.fromEntries(Object.entries(metadata).filter(([key, value]) => isCopyableMetadata(key, value)))
);

// Common codec tags (FourCC) for use with `-tag` when outputting MP4/MOV
const codecTagsByCodec: Partial<Record<FFprobeStream['codec_name'], readonly string[]>> = {
  hevc: ['hvc1', 'hev1'],
  h264: ['avc1', 'avc3'],
  av1: ['av01'],
  vp9: ['vp09'],
  mpeg4: ['mp4v'],
  aac: ['mp4a'],
  ac3: ['ac-3'],
  eac3: ['ec-3'],
  opus: ['Opus'],
  flac: ['fLaC'],
};

export const getCodecTagSuggestions = (codecName: string | undefined) => (codecName != null && codecTagsByCodec[codecName]) || [];

// ffmpeg accepts a FourCC or a numeric tag like 0x31637668
export const isValidCodecTag = (tag: string) => tag.length === 4 || /^0x[\da-f]+$/i.test(tag);

// Apple devices (QuickTime, Safari, iOS) require hvc1 for HEVC in MP4/MOV, but ffmpeg defaults to hev1 (unless the source is already hvc1)
// https://developer.apple.com/documentation/http-live-streaming/hls-authoring-specification-for-apple-devices
export const needsHvc1Tag = ({ stream, outFormat, customTag }: { stream: Pick<FFprobeStream, 'codec_name' | 'codec_tag_string'>, outFormat: string | undefined, customTag: string | undefined }) => (
  stream.codec_name === 'hevc' && isMov(outFormat) && customTag == null && stream.codec_tag_string !== 'hvc1'
);

// Formats accepted by ffmpeg's av_parse_time: `now` or [YYYY-MM-DD|YYYYMMDD][T| ]HH:MM:SS[.m...][Z]
export const isValidCreationTime = (value: string) => /^(now|((\d{4}-\d{2}-\d{2}|\d{8})[Tt ])?(\d{2}:\d{2}:\d{2}|\d{6})(\.\d+)?[Zz]?)$/.test(value);

// Common ISO 639-2/B codes (as used by Matroska and ffmpeg) mapped to BCP 47, for displaying localized names
const languages: [iso6392: string, bcp47: string][] = [
  ['ara', 'ar'], ['ben', 'bn'], ['bul', 'bg'], ['chi', 'zh'], ['cze', 'cs'], ['dan', 'da'], ['dut', 'nl'], ['eng', 'en'],
  ['fil', 'fil'], ['fin', 'fi'], ['fre', 'fr'], ['ger', 'de'], ['gre', 'el'], ['heb', 'he'], ['hin', 'hi'], ['hrv', 'hr'],
  ['hun', 'hu'], ['ice', 'is'], ['ind', 'id'], ['ita', 'it'], ['jpn', 'ja'], ['kor', 'ko'], ['may', 'ms'], ['nor', 'no'],
  ['per', 'fa'], ['pol', 'pl'], ['por', 'pt'], ['rum', 'ro'], ['rus', 'ru'], ['slo', 'sk'], ['slv', 'sl'], ['spa', 'es'],
  ['srp', 'sr'], ['swe', 'sv'], ['tam', 'ta'], ['tel', 'te'], ['tha', 'th'], ['tur', 'tr'], ['ukr', 'uk'], ['urd', 'ur'],
  ['vie', 'vi'], ['und', 'und'],
];

export function getLanguageSuggestions(uiLanguage: string): Suggestion[] {
  let displayNames: Intl.DisplayNames | undefined;
  try {
    // our locale codes use underscores (e.g. pt_BR), which Intl doesn't accept
    displayNames = new Intl.DisplayNames([uiLanguage.replaceAll('_', '-'), 'en'], { type: 'language' });
  } catch {
    // ignore, fall back to codes only
  }
  return languages
    .map(([value, bcp47]) => ({ value, label: `${displayNames?.of(bcp47) ?? value} (${value})` }))
    .toSorted((a, b) => a.label.localeCompare(b.label));
}

export const isValidLanguageCode = (code: string) => /^[a-z]{3}$/.test(code);
