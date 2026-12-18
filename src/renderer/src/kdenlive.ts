import { XMLParser } from 'fast-xml-parser';
import i18n from 'i18next';
import invariant from 'tiny-invariant';
import sortBy from 'lodash/sortBy';

import type { SegmentBase } from './types';
import { UserFacingError } from '../errors';


interface XmlElement {
  name: string,
  attributes: Record<string, string | undefined>,
  children: XmlElement[],
  text: string,
}

interface Clip {
  // position on the timeline, in frames
  position: number,
  // in and out points in the source file, in frames. Both are inclusive
  inFrame: number,
  outFrame: number,
  source: string,
  isVideo: boolean,
}

const attributesKey = ':@';
const textKey = '#text';

function mapXmlNode(node: Record<string, unknown>): XmlElement {
  const name = Object.keys(node).find((key) => key !== attributesKey)!;
  const value = node[name];
  const childNodes = Array.isArray(value) ? value as Record<string, unknown>[] : [];
  return {
    name,
    attributes: (node[attributesKey] ?? {}) as Record<string, string>,
    children: childNodes.filter((child) => !(textKey in child)).map((child) => mapXmlNode(child)),
    text: childNodes.map((child) => (typeof child[textKey] === 'string' ? child[textKey] : '')).join(''),
  };
}

function parseXml(xmlStr: string) {
  const parser = new XMLParser({
    // entries and blanks are siblings in a playlist, and their order is what decides where each clip is on the timeline
    preserveOrder: true,
    ignoreAttributes: false,
    attributeNamePrefix: '',
    parseTagValue: false,
    // projects can embed whole escaped documents (e.g. titles). We don't need to decode them
    processEntities: false,
  });
  return (parser.parse(xmlStr) as Record<string, unknown>[]).map((node) => mapXmlNode(node));
}

// Frame number, or a clock value like "00:01:02.345".
// This needs to be the same calculation as MLT does, or else we are off by one frame for rates like 29.97:
// https://github.com/mltframework/mlt/blob/v7.32.0/src/framework/mlt_property.c (time_clock_to_frames)
function parseFrames(str: string, fps: number) {
  if (/^\d+$/.test(str)) return parseInt(str, 10);

  // projects made by older versions may have comma as decimal separator
  const match = /^(\d+):(\d+):(\d+(?:[,.]\d+)?)$/.exec(str);
  invariant(match, `Invalid time: ${str}`);
  const hours = parseInt(match[1]!, 10);
  const minutes = parseInt(match[2]!, 10);
  const seconds = parseFloat(match[3]!.replace(',', '.'));
  return Math.floor(fps * hours * 3600) + Math.floor(fps * minutes * 60) + Math.round(fps * seconds);
}

