import { dataUriToBuffer } from 'data-uri-to-buffer';
import pMap from 'p-map';
import { useCallback } from 'react';

import { getSuffixedOutPath, getOutDir, transferTimestamps, getSuffixedFileName, getOutPath, escapeRegExp, fsOperationWithRetry, assertFileExists } from '../util';
import { getNumDigits, isDurationValid } from '../segments';

import { showRefuseToOverwrite } from '../dialogs';
import * as ffmpeg from '../ffmpeg';
import type { FormatTimecode } from '../types';
import type { CaptureFormat } from '../../../common/types';

const mime = window.require('mime-types');
const { rename, readdir, writeFile } = window.require('node:fs/promises');


function getFrameFromVideo(video: HTMLVideoElement, format: CaptureFormat, quality: number) {
  const canvas = document.createElement('canvas');
  canvas.width = video.videoWidth;
  canvas.height = video.videoHeight;

  canvas.getContext('2d')!.drawImage(video, 0, 0);

  const dataUri = canvas.toDataURL(`image/${format}`, quality);

  return dataUriToBuffer(dataUri);
}

export default ({ appendFfmpegCommandLog, formatTimecode, treatInputFileModifiedTimeAsStart, treatOutputFileModifiedTimeAsStart, fileDuration, enableOverwriteOutput }: {
  appendFfmpegCommandLog: (args: string[]) => void,
  formatTimecode: FormatTimecode,
  treatInputFileModifiedTimeAsStart: boolean,
  treatOutputFileModifiedTimeAsStart: boolean | undefined | null,
  fileDuration: number | undefined,
  enableOverwriteOutput: boolean,
}) => {
  const ensureCanWriteFrame = useCallback(async (outPath: string) => {
    if (enableOverwriteOutput || !(await mainApi.pathExists(outPath))) return true;
    await showRefuseToOverwrite();
    return false;
  }, [enableOverwriteOutput]);

  const captureFramesRange = useCallback(async ({ customOutDir, filePath, fps, fromTime, toTime, estimatedMaxNumFiles, captureFormat, quality, filter, onProgress, outputTimestamps }: {
    customOutDir: string | undefined,
    filePath: string,
    fps: number,
    fromTime: number,
    toTime: number | undefined,
    estimatedMaxNumFiles: number,
    captureFormat: CaptureFormat,
    quality: number,
    filter?: string | undefined,
    onProgress: (a: number) => void,
    outputTimestamps: boolean,
  }) => {
    // fail fast with a helpful message if the source file has been moved/deleted since it was opened
    await assertFileExists(filePath);

    const getSuffix = (prefix: string) => `${prefix}.${captureFormat}`;

    if (!outputTimestamps) {
      const numDigits = getNumDigits(estimatedMaxNumFiles);
      const outPathTemplate = getSuffixedOutPath({ customOutDir, filePath, nameSuffix: getSuffix(`%0${numDigits}d`) });
      const firstFileOutPath = getSuffixedOutPath({ customOutDir, filePath, nameSuffix: getSuffix('1'.padStart(numDigits, '0')) }); // mimic ffmpeg output

      const args = await ffmpeg.captureFrames({ from: fromTime, to: toTime, videoPath: filePath, outPathTemplate, captureFormat, quality, filter, onProgress });
      appendFfmpegCommandLog(args);

      return firstFileOutPath;
    }

    // capture frames with timestamps
    // see https://github.com/mifi/lossless-cut/issues/1139

    const tmpSuffix = 'llc-tmp-frame-capture-';
    const outPathTemplate = getSuffixedOutPath({ customOutDir, filePath, nameSuffix: getSuffix(`${tmpSuffix}%d`) });
    const args = await ffmpeg.captureFrames({ from: fromTime, to: toTime, videoPath: filePath, outPathTemplate, captureFormat, quality, filter, framePts: true, onProgress });
    appendFfmpegCommandLog(args);

    const outDir = getOutDir(customOutDir, filePath);
    const files = await readdir(outDir);

    const matches = files.flatMap((fileName) => {
      const escapedRegexp = escapeRegExp(getSuffixedFileName(filePath, tmpSuffix));
      const regexp = `^${escapedRegexp}(\\d+)`;
      const match = new RegExp(regexp).exec(fileName);
      if (!match) return [];
      const frameNum = parseInt(match[1]!, 10);
      if (Number.isNaN(frameNum) || frameNum < 0) return [];
      return [{ fileName, frameNum }];
    });

    console.log('Renaming temp files...');
    const outPaths = await pMap(matches, async ({ fileName, frameNum }) => {
      const duration = formatTimecode({ seconds: fromTime + (frameNum / fps), fileNameFriendly: true });
      const renameFromPath = getOutPath({ customOutDir, filePath, fileName });
      const renameToPath = getOutPath({ customOutDir, filePath, fileName: getSuffixedFileName(filePath, getSuffix(duration)) });
      await fsOperationWithRetry(async () => rename(renameFromPath, renameToPath));
      return renameToPath;
    }, { concurrency: 1 });

    return outPaths[0];
  }, [appendFfmpegCommandLog, formatTimecode]);

  const captureFrameFromFfmpeg = useCallback(async ({ customOutDir, filePath, time, captureFormat, quality }: {
    customOutDir?: string | undefined,
    filePath: string,
    time: number,
    captureFormat: CaptureFormat,
    quality: number,
  }) => {
    await assertFileExists(filePath);

    const timecode = formatTimecode({ seconds: time, fileNameFriendly: true });
    const nameSuffix = `${timecode}.${captureFormat}`;
    const outPath = getSuffixedOutPath({ customOutDir, filePath, nameSuffix });
    if (!(await ensureCanWriteFrame(outPath))) return undefined;
    const args = await ffmpeg.captureFrameToFile({ timestamp: time, videoPath: filePath, outPath, quality, captureFormat });
    appendFfmpegCommandLog(args);

    await transferTimestamps({ inPath: filePath, outPath, cutFrom: time, cutTo: time, duration: isDurationValid(fileDuration) ? fileDuration : undefined, treatInputFileModifiedTimeAsStart, treatOutputFileModifiedTimeAsStart });
    return outPath;
  }, [appendFfmpegCommandLog, ensureCanWriteFrame, fileDuration, formatTimecode, treatInputFileModifiedTimeAsStart, treatOutputFileModifiedTimeAsStart]);

  const captureFrameFromTag = useCallback(async ({ customOutDir, filePath, time, captureFormat, quality, video }: {
    customOutDir?: string | undefined,
    filePath: string,
    time: number,
    captureFormat: CaptureFormat,
    quality: number,
    video: HTMLVideoElement,
  }) => {
    const dataUri = getFrameFromVideo(video, captureFormat, quality);

    const ext = mime.extension(dataUri.type);
    const timecode = formatTimecode({ seconds: time, fileNameFriendly: true });

    const outPath = getSuffixedOutPath({ customOutDir, filePath, nameSuffix: `${timecode}.${ext}` });
    if (!(await ensureCanWriteFrame(outPath))) return undefined;
    // eslint-disable-next-line unicorn-js/no-unsafe-buffer-conversion -- TODO fix (new rule in @mifi/lint-config)
    await writeFile(outPath, new Uint8Array(dataUri.buffer));

    await transferTimestamps({ inPath: filePath, outPath, cutFrom: time, cutTo: time, duration: isDurationValid(fileDuration) ? fileDuration : undefined, treatInputFileModifiedTimeAsStart, treatOutputFileModifiedTimeAsStart });
    return outPath;
  }, [ensureCanWriteFrame, fileDuration, formatTimecode, treatInputFileModifiedTimeAsStart, treatOutputFileModifiedTimeAsStart]);

  const captureFrameToClipboard = useCallback(async ({ filePath, time, quality }: {
    filePath: string,
    time: number,
    quality: number,
  }) => ffmpeg.captureFrameToClipboard({ timestamp: time, videoPath: filePath, quality }), []);

  return {
    captureFramesRange,
    captureFrameFromFfmpeg,
    captureFrameFromTag,
    captureFrameToClipboard,
  };
};
