import { getWMLayer } from './getWMLayer';

// How many frames past the one on screen an animated layer loads ahead.
//
// webmap-react does prefetch an animation's frames itself, but only once
// its prefetch throttle lets it (webmap-react 21.3.0: at most once every 2
// seconds) - and switching a layer to animating starts that throttle over.
// So for the first couple of seconds of a new animation nothing was loaded
// ahead: each frame was only requested once it was already on screen, and
// showed half-loaded. Loading the next few frames on every step bridges
// that, without waiting for the throttle.
export const ANIMATION_READ_AHEAD_FRAMES = 3;

// The frames after `current` in a looping animation: the next `count` of
// them, wrapping around at the end, and never `current` itself. `frames`
// are ISO 8601 times, in order.
export const getReadAheadTimes = (
  frames: string[],
  current: string,
  count: number = ANIMATION_READ_AHEAD_FRAMES,
): string[] => {
  if (frames.length < 2 || count < 1) {
    return [];
  }
  const index = frames.indexOf(current);
  // Not one of the frames (yet): start from the first one after it.
  const firstAhead =
    index !== -1
      ? index + 1
      : Math.max(
          0,
          frames.findIndex((frame) => Date.parse(frame) > Date.parse(current)),
        );
  const ahead: string[] = [];
  for (let step = 0; step < frames.length && ahead.length < count; step += 1) {
    const frame = frames[(firstAhead + step) % frames.length];
    if (frame !== current && !ahead.includes(frame)) {
      ahead.push(frame);
    }
  }
  return ahead;
};

interface TimeDimensionLike {
  getClosestValueForTime?: (time: number) => string;
}

// An animation's frames, as this layer has them: the animated time window
// (webmap-react's prefetchList, in epoch milliseconds) snapped to the
// layer's own time steps - which can be coarser than those of the layer
// driving the animation - in order, each once.
export const getLayerAnimationFrames = (
  layerId: string,
  prefetchList: number[],
): string[] => {
  const timeDimension = getWMLayer(layerId)?.getDimension('time') as
    TimeDimensionLike | undefined;
  if (!timeDimension?.getClosestValueForTime) {
    return [];
  }
  const frames = new Set<string>();
  prefetchList.forEach((time) => {
    const value = timeDimension.getClosestValueForTime?.(time);
    if (value && Number.isFinite(Date.parse(value))) {
      frames.add(value);
    }
  });
  return [...frames].sort((a, b) => Date.parse(a) - Date.parse(b));
};

// What webmap-react's TimeawareImageSource (21.3.0) keeps of the GetMap
// request it last made, and the image wrapper it loads with - not public
// API, so any of it may be missing (then nothing is loaded ahead). These
// are exactly what its own prefetch uses, so a frame loaded here ends up
// in its image cache under the same URL the map will ask for.
interface ImageInfo {
  isLoadedWithoutErrors?: boolean;
  isLoading?: boolean;
}
interface ImageWrapper {
  hasImage?: (...request: unknown[]) => ImageInfo | false;
  setExtentRatio?: (ratio: number) => void;
  loadAndResolve?: (...request: unknown[]) => Promise<unknown>;
}
interface TimeawareImageSourceLike {
  _imWrapperForOlSource?: ImageWrapper;
  _lastRequestedExtent?: number[];
  _lastRequestedResolution?: number;
  _lastRequestedPixelRatio?: number;
  _lastRequestedProjection?: unknown;
  _wmsUrl?: string;
  _extraWMSParams?: unknown;
  _layerName?: string;
  _styleName?: string;
  _dimProperties?: Record<string, string>;
  _extentRatio?: number;
}

// Starts loading these frames of the layer, for the area and size the map
// last asked it for - skipping any that are loaded or loading already.
export const loadAnimationFramesAhead = (
  layerId: string,
  times: string[],
): void => {
  const source = getWMLayer(layerId)?.olSource as
    TimeawareImageSourceLike | null | undefined;
  const wrapper = source?._imWrapperForOlSource;
  if (
    !source ||
    !wrapper?.hasImage ||
    !source._wmsUrl ||
    !source._lastRequestedExtent?.length
  ) {
    return;
  }
  // The wrapper class itself isn't exported, but a fresh one is what
  // webmap-react's own prefetch loads each frame with.
  const ImageWrapperClass = wrapper.constructor as new (
    extent: number[],
    width: number,
    height: number,
  ) => ImageWrapper;
  times.forEach((time) => {
    const request = [
      source._lastRequestedExtent,
      source._lastRequestedResolution,
      source._lastRequestedPixelRatio,
      source._lastRequestedProjection,
      source._wmsUrl,
      source._extraWMSParams,
      source._layerName,
      source._styleName,
      { ...source._dimProperties, TIME: time },
    ];
    try {
      const image = wrapper.hasImage?.(...request);
      if (image && (image.isLoadedWithoutErrors || image.isLoading)) {
        return;
      }
      const frameWrapper = new ImageWrapperClass([0, 0, 0, 0], 1, 1);
      if (source._extentRatio !== undefined) {
        frameWrapper.setExtentRatio?.(source._extentRatio);
      }
      // A frame that fails just shows as it would have anyway - its own
      // request, once on screen, reports the error.
      frameWrapper.loadAndResolve?.(...request).catch(() => undefined);
    } catch {
      // A changed webmap-react: loading ahead is only ever a speed-up.
    }
  });
};
