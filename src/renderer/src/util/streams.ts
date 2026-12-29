import invariant from 'tiny-invariant';
import type { FFprobeStream, FFprobeStreamDisposition } from '../../../common/ffprobe';
import type { AvoidNegativeTs } from '../../../common/types';
import type { AllFilesMeta, BsfAspectRatioParams, BsfCropParams, ChromiumHTMLAudioElement, ChromiumHTMLVideoElement, CopyfileStreams, FileParams, LiteFFprobeStream, StreamParams } from '../types';
import type { FileStream } from '../ffmpeg';


// Since ffmpeg 9, the CLI sets the frame size of encoders like FLAC from the first decoded frame (e.g. 1024 for AAC),
// which makes FLAC files much bigger. 4608 is FLAC's standard block size, and gives the same sizes as ffmpeg 8.
export const flacFrameSize = '4608';
export const flacEncodeArgs = ['-acodec', 'flac', '-frame_size', flacFrameSize];

// taken from `ffmpeg -codecs`
export const pcmAudioCodecs = [
  'adpcm_4xm',
  'adpcm_adx',
  'adpcm_afc',
  'adpcm_agm',
  'adpcm_aica',
  'adpcm_argo',
  'adpcm_ct',
  'adpcm_dtk',
  'adpcm_ea',
  'adpcm_ea_maxis_xa',
  'adpcm_ea_r1',
  'adpcm_ea_r2',
  'adpcm_ea_r3',
  'adpcm_ea_xas',
  'adpcm_g722',
  'adpcm_g726',
  'adpcm_g726le',
  'adpcm_ima_alp',
  'adpcm_ima_amv',
  'adpcm_ima_apc',
  'adpcm_ima_apm',
  'adpcm_ima_cunning',
  'adpcm_ima_dat4',
  'adpcm_ima_dk3',
  'adpcm_ima_dk4',
  'adpcm_ima_ea_eacs',
  'adpcm_ima_ea_sead',
  'adpcm_ima_iss',
  'adpcm_ima_moflex',
  'adpcm_ima_mtf',
  'adpcm_ima_oki',
  'adpcm_ima_qt',
  'adpcm_ima_rad',
  'adpcm_ima_smjpeg',
  'adpcm_ima_ssi',
  'adpcm_ima_wav',
  'adpcm_ima_ws',
  'adpcm_ms',
  'adpcm_mtaf',
  'adpcm_psx',
  'adpcm_sbpro_2',
  'adpcm_sbpro_3',
  'adpcm_sbpro_4',
  'adpcm_swf',
  'adpcm_thp',
  'adpcm_thp_le',
  'adpcm_vima',
  'adpcm_xa',
  'adpcm_yamaha',
  'adpcm_zork',
  'pcm_alaw',
  'pcm_bluray',
  'pcm_dvd',
  'pcm_f16le',
  'pcm_f24le',
  'pcm_f32be',
  'pcm_f32le',
  'pcm_f64be',
  'pcm_f64le',
  'pcm_lxf',
  'pcm_mulaw',
  'pcm_s16be',
  'pcm_s16be_planar',
  'pcm_s16le',
  'pcm_s16le_planar',
  'pcm_s24be',
  'pcm_s24daud',
  'pcm_s24le',
  'pcm_s24le_planar',
  'pcm_s32be',
  'pcm_s32le',
  'pcm_s32le_planar',
  'pcm_s64be',
  'pcm_s64le',
  'pcm_s8',
  'pcm_s8_planar',
  'pcm_sga',
  'pcm_u16be',
  'pcm_u16le',
  'pcm_u24be',
  'pcm_u24le',
  'pcm_u32be',
  'pcm_u32le',
  'pcm_u8',
  'pcm_vidc',
];

export function getActiveDisposition(disposition: FFprobeStreamDisposition | undefined) {
  if (disposition == null) return undefined;
  const existingActiveDispositionEntry = Object.entries(disposition).find(([, value]) => value === 1);
  if (!existingActiveDispositionEntry) return undefined;
  return existingActiveDispositionEntry[0]; // return the key
}

