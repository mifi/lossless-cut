import { useState, useRef, useEffect, useCallback } from 'react';
import sortBy from 'lodash/sortBy';
import invariant from 'tiny-invariant';

import { renderWaveformPng } from '../ffmpeg';
import { safeCreateBlob } from '../util';
import type { OverviewWaveform, WaveformSlice } from '../types';
import type { FFprobeStream } from '../../../common/ffprobe';


const maxWaveforms = 100;
// const maxWaveforms = 3; // testing

const color = '#ffffff';

export default ({ filePath, relevantTime, fileDuration, waveformEnabled, audioStream, ffmpegExtractWindow }: {
  filePath: string | undefined,
  relevantTime: number,
  fileDuration: number | undefined,
  waveformEnabled: boolean,
  audioStream: FFprobeStream | undefined,
  ffmpegExtractWindow: number,
}) => {
  const [waveforms, setWaveforms] = useState<WaveformSlice[]>([]);
  const [overviewWaveform, setOverviewWaveform] = useState<OverviewWaveform>();
  const waveformsRef = useRef<WaveformSlice[]>(undefined);

  useEffect(() => {
    waveformsRef.current = waveforms;
  }, [waveforms]);

  useEffect(() => {
    waveformsRef.current = [];
    setWaveforms([]);
    setOverviewWaveform(undefined);
  }, [filePath, audioStream, setWaveforms]);

  const waveformStartTime = Math.floor(relevantTime / ffmpegExtractWindow) * ffmpegExtractWindow;

  const waveformStartTimeRef = useRef(waveformStartTime);

  useEffect(() => {
    waveformStartTimeRef.current = waveformStartTime;
  }, [waveformStartTime]);

  useEffect(() => {
    let aborted = false;

    (async () => {
      if (!filePath || fileDuration == null || !audioStream || !waveformEnabled) {
        return;
      }

      // eslint-disable-next-line no-unmodified-loop-condition -- set by the effect cleanup
      while (!aborted) {
        const times = [
          waveformStartTimeRef.current,
          waveformStartTimeRef.current + ffmpegExtractWindow,
          waveformStartTimeRef.current - ffmpegExtractWindow,
        ];

        for (const time of times) {
          const safeExtractDuration = Math.min(time + ffmpegExtractWindow, fileDuration) - time;

          const alreadyHaveWaveformAtTime = (waveformsRef.current ?? []).some((waveform) => waveform.from === time);
          if (!alreadyHaveWaveformAtTime && time >= 0 && time < fileDuration) {
            try {
              const promise = renderWaveformPng({ filePath, start: time, duration: safeExtractDuration, color, streamIndex: audioStream.index, timeout: 10000 });

              setWaveforms((currentWaveforms) => {
                const waveformsByCreatedAt = sortBy(currentWaveforms, 'createdAt');
                return [
                  // If too many waveforms, cleanup old
                  ...(currentWaveforms.length >= maxWaveforms ? waveformsByCreatedAt.slice(1) : waveformsByCreatedAt),
                  // Add new waveform
                  {
                    from: time,
                    to: time + safeExtractDuration,
                    duration: safeExtractDuration,
                    createdAt: new Date(),
                  },
                ];
              });

              const { buffer } = await promise;

              if (aborted) {
                // remove unfinished waveform
                setWaveforms((currentWaveforms) => currentWaveforms.filter((w) => w.from !== time));
                return;
              }

              setWaveforms((currentWaveforms) => currentWaveforms.map((w) => (
                w.from === time ? {
                  ...w,
                  url: URL.createObjectURL(safeCreateBlob(buffer, { type: 'image/png' })),
                } : w
              )));
            } catch (err) {
              console.error('Failed to render waveform', err);
              setWaveforms((currentWaveforms) => currentWaveforms.map((w) => (
                w.from === time ? {
                  ...w,
                  failed: true,
                } : w
              )));
            }
          }
        }

        // could be problematic if we spawn ffmpeg processes too often, so throttle it
        // eslint-disable-next-line @eslint-react/web-api-no-leaked-timeout -- TODO fix (new rule in @mifi/lint-config)
        await new Promise((resolve) => { setTimeout(resolve, 100); });
      }
    })();

    return () => {
      aborted = true;
    };
  }, [audioStream, ffmpegExtractWindow, fileDuration, filePath, waveformEnabled]);

  const lastWaveformsRef = useRef<WaveformSlice[]>([]);
  useEffect(() => {
    const removedWaveforms = lastWaveformsRef.current.filter((wf) => !waveforms.includes(wf));
    // Cleanup old
    // if (removedWaveforms.length > 0) console.log('cleanup waveforms', removedWaveforms.length);
    removedWaveforms.forEach((waveform) => {
      if (waveform.url != null) {
        console.log('Cleanup waveform', waveform.from, waveform.to);
        URL.revokeObjectURL(waveform.url);
      }
    });
    lastWaveformsRef.current = waveforms;
  }, [waveforms]);

  const renderOverviewWaveform = useCallback(async () => {
    invariant(filePath != null);
    invariant(audioStream != null);

    // todo allow actual abort
    const promise = renderWaveformPng({ filePath, color, streamIndex: audioStream.index, resample: 10000 });

    const { buffer } = await promise;

    setOverviewWaveform({
      createdAt: new Date(),
      url: URL.createObjectURL(safeCreateBlob(buffer, { type: 'image/png' })),
    });
  }, [audioStream, filePath]);

  useEffect(() => () => {
    if (overviewWaveform?.url != null) {
      console.log('Cleanup overview waveform');
      URL.revokeObjectURL(overviewWaveform.url);
    }
  }, [overviewWaveform]);

  useEffect(() => () => setWaveforms([]), [setWaveforms]);

  return { overviewWaveform, waveforms, renderOverviewWaveform };
};
