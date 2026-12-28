import { useState, useCallback, useRef, useEffect, useMemo } from 'react';
import sortBy from 'lodash/sortBy';
import useDebounceOld from 'react-use/lib/useDebounce'; // Want to phase out this
import { useTranslation } from 'react-i18next';

import type { Frame } from '../ffmpeg';
// eslint-disable-next-line unicorn-js/consistent-compound-words -- TODO fix (new rule in @mifi/lint-config)
import { readFramesAroundTime, findNearestKeyFrameTime as ffmpegFindNearestKeyFrameTime, readFrames, getIntervalAroundTime } from '../ffmpeg';
import { findKeyframeSeekTime as findKeyframeSeekTimeInLoadedIntervals, mergeTimeIntervals } from '../util/frames';
import type { TimeInterval } from '../util/frames';
import type { FFprobeStream } from '../../../common/ffprobe';
import { getFrameCountRaw } from '../edlFormats';
import type { HandleError } from '../contexts';


const toObj = (map: Frame[]) => Object.fromEntries(map.map((frame) => [frame.time, frame]));

function useKeyframes({ keyframesEnabled, filePath, commandedTime, videoStream, detectedFps, ffmpegExtractWindow, maxKeyframes, currentCutSegOrWholeTimeline, setWorking, setMaxKeyframes, handleError }: {
  keyframesEnabled: boolean,
  filePath: string | undefined,
  commandedTime: number,
  videoStream: FFprobeStream | undefined,
  detectedFps: number | undefined,
  ffmpegExtractWindow: number,
  maxKeyframes: number,
  currentCutSegOrWholeTimeline: { start: number, end: number },
  setWorking: (w: { text: string, abortController?: AbortController } | undefined) => void,
  setMaxKeyframes: (max: number) => void,
  handleError: HandleError,
}) {
  const { t } = useTranslation();

  // eslint-disable-next-line @eslint-react/naming-convention-ref-name -- TODO fix (new rule in @mifi/lint-config)
  const readingKeyframesPromise = useRef<Promise<unknown>>(undefined);
  const [neighbouringKeyFramesMap, setNeighbouringKeyFrames] = useState<Record<string, Frame>>({});
  const [loadedKeyframeIntervals, setLoadedKeyframeIntervals] = useState<TimeInterval[]>([]);
  // eslint-disable-next-line @eslint-react/naming-convention-ref-name -- TODO fix (new rule in @mifi/lint-config)
  const hasLoadedAllKeyframesRef = useRef(false);
  // eslint-disable-next-line @eslint-react/naming-convention-ref-name -- TODO fix (new rule in @mifi/lint-config)
  const neighbouringKeyFramesCountRef = useRef(0);

  const neighbouringKeyFrames = useMemo(() => Object.values(neighbouringKeyFramesMap), [neighbouringKeyFramesMap]);

  const keyframeByNumber = useMemo(() => {
    const map: Record<number, Frame> = {};
    if (detectedFps != null) {
      neighbouringKeyFrames.forEach((frame) => {
        map[getFrameCountRaw(detectedFps, frame.time)!] = frame;
      });
    }
    return map;
  }, [detectedFps, neighbouringKeyFrames]);

  useEffect(() => {
    neighbouringKeyFramesCountRef.current = Object.keys(neighbouringKeyFramesMap).length;
  }, [neighbouringKeyFramesMap]);

  // eslint-disable-next-line unicorn-js/consistent-compound-words -- TODO fix (new rule in @mifi/lint-config)
  const findNearestKeyFrameTime = useCallback(({ time, direction }: { time: number, direction: number }) => ffmpegFindNearestKeyFrameTime({ frames: neighbouringKeyFrames, time, direction }), [neighbouringKeyFrames]);

  // Like findNearestKeyFrameTime, but for seeking: never jump over a region whose keyframes
  // have not been loaded yet, because the nearest loaded keyframe may be far away (e.g. from
  // a previously visited part of the file), skipping all keyframes in between. See #1311.
  // Once the window around the cursor has been loaded, seeking can continue.
  const findKeyframeSeekTime = useCallback(({ time, direction }: { time: number, direction: number }) => {
    if (hasLoadedAllKeyframesRef.current) return ffmpegFindNearestKeyFrameTime({ frames: neighbouringKeyFrames, time, direction });
    return findKeyframeSeekTimeInLoadedIntervals({ keyframeTimes: neighbouringKeyFrames.map((frame) => frame.time), time, direction, loadedIntervals: loadedKeyframeIntervals });
  }, [loadedKeyframeIntervals, neighbouringKeyFrames]);

  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => {
    setNeighbouringKeyFrames({});
    setLoadedKeyframeIntervals([]);
    hasLoadedAllKeyframesRef.current = false;
  }, [filePath, videoStream]);

  // Used to discard keyframes read from a file (or stream) that is no longer the current one.
  // Note: react-use's useDebounce ignores the callback's return value, so we cannot use a cleanup function for this
  // eslint-disable-next-line @eslint-react/naming-convention-ref-name -- TODO fix (new rule in @mifi/lint-config)
  const currentFileRef = useRef({ filePath, videoStream });
  useEffect(() => {
    currentFileRef.current = { filePath, videoStream };
  }, [filePath, videoStream]);

  useDebounceOld(() => {
    (async () => {
      // See getIntervalAroundTime
      // We still want to calculate keyframes even if not shouldShowKeyframes because maybe we want to be able to step to the closest keyframe
      const shouldRun = keyframesEnabled && filePath != null && videoStream && commandedTime != null && !readingKeyframesPromise.current;
      if (!shouldRun) return;

      try {
        const promise = readFramesAroundTime({ filePath, aroundTime: commandedTime, streamIndex: videoStream.index, window: ffmpegExtractWindow });
        readingKeyframesPromise.current = promise;
        const newFrames = await promise;
        if (currentFileRef.current.filePath !== filePath || currentFileRef.current.videoStream !== videoStream) return;
        const newKeyFrames = newFrames.filter((frame) => frame.keyframe);
        // console.log(newFrames);
        const { from, to } = getIntervalAroundTime(commandedTime, ffmpegExtractWindow);
        // ffprobe may also return the keyframe just before `from`, so widen the interval to cover the keyframes actually read
        const loadedInterval = {
          from: Math.min(from, ...newKeyFrames.map((frame) => frame.time)),
          to: Math.max(to, ...newKeyFrames.map((frame) => frame.time)),
        };
        // When old keyframes are evicted below, previously loaded intervals may no longer be fully known, so start over from this window
        const willEvictKeyframes = neighbouringKeyFramesCountRef.current >= maxKeyframes && !hasLoadedAllKeyframesRef.current;
        setNeighbouringKeyFrames((existingKeyFramesMap) => {
          let existingFrames = Object.values(existingKeyFramesMap);
          if (existingFrames.length >= maxKeyframes) {
            existingFrames = sortBy(existingFrames, 'createdAt').slice(newKeyFrames.length);
          }
          return {
            ...toObj(existingFrames),
            ...toObj(newKeyFrames),
          };
        });
        setLoadedKeyframeIntervals((existingIntervals) => (willEvictKeyframes ? [loadedInterval] : mergeTimeIntervals([...existingIntervals, loadedInterval])));
      } catch (err) {
        console.error('Failed to read keyframes', err);
      } finally {
        readingKeyframesPromise.current = undefined;
      }
    })();
    // NOTE: you have to manually pass dependencies here, eslint doesn't recognize it
  }, 500, [keyframesEnabled, filePath, commandedTime, videoStream, ffmpegExtractWindow, maxKeyframes]);

  const readAllKeyframes = useCallback(async () => {
    const { start, end } = currentCutSegOrWholeTimeline;

    if (!filePath || !videoStream) return;
    try {
      setWorking({ text: t('Reading all keyframes') });
      const newFrames = await readFrames({ filePath, from: start, to: end, streamIndex: videoStream.index });
      const newKeyFrames = newFrames.filter((frame) => frame.keyframe);
      setNeighbouringKeyFrames(toObj(newKeyFrames));
      setLoadedKeyframeIntervals([{ from: start, to: end }]);
      hasLoadedAllKeyframesRef.current = true;
      setMaxKeyframes(newKeyFrames.length);
    } catch (err) {
      handleError({ err });
    } finally {
      setWorking(undefined);
    }
  }, [currentCutSegOrWholeTimeline, filePath, handleError, setMaxKeyframes, setWorking, t, videoStream]);


  return {
    neighbouringKeyFrames, findNearestKeyFrameTime, findKeyframeSeekTime, keyframeByNumber, readAllKeyframes,
  };
}

export type FindNearestKeyframeTime = ReturnType<typeof useKeyframes>['findNearestKeyFrameTime'];

export default useKeyframes;
