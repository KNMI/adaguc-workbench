import * as React from 'react';

// How far the running animation is through its loop: the frame it shows
// (counting from 1) of how many. Set by the map on every animation step
// (see ReduxMapViewComponent) and read by the layer cards, which draw it
// around their Stop button - kept out of redux, as it changes several
// times a second and nothing else needs it.
export interface AnimationProgress {
  frame: number;
  frames: number;
}

let current: AnimationProgress | null = null;
const listeners = new Set<() => void>();

export const setAnimationProgress = (
  progress: AnimationProgress | null,
): void => {
  if (
    progress?.frame === current?.frame &&
    progress?.frames === current?.frames
  ) {
    return;
  }
  current = progress;
  listeners.forEach((listener) => {
    listener();
  });
};

const subscribe = (listener: () => void): (() => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

export const useAnimationProgress = (): AnimationProgress | null =>
  React.useSyncExternalStore(subscribe, () => current);

// Which of the loop's frames a time is: the last one at or before it.
export const getAnimationProgress = (
  frames: string[],
  time: string,
): AnimationProgress | null => {
  const timestamp = Date.parse(time);
  if (frames.length === 0 || !Number.isFinite(timestamp)) {
    return null;
  }
  const index = frames.reduce(
    (found, frame, frameIndex) =>
      Date.parse(frame) <= timestamp ? frameIndex : found,
    0,
  );
  return { frame: index + 1, frames: frames.length };
};
