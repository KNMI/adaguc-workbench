import { act, renderHook } from '@testing-library/react';
import {
  getAnimationProgress,
  setAnimationProgress,
  useAnimationProgress,
} from './animationProgress';

describe('getAnimationProgress', () => {
  const frames = [
    '2026-12-02T10:00:00Z',
    '2026-12-02T11:00:00Z',
    '2026-12-02T12:00:00Z',
    '2026-12-02T13:00:00Z',
  ];

  it('counts the frame a time is at, from 1, of all of them', () => {
    expect(getAnimationProgress(frames, '2026-12-02T10:00:00Z')).toEqual({
      frame: 1,
      frames: 4,
    });
    expect(getAnimationProgress(frames, '2026-12-02T13:00:00Z')).toEqual({
      frame: 4,
      frames: 4,
    });
    // Between two frames: the one before.
    expect(getAnimationProgress(frames, '2026-12-02T11:30:00Z')).toEqual({
      frame: 2,
      frames: 4,
    });
  });

  it('has nothing to report without frames or a time', () => {
    expect(getAnimationProgress([], '2026-12-02T10:00:00Z')).toBeNull();
    expect(getAnimationProgress(frames, 'latest')).toBeNull();
  });
});

describe('useAnimationProgress', () => {
  afterEach(() => {
    setAnimationProgress(null);
  });

  it('follows what the map sets, until it stops', () => {
    const { result } = renderHook(() => useAnimationProgress());
    expect(result.current).toBeNull();

    act(() => {
      setAnimationProgress({ frame: 3, frames: 12 });
    });
    expect(result.current).toEqual({ frame: 3, frames: 12 });

    act(() => {
      setAnimationProgress(null);
    });
    expect(result.current).toBeNull();
  });
});