export const isMov = (format: string | undefined) => format != null && ['ismv', 'ipod', 'mp4', 'mov'].includes(format);

export const isMatroska = (format: string | undefined) => format != null && ['matroska', 'webm'].includes(format);

// all zero means no crop / aspect ratio (the editors store zeros when cleared)
export const isCropActive = (crop: BsfCropParams | undefined): crop is BsfCropParams => crop != null && (crop.left > 0 || crop.right > 0 || crop.top > 0 || crop.bottom > 0);
export const isAspectRatioActive = (aspectRatio: BsfAspectRatioParams | undefined): aspectRatio is BsfAspectRatioParams => aspectRatio != null && aspectRatio.num > 0 && aspectRatio.den > 0;

// whether the user has made any changes that affect the export (params can linger after being undone, e.g. a switch turned off)
// Disposition doesn't count: it's shown and changed in the track row, and is also set automatically (e.g. for captured cover art)
export const hasStreamEdits = (params: StreamParams | undefined) => params != null && (
  Object.keys(params.metadata).length > 0
  || Boolean(params.bsfH264Mp4toannexb) || Boolean(params.bsfHevcMp4toannexb) || Boolean(params.bsfHevcAudInsert)
  || params.tag != null
  || isCropActive(params.crop)
  || isAspectRatioActive(params.aspectRatio)
);

export const hasFileEdits = (params: FileParams | undefined) => params != null && (Object.keys(params.metadata).length > 0 || Boolean(params.offset));

type GetVideoArgsFn = (a: { streamIndex: number, outputIndex: number }) => string[] | undefined;

function getPerStreamFlags({ stream, outputIndex, outFormat, manuallyCopyDisposition = false, getVideoArgs = () => undefined, needFlac }: {
  stream: LiteFFprobeStream,
  outputIndex: number,
  outFormat: string | undefined,
  manuallyCopyDisposition?: boolean | undefined,
  getVideoArgs?: GetVideoArgsFn | undefined,
  needFlac: boolean | undefined,
}) {
  let args: string[] = [];

  function addArgs(...newArgs: string[]) {
    args.push(...newArgs);
  }
  function addCodecArgs(codec: string) {
    addArgs(`-c:${outputIndex}`, codec);
  }

  // eslint-disable-next-line unicorn-js/prefer-switch
  if (stream.codec_type === 'subtitle') {
    // mp4/mov only supports mov_text, so convert it https://stackoverflow.com/a/17584272/6519037
    // https://github.com/mifi/lossless-cut/issues/418
    // and dvb_subtitle cannot be converted to mov_text (it will give error "Subtitle encoding currently only possible from text to text or bitmap to bitmap")
    if (isMov(outFormat) && !['dvb_subtitle', 'mov_text'].includes(stream.codec_name)) {
      addCodecArgs('mov_text');
    } else if (outFormat === 'matroska' && stream.codec_name === 'mov_text') {
      // matroska doesn't support mov_text, so convert it to SRT (popular codec)
      // https://github.com/mifi/lossless-cut/issues/418
      // https://www.reddit.com/r/PleX/comments/bcfvev/can_someone_eli5_subtitles/
      addCodecArgs('srt');
    } else if (outFormat === 'webm' && stream.codec_name !== 'webvtt') {
      // Only WebVTT subtitles are supported for WebM.
      // https://github.com/mifi/lossless-cut/issues/2179#issuecomment-2395413115
      addCodecArgs('webvtt');
    // eslint-disable-next-line unicorn-js/prefer-switch
    } else if (outFormat === 'srt') { // not technically lossless but why not
      addCodecArgs('srt');
    } else if (outFormat === 'ass') { // not technically lossless but why not
      addCodecArgs('ass');
    } else if (outFormat === 'webvtt') { // not technically lossless but why not
      addCodecArgs('webvtt');
    } else {
      addCodecArgs('copy');
    }
  } else if (stream.codec_type === 'audio') {
    // pcm_bluray should only ever be put in Blu-ray-style m2ts files, Matroska has no format mapping for it anyway.
    // Use normal PCM (ie. pcm_s16le or pcm_s24le depending on bitdepth).
    // https://forum.doom9.org/showthread.php?t=174718
    // https://github.com/mifi/lossless-cut/issues/476
    // ffmpeg cannot encode pcm_bluray
    if (stream.codec_name === 'pcm_bluray' && outFormat !== 'mpegts') {
      addCodecArgs('pcm_s24le');
    } else if (stream.codec_name === 'pcm_dvd' && outFormat != null && ['matroska', 'mov'].includes(outFormat)) {
      // https://github.com/mifi/lossless-cut/discussions/2092
      // coolitnow-partial.vob
      // https://superuser.com/questions/1272614/use-ffmpeg-to-merge-mpeg2-files-with-pcm-dvd-audio
      addCodecArgs('pcm_s32le');
    } else if (outFormat === 'dv' && stream.codec_name === 'pcm_s16le' && stream.sample_rate !== '48000') {
      // DV seems to require 48kHz output
      // https://trac.ffmpeg.org/ticket/8352
      // I think DV format only supports PCM_S16LE https://github.com/FFmpeg/FFmpeg/blob/b92028346c35dad837dd1160930435d88bd838b5/libavformat/dvenc.c#L450
      addCodecArgs('pcm_s16le');
      addArgs(`-ar:${outputIndex}`, '48000'); // maybe technically not lossless?
    } else if (outFormat === 'flac' && needFlac && stream.codec_name === 'flac') { // https://github.com/mifi/lossless-cut/issues/1809
      addCodecArgs('flac'); // lossless because flac is a lossless codec
      addArgs(`-frame_size:${outputIndex}`, flacFrameSize);
    } else {
      addCodecArgs('copy');
    }
  } else if (stream.codec_type === 'video') {
    const videoArgs = getVideoArgs({ streamIndex: stream.index, outputIndex });
    if (videoArgs) {
      args = [...videoArgs];
    } else {
      addCodecArgs('copy');
    }
  } else { // other stream types
    addCodecArgs('copy');
  }

  // when concat'ing, disposition doesn't seem to get automatically transferred by ffmpeg, so we must do it manually
  if (manuallyCopyDisposition && stream.disposition != null) {
    const activeDisposition = getActiveDisposition(stream.disposition);
    if (activeDisposition != null) {
      addArgs(`-disposition:${outputIndex}`, String(activeDisposition));
    }
  }

  args = [...args];

  return args;
}