// Kdenlive projects are MLT XML: https://github.com/KDE/kdenlive/blob/master/dev-docs/fileformat.md
// The last tractor is the timeline (or since Kdenlive 23.04 a wrapper around the open sequence).
// It consists of tracks, which through more tractors lead to playlists that contain the clips.
// Only the cuts are imported (not effects, transitions, titles etc).
export default function parseKdenlive(xmlStr: string): SegmentBase[] {
  const mlt = parseXml(xmlStr).find(({ name }) => name === 'mlt');
  if (!mlt) throw new Error('Root element <mlt> not found in file');

  const profile = mlt.children.find(({ name }) => name === 'profile');
  const fps = parseInt(profile?.attributes['frame_rate_num'] ?? '', 10) / parseInt(profile?.attributes['frame_rate_den'] ?? '', 10);
  invariant(Number.isFinite(fps) && fps > 0, 'Invalid or missing frame rate');

  const elementsById = new Map(mlt.children.flatMap((element) => (element.attributes['id'] != null ? [[element.attributes['id'], element]] : [])));

  const getProperty = (element: XmlElement, propertyName: string) => element.children.find(({ name, attributes }) => name === 'property' && attributes['name'] === propertyName)?.text;

  // returns undefined if it's not a clip that we can import
  function getClipSource(producer: XmlElement) {
    const service = getProperty(producer, 'mlt_service') ?? '';

    // a sequence inside of the sequence, or another project used as a clip
    if (producer.name === 'tractor' || producer.name === 'playlist' || service.startsWith('xml')) {
      throw new UserFacingError(i18n.t('Kdenlive projects with nested sequences are not supported'));
    }

    // "framebuffer" was used for speed changes by old versions
    const hasTimeRemap = producer.children.some((child) => child.name === 'link' && getProperty(child, 'mlt_service') === 'timeremap');
    if (service === 'timewarp' || service === 'framebuffer' || hasTimeRemap) {
      throw new UserFacingError(i18n.t('Kdenlive projects with clips that have a changed speed are not supported'));
    }

    // e.g. titles, colors and images
    if (!service.startsWith('avformat')) return undefined;

    // disabled clip
    if (getProperty(producer, 'set.test_image') === '1' && getProperty(producer, 'set.test_audio') === '1') return undefined;

    // when using proxy clips, "resource" is the path of the proxy
    return getProperty(producer, 'kdenlive:originalurl') || getProperty(producer, 'resource');
  }

  function getPlaylistClips(playlist: XmlElement, isVideo: boolean) {
    const clips: Clip[] = [];
    let position = 0;

    for (const { name, attributes } of playlist.children) {
      if (name === 'blank') {
        invariant(attributes['length'] != null, 'Blank has no length');
        position += parseFrames(attributes['length'], fps);
      } else if (name === 'entry') {
        const producer = elementsById.get(attributes['producer'] ?? '');
        invariant(producer != null, `Producer not found: ${attributes['producer']}`);

        // without in/out the whole producer is used
        const inFrame = parseFrames(attributes['in'] ?? producer.attributes['in'] ?? '0', fps);
        const outStr = attributes['out'] ?? producer.attributes['out'];
        invariant(outStr != null, 'Clip has no out point');
        const outFrame = parseFrames(outStr, fps);

        const source = getClipSource(producer);
        if (source != null) clips.push({ position, inFrame, outFrame, source, isVideo });

        position += outFrame - inFrame + 1;
      }
    }

    return clips;
  }

  function getClips(id: string | undefined, { hideVideo, hideAudio, ancestorIds }: { hideVideo: boolean, hideAudio: boolean, ancestorIds: string[] }): Clip[] {
    const element = elementsById.get(id ?? '');
    invariant(id != null && element != null, `Track not found: ${id}`);
    invariant(!ancestorIds.includes(id), `Circular reference: ${id}`);

    if (element.name === 'playlist') {
      if (hideVideo && hideAudio) return [];
      return getPlaylistClips(element, !hideVideo);
    }

    // old MLT versions wrap the tracks in a <multitrack>
    return element.children.flatMap((child) => (child.name === 'multitrack' ? child.children : [child]))
      .filter(({ name }) => name === 'track')
      .flatMap(({ attributes: { producer, hide } }) => getClips(producer, {
        hideVideo: hideVideo || hide === 'video' || hide === 'both',
        hideAudio: hideAudio || hide === 'audio' || hide === 'both',
        ancestorIds: [...ancestorIds, id],
      }));
  }

  const timeline = mlt.children.findLast(({ name }) => name === 'tractor');
  if (!timeline) throw new Error('No <tractor> element found');

  const allClips = getClips(timeline.attributes['id'], { hideVideo: false, hideAudio: false, ancestorIds: [] });

  // A clip with both video and audio is on two tracks, with the same cuts, so use only one of them
  const videoClips = allClips.filter(({ isVideo }) => isVideo);
  const clips = videoClips.length > 0 ? videoClips : allClips;

  if (clips.length === 0) throw new UserFacingError(i18n.t('No clips found in the Kdenlive project'));
  if (new Set(clips.map(({ source }) => source)).size > 1) {
    throw new UserFacingError(i18n.t('Kdenlive projects with clips from more than one file are not supported'));
  }

  return sortBy(clips, ({ position }) => position).map(({ inFrame, outFrame }) => ({
    start: inFrame / fps,
    end: (outFrame + 1) / fps,
  }));
}
