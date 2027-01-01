import type { ChangeEventHandler, Ref } from 'react';
import { memo, useState, useCallback, useRef, useEffect, useImperativeHandle } from 'react';
import { FaVolumeMute, FaVolumeUp } from 'react-icons/fa';
import { useTranslation } from 'react-i18next';

import useActionTitle from '../hooks/useActionTitle';


export interface VolumeControlHandle {
  show: () => void,
}

function VolumeControl({ playbackVolume, setPlaybackVolume, onToggleMutedClick, ref }: {
  playbackVolume: number,
  setPlaybackVolume: (a: number) => void,
  onToggleMutedClick: () => void,
  ref: Ref<VolumeControlHandle>,
}) {
  const [volumeControlVisible, setVolumeControlVisible] = useState(false);
  const timeoutRef = useRef<number>(undefined);
  const { t } = useTranslation();
  const actionTitle = useActionTitle();

  const restartHideTimer = useCallback(() => {
    clearTimeout(timeoutRef.current);
    timeoutRef.current = window.setTimeout(() => setVolumeControlVisible(false), 4000);
  }, []);

  const show = useCallback(() => {
    setVolumeControlVisible(true);
    restartHideTimer();
  }, [restartHideTimer]);

  useImperativeHandle(ref, () => ({ show }), [show]);

  useEffect(() => {
    if (volumeControlVisible) restartHideTimer();
    return () => clearTimeout(timeoutRef.current);
  }, [playbackVolume, restartHideTimer, volumeControlVisible]);

  const onVolumeChange = useCallback<ChangeEventHandler<HTMLInputElement>>((e) => {
    e.target.blur();
    setPlaybackVolume(Number(e.target.value) / 100);
  }, [setPlaybackVolume]);

  const onVolumeIconClick = useCallback(() => {
    if (volumeControlVisible) {
      onToggleMutedClick();
    } else {
      show();
    }
  }, [onToggleMutedClick, show, volumeControlVisible]);

  const VolumeIcon = playbackVolume === 0 ? FaVolumeMute : FaVolumeUp;

  return (
    <>
      {volumeControlVisible && (
        <input
          type="range"
          min={0}
          max={100}
          value={playbackVolume * 100}
          style={{ height: 30 }}
          onChange={onVolumeChange}
        />
      )}

      <VolumeIcon
        title={actionTitle(t('Mute preview? (will not affect output)'), 'toggleMuted')}
        size={30}
        role="button"
        style={{ margin: '0 7px', color: 'var(--gray-12)', opacity: 0.7 }}
        onClick={onVolumeIconClick}
      />
    </>
  );
}

export default memo(VolumeControl);