export type AllFilesStreamMeta = Record<string, Pick<AllFilesMeta[string], 'streams'>>;

export const getStreamById = ({ allFilesMeta, streamId, path }: {
  allFilesMeta: AllFilesStreamMeta,
  streamId: number,
  path: string,
}) => allFilesMeta?.[path]?.streams.find((s) => s.index === streamId);

export function getMapStreamsArgs({ startIndex = 0, outFormat, allFilesMeta, copyFileStreams, manuallyCopyDisposition, getVideoArgs, needFlac }: {
  startIndex?: number,
  outFormat: string | undefined,
  allFilesMeta: AllFilesStreamMeta,
  copyFileStreams: CopyfileStreams,
  manuallyCopyDisposition?: boolean,
  getVideoArgs?: GetVideoArgsFn,
  needFlac?: boolean,
}) {
  let args: string[] = [];
  let outputIndex = startIndex;

  copyFileStreams.forEach(({ streamIds, path }, fileIndex) => {
    streamIds.forEach((streamId) => {
      const stream = getStreamById({ allFilesMeta, streamId, path });
      invariant(stream != null);

      args = [
        ...args,
        '-map', `${fileIndex}:${streamId}`,
        ...getPerStreamFlags({ stream, outputIndex, outFormat, manuallyCopyDisposition, getVideoArgs, needFlac }),
      ];
      outputIndex += 1;
    });
  });
  return args;
}

