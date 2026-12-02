import { getWMLayerById } from '@opengeoweb/webmap';
import {
  getLayerAnimationFrames,
  getReadAheadTimes,
  loadAnimationFramesAhead,
} from './animationReadAhead';

vi.mock('@opengeoweb/webmap', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@opengeoweb/webmap')>()),
  getWMLayerById: vi.fn(),
}));

const withWMLayer = (wmLayer: unknown): void => {
  vi.mocked(getWMLayerById).mockReturnValue(
    wmLayer as ReturnType<typeof getWMLayerById>,
  );
};

const frames = [
  '2026-12-02T10:00:00Z',
  '2026-12-02T10:05:00Z',
  '2026-12-02T10:10:00Z',
  '2026-12-02T10:15:00Z',
  '2026-12-02T10:20:00Z',
];

describe('getReadAheadTimes', () => {
  it('gives the next three frames', () => {
    expect(getReadAheadTimes(frames, frames[0])).toEqual([
      frames[1],
      frames[2],
      frames[3],
    ]);
  });

  it('wraps around to the start, as the animation loops', () => {
    expect(getReadAheadTimes(frames, frames[3])).toEqual([
      frames[4],
      frames[0],
      frames[1],
    ]);
  });

  it('never gives the current frame, nor any frame twice, in a short loop', () => {
    expect(getReadAheadTimes(frames.slice(0, 3), frames[1])).toEqual([
      frames[2],
      frames[0],
    ]);
    expect(getReadAheadTimes(frames.slice(0, 1), frames[0])).toEqual([]);
  });

  it('starts from the first frame after a time that is not one of them', () => {
    expect(getReadAheadTimes(frames, '2026-12-02T10:07:00Z', 2)).toEqual([
      frames[2],
      frames[3],
    ]);
  });
});

describe('getLayerAnimationFrames', () => {
  it('snaps the animated window to the layer its own time steps, in order, each once', () => {
    // A layer with 10-minute steps, in a window of 5-minute ones.
    const tenMinutes = (time: number): string => {
      const date = new Date(Math.round(time / 600000) * 600000);
      return date.toISOString().replace('.000Z', 'Z');
    };
    withWMLayer({
      getDimension: () => ({ getClosestValueForTime: tenMinutes }),
    });

    const window = frames.map((frame) => Date.parse(frame)).reverse();
    expect(getLayerAnimationFrames('layer1', window)).toEqual([
      '2026-12-02T10:00:00Z',
      '2026-12-02T10:10:00Z',
      '2026-12-02T10:20:00Z',
    ]);
  });

  it('gives nothing for a layer without a time dimension', () => {
    withWMLayer({ getDimension: () => undefined });
    expect(getLayerAnimationFrames('layer1', [0])).toEqual([]);
  });
});

describe('loadAnimationFramesAhead', () => {
  const makeSource = (
    hasImage: (...request: unknown[]) => unknown,
  ): { source: Record<string, unknown>; loaded: unknown[][] } => {
    const loaded: unknown[][] = [];
    class FakeImageWrapper {
      hasImage = hasImage;

      setExtentRatio = vi.fn();

      loadAndResolve(...request: unknown[]): Promise<void> {
        loaded.push(request);
        return Promise.resolve();
      }
    }
    return {
      loaded,
      source: {
        _imWrapperForOlSource: new FakeImageWrapper(),
        _lastRequestedExtent: [0, 0, 10, 10],
        _lastRequestedResolution: 1,
        _lastRequestedPixelRatio: 1,
        _lastRequestedProjection: 'EPSG:3857',
        _wmsUrl: 'https://example.com/wms?',
        _extraWMSParams: {},
        _layerName: 'radar',
        _styleName: 'default',
        _dimProperties: { TIME: frames[0], ELEVATION: '10' },
        _extentRatio: 1,
      },
    };
  };

  it('loads each frame the way the last GetMap request was made, with its own time', () => {
    const { source, loaded } = makeSource(() => false);
    withWMLayer({ olSource: source });

    loadAnimationFramesAhead('layer1', [frames[1], frames[2]]);

    expect(loaded).toEqual(
      [frames[1], frames[2]].map((time) => [
        [0, 0, 10, 10],
        1,
        1,
        'EPSG:3857',
        'https://example.com/wms?',
        {},
        'radar',
        'default',
        { TIME: time, ELEVATION: '10' },
      ]),
    );
  });

  it('skips frames that are loaded or loading already', () => {
    const { source, loaded } = makeSource((...request: unknown[]) => {
      const { TIME } = request[8] as { TIME: string };
      if (TIME === frames[1]) {
        return { isLoadedWithoutErrors: true };
      }
      if (TIME === frames[2]) {
        return { isLoading: true };
      }
      // Failed before: tried again.
      return { isLoadedWithoutErrors: false, isLoading: false };
    });
    withWMLayer({ olSource: source });

    loadAnimationFramesAhead('layer1', [frames[1], frames[2], frames[3]]);

    expect(loaded.map((request) => request[8])).toEqual([
      { TIME: frames[3], ELEVATION: '10' },
    ]);
  });

  it('does nothing before the map asked for any image, or without the image source', () => {
    const { source, loaded } = makeSource(() => false);
    withWMLayer({ olSource: { ...source, _lastRequestedExtent: undefined } });
    loadAnimationFramesAhead('layer1', [frames[1]]);
    withWMLayer({ olSource: null });
    loadAnimationFramesAhead('layer1', [frames[1]]);
    withWMLayer(undefined);
    loadAnimationFramesAhead('layer1', [frames[1]]);

    expect(loaded).toEqual([]);
  });
});