export function shouldCopyStreamByDefault(stream: FFprobeStream) {
  // https://www.ffmpeg.org/doxygen/3.2/libavutil_2utils_8c_source.html#l00079
  switch (stream.codec_type) {
    case 'audio':
    case 'attachment':
    case 'video': {
      return true;
    }
    case 'subtitle': {
      return stream.codec_name !== 'dvb_teletext'; // ffmpeg doesn't seem to support this https://github.com/mifi/lossless-cut/issues/1343
    }
    case 'data': {
      // can handle gopro gpmd https://github.com/mifi/lossless-cut/issues/2134
      // no other data tracks are known to be supported (might be added later)
      return stream.codec_name === 'bin_data' && stream.codec_tag_string === 'gpmd';
    }

    default: {
      return false;
    }
  }
}

export const attachedPicDisposition = 'attached_pic';

export function isStreamThumbnail(stream: Pick<FFprobeStream, 'codec_type' | 'disposition'>) {
  return stream?.codec_type === 'video' && stream.disposition?.[attachedPicDisposition] === 1;
}

/** Resolves every stream that is going to be copied to the output. Unknown streams resolve to `undefined`. */
const getCopiedStreams = ({ allFilesMeta, copyFileStreams }: {
  allFilesMeta: AllFilesStreamMeta,
  copyFileStreams: CopyfileStreams,
}) => copyFileStreams.flatMap(({ path, streamIds }) => streamIds.map((streamId) => getStreamById({ allFilesMeta, streamId, path })));

function isCopyingThumbnailStream({ allFilesMeta, copyFileStreams }: {
  allFilesMeta: AllFilesStreamMeta,
  copyFileStreams: CopyfileStreams,
}) {
  return getCopiedStreams({ allFilesMeta, copyFileStreams }).some((stream) => stream != null && isStreamThumbnail(stream));
}

/**
Whether every stream being copied is audio (cover art is allowed, as it is a single keyframe anyway).

Used to decide whether it is safe to pass `-copyinkf` to ffmpeg. When cutting with `-ss` *after* `-i`
(keyframe cut mode off), ffmpeg's stream copy discards packets until it sees one flagged as a keyframe.
Audio packets are normally all keyframes, but some audio-only MP4/M4A files carry a sync sample table
(`stss`) that only flags a packet every few seconds. The cut then starts seconds late (and with `-ss`
before `-i`, seconds early). `-copyinkf` makes ffmpeg keep the leading non-keyframe packets, which is
harmless for audio, but would produce broken frames for video, so we only do it for audio-only exports.
*/
export function isCopyingOnlyAudioStreams({ allFilesMeta, copyFileStreams }: {
  allFilesMeta: AllFilesStreamMeta,
  copyFileStreams: CopyfileStreams,
}) {
  const streams = getCopiedStreams({ allFilesMeta, copyFileStreams });
  return streams.length > 0 && streams.every((stream) => stream != null && (stream.codec_type === 'audio' || isStreamThumbnail(stream)));
}

/**
An attached_pic (cover art) packet has no position on the timeline - the demuxer emits it at
pts 0. When seeking before the input (`-ss` before `-i`), ffmpeg applies the seek offset to it
anyway, dragging it to -(cut from), and it reaches the muxer first. `make_zero` and
`make_non_negative` then derive their file-wide correction from that packet and shift every
other stream back by +(cut from), undoing the rebase to zero that the audio/video already got.
The mov muxer records that as an empty edit, so the muxed duration ends up being the segment's
end time in the source instead of its length (ffprobe hides this, but e.g. VLC reports it).
`auto` doesn't use the attached pic as its reference, so it cuts correctly and keeps the cover art.
See https://github.com/mifi/lossless-cut/issues/3009
*/
export function getEffectiveAvoidNegativeTs({ avoidNegativeTs, allFilesMeta, copyFileStreams }: {
  avoidNegativeTs: AvoidNegativeTs | undefined,
  allFilesMeta: AllFilesStreamMeta,
  copyFileStreams: CopyfileStreams,
}) {
  if (avoidNegativeTs !== 'make_zero' && avoidNegativeTs !== 'make_non_negative') return avoidNegativeTs;
  if (!isCopyingThumbnailStream({ allFilesMeta, copyFileStreams })) return avoidNegativeTs;
  return 'auto';
}

/**
For input formats without AVFMT_SEEK_TO_PTS (e.g. Matroska/WebM), when any stream has B-frames, ffmpeg seeks
3/23s earlier than the input `-ss` (`dts_heuristic` in fftools/ffmpeg_demux.c). With `-ss` before `-i`, a keyframe cut
starting on (or up to ~0.13s after) a keyframe then starts from the *previous* keyframe. Returns how much to add to the
input `-ss` (and pass as `-itsoffset`) to undo that. See https://github.com/mifi/lossless-cut/issues/1216
*/
export function getKeyframeCutSeekCompensation({ formatName, streams, cutFrom }: {
  formatName: string | undefined,
  streams: Pick<FFprobeStream, 'has_b_frames'>[],
  cutFrom: number,
}) {
  const isMatroskaFormat = (formatName ?? '').split(',').some((f) => isMatroska(f));
  const hasBFrames = streams.some((stream) => (stream.has_b_frames ?? 0) > 0);
  if (cutFrom <= 0 || !isMatroskaFormat || !hasBFrames) return 0;
  return 3 / 23 + 0.001;
}

export const getAudioStreams = <T extends Pick<FFprobeStream, 'codec_type'>>(streams: T[]) => streams.filter((stream) => stream.codec_type === 'audio');
export const getRealVideoStreams = <T extends Pick<FFprobeStream, 'codec_type' | 'disposition'>>(streams: T[]) => streams.filter((stream) => stream.codec_type === 'video' && !isStreamThumbnail(stream));
export const getSubtitleStreams = <T extends Pick<FFprobeStream, 'codec_type'>>(streams: T[]) => streams.filter((stream) => stream.codec_type === 'subtitle');
export const isGpsStream = (stream: Pick<FileStream, 'guessedType' | 'codec_type' | 'tags'>) => stream.codec_type === 'subtitle' && (stream.tags?.handler_name === '\u{10}DJI.Subtitle' || stream.guessedType === 'dji-gps-srt');

export function isAudioOnlyCutFromVideo({ allFilesMeta, copyFileStreams }: {
  allFilesMeta: AllFilesStreamMeta,
  copyFileStreams: CopyfileStreams,
}) {
  const inputs = copyFileStreams.filter(({ streamIds }) => streamIds.length > 0);
  if (inputs.length !== 1 || !isCopyingOnlyAudioStreams({ allFilesMeta, copyFileStreams })) return false;
  const { path, streamIds } = inputs[0]!;
  const streams = allFilesMeta[path]?.streams ?? [];
  return getRealVideoStreams(streams).length > 0 && getAudioStreams(streams).some(({ index }) => streamIds.includes(index));
}

export function getAudioCutOptions({ cuttingStart, ssBeforeInput, ...selection }: {
  cuttingStart: boolean,
  ssBeforeInput: boolean,
  allFilesMeta: AllFilesStreamMeta,
  copyFileStreams: CopyfileStreams,
}) {
  if (!cuttingStart) return { args: [] };
  if (!ssBeforeInput) return { args: isCopyingOnlyAudioStreams(selection) ? ['-copyinkf'] : [] };
  if (!isAudioOnlyCutFromVideo(selection)) return { args: [] };

  // An input seek can land on the previous video keyframe even when the video is disabled (#3431).
  // Keep the fast seek but discard earlier audio. Keep non-keyframe audio just like in normal cut.
  const args = ['-copypriorss:a', '0', '-copyinkf:a', '-abort_on', 'empty_output'];
  const hasCover = isCopyingThumbnailStream(selection);
  // The only video here is cover art. A negative timestamp on it can delay all audio in Matroska.
  if (hasCover) args.push('-bsf:v', 'setts=pts=0:dts=0');
  return {
    args,
    // A cover alone counts as non-empty. Requiring every stream to have packets would reject
    // valid audio if another track ends early, so check for audio separately in this case.
    checkForAudio: hasCover,
  };
}

// videoTracks/audioTracks seems to be 1-indexed, while ffmpeg is 0-indexes
const getHtml5TrackId = (ffmpegTrackIndex: number) => String(ffmpegTrackIndex + 1);

const getHtml5VideoTracks = (video: ChromiumHTMLVideoElement) => [...(video.videoTracks ?? [])];
const getHtml5AudioTracks = (audio: ChromiumHTMLAudioElement) => [...(audio.audioTracks ?? [])];

const getVideoTrackForStreamIndex = (video: ChromiumHTMLVideoElement, index: number) => getHtml5VideoTracks(video).find((videoTrack) => videoTrack.id === getHtml5TrackId(index));
const getAudioTrackForStreamIndex = (audio: ChromiumHTMLAudioElement, index: number) => getHtml5AudioTracks(audio).find((audioTrack) => audioTrack.id === getHtml5TrackId(index));

// although not technically correct, if video and audio index is null, assume that we can play
// the user can select an audio/video track if they want ffmpeg assisted playback
export const canHtml5PlayerPlayStreams = (videoEl: ChromiumHTMLVideoElement, videoIndex: number | undefined, audioIndex: number | undefined) => (
  (videoIndex == null || getVideoTrackForStreamIndex(videoEl, videoIndex) != null)
  && (audioIndex == null || getAudioTrackForStreamIndex(videoEl, audioIndex) != null)
);

function resetVideoTrack(video: ChromiumHTMLVideoElement) {
  console.log('Resetting video track');
  getHtml5VideoTracks(video).forEach((track, index) => {
    // eslint-disable-next-line no-param-reassign
    track.selected = index === 0;
  });
}

function resetAudioTrack(video: ChromiumHTMLVideoElement) {
  console.log('Resetting audio track');
  getHtml5AudioTracks(video).forEach((track, index) => {
    // eslint-disable-next-line no-param-reassign
    track.enabled = index === 0;
  });
}

// https://github.com/mifi/lossless-cut/issues/256
export function enableVideoTrack(video: ChromiumHTMLVideoElement, index: number | undefined) {
  // Same as in enableAudioTrack: if the native player has no track for this stream, FFmpeg-assisted playback is used.
  // Deselecting all native video tracks would then make Chromium end playback if no audio track is enabled (observed in Chromium).
  if (index != null && getVideoTrackForStreamIndex(video, index) == null) return;

  if (index == null) {
    resetVideoTrack(video);
    return;
  }
  console.log('Enabling video track', index);
  getHtml5VideoTracks(video).forEach((track) => {
    // eslint-disable-next-line no-param-reassign
    track.selected = track.id === getHtml5TrackId(index);
  });
}

export function enableAudioTrack(video: ChromiumHTMLVideoElement, index: number | undefined) {
  // FFmpeg-assisted playback may use an audio-only dummy as the timeline clock.
  // Source stream indexes need not exist in that file. Disabling its only track
  // makes Chromium end playback, so leave native tracks alone in that case.
  if (index != null && getAudioTrackForStreamIndex(video, index) == null) return;

  if (index == null) {
    resetAudioTrack(video);
    return;
  }
  console.log('Enabling audio track', index);
  getHtml5AudioTracks(video).forEach((track) => {
    // eslint-disable-next-line no-param-reassign
    track.enabled = track.id === getHtml5TrackId(index);
  });
}

export function getStreamIdsToCopy({ streams, includeAllStreams }: { streams: LiteFFprobeStream[], includeAllStreams: boolean }) {
  if (includeAllStreams) {
    return {
      streamIdsToCopy: streams.map((stream) => stream.index),
      excludedStreamIds: [],
    };
  }

  // If preserveMetadataOnMerge option is enabled, we MUST explicitly map all streams even if includeAllStreams=false.
  // We cannot use the ffmpeg's automatic stream selection or else ffmpeg might use the metadata source input (index 1)
  // instead of the concat input (index 0)
  // https://ffmpeg.org/ffmpeg.html#Automatic-stream-selection
  const streamIdsToCopy: number[] = [];
  // TODO try to mimic ffmpeg default mapping https://ffmpeg.org/ffmpeg.html#Automatic-stream-selection
  const videoStreams = getRealVideoStreams(streams);
  const audioStreams = getAudioStreams(streams);
  const subtitleStreams = getSubtitleStreams(streams);
  if (videoStreams.length > 0) streamIdsToCopy.push(videoStreams[0]!.index);
  if (audioStreams.length > 0) streamIdsToCopy.push(audioStreams[0]!.index);
  if (subtitleStreams.length > 0) streamIdsToCopy.push(subtitleStreams[0]!.index);

  const excludedStreamIds = streams.filter((s) => !streamIdsToCopy.includes(s.index)).map((s) => s.index);
  return { streamIdsToCopy, excludedStreamIds };
}

// this is just a rough check, could be improved
// todo check more accurately based on actual video stream
// https://github.com/StaZhu/enable-chromium-hevc-hardware-decoding#how-to-verify-certain-profile-or-resolution-is-supported
// https://github.com/mifi/lossless-cut/issues/88#issuecomment-1363828563
export async function doesPlayerSupportHevcPlayback() {
  const { supported } = await navigator.mediaCapabilities.decodingInfo({
    type: 'file',
    video: {
      contentType: 'video/mp4; codecs="hev1.1.6.L93.B0"', // Main
      width: 1920,
      height: 1080,
      bitrate: 10000,
      framerate: 30,
    },
  });
  return supported;
}

// With some codecs, the player will not give a playback error, but instead only play audio,
// so we will detect these codecs and convert to dummy
// "properly handle" here means either play it back or give a playback error if the video codec is not supported
// todo maybe improve https://github.com/mifi/lossless-cut/issues/88#issuecomment-1363828563
export function willPlayerProperlyHandleVideo({ streams, hevcPlaybackSupported, isMasBuild }: {
  streams: FFprobeStream[],
  hevcPlaybackSupported: boolean,
  isMasBuild: boolean,
}) {
  const realVideoStreams = getRealVideoStreams(streams);
  // If audio-only format, assume all is OK
  if (realVideoStreams.length === 0) return true;

  // https://github.com/mifi/lossless-cut/issues/2562
  // https://github.com/mifi/lossless-cut/issues/2548
  // https://github.com/electron/electron/issues/47947
  if (isMasBuild && realVideoStreams.some((s) => s.color_space != null && ['bt2020nc', 'bt2020_ncl', 'bt2020c', 'bt2020_cl'].includes(s.color_space) && s.color_primaries === 'bt2020')) {
    return false;
  }

  // If we have at least one video that is NOT of the unsupported formats, assume the player will be able to play it natively
  // But cover art / thumbnail streams don't count e.g. hevc with a png stream (disposition.attached_pic=1)
  // https://github.com/mifi/lossless-cut/issues/595
  // https://github.com/mifi/lossless-cut/issues/975
  // https://github.com/mifi/lossless-cut/issues/1407
  // https://github.com/mifi/lossless-cut/issues/1505 https://samples.ffmpeg.org/archive/video/mjpeg/mov+mjpeg+pcm_u8++MPlayerRC1PlaybackCrash_david@pastornet.net.au.mov
  // https://github.com/mifi/lossless-cut/issues/2110
  const chromiumSilentlyFailCodecs = ['prores', 'mpeg4', 'mpeg2video', 'tscc2', 'dvvideo', 'mjpeg', 'ffv1'];
  if (!hevcPlaybackSupported) chromiumSilentlyFailCodecs.push('hevc');
  return realVideoStreams.some((stream) => !chromiumSilentlyFailCodecs.includes(stream.codec_name));
}

export function isAudioDefinitelyNotSupported(streams: FFprobeStream[]) {
  const audioStreams = getAudioStreams(streams);
  if (audioStreams.length === 0) return false;
  // TODO this could be improved
  return audioStreams.every((stream) => ['ac3', 'eac3', 'dts'].includes(stream.codec_name));
}

export function getVideoTimebase(videoStream: Pick<FFprobeStream, 'time_base'>) {
  const timebaseMatch = videoStream.time_base?.split('/');
  if (timebaseMatch) {
    const timebaseParsed = parseInt(timebaseMatch[1]!, 10);
    if (!Number.isNaN(timebaseParsed)) return timebaseParsed;
  }
  return undefined;
}
