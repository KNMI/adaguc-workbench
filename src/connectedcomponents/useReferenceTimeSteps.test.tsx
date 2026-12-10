import * as React from 'react';
import { act, render } from '@testing-library/react';
import { Provider } from 'react-redux';
import { getWMLayerById } from '@opengeoweb/webmap';
import { actions, createAppStore, useAppSelector } from '../store/store';
import { ViewerState } from '../store/types';
import { emptyMap } from '../testUtils/renderWithStore';
import { useReferenceTimeSteps } from './useReferenceTimeSteps';

vi.mock('@opengeoweb/webmap', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@opengeoweb/webmap')>()),
  getWMLayerById: vi.fn(),
}));

const mapId = 'map1';
const hour = (h: number): string =>
  `2026-11-17T${String(h).padStart(2, '0')}:00:00Z`;

// A model's runs: each covers its reference time and the two hours after.
const stepsOfRun = (referenceTime: string): string[] => {
  const start = Number(referenceTime.slice(11, 13));
  return [hour(start), hour(start + 1), hour(start + 2)];
};

// The WMLayer, its time steps those of whichever run it was last given.
let timeSteps: string[];
const timeDimension = {
  getClosestValue: (value: string) =>
    timeSteps.reduce((best, step) =>
      Math.abs(Date.parse(step) - Date.parse(value)) <
      Math.abs(Date.parse(best) - Date.parse(value))
        ? step
        : best,
    ),
};
// The runs the layer offers: every three hours, the newest its default.
let offeredRuns: string[];
const closestOf = (values: string[], value: string): string =>
  values.reduce((best, candidate) =>
    Math.abs(Date.parse(candidate) - Date.parse(value)) <
    Math.abs(Date.parse(best) - Date.parse(value))
      ? candidate
      : best,
  );
const referenceTimeDimension = {
  setValue: vi.fn(),
  getClosestValue: (value: string) => closestOf(offeredRuns, value),
  get defaultValue(): string {
    return offeredRuns[offeredRuns.length - 1];
  },
};
const handleReferenceTime = vi.fn((_name: string, value: string) => {
  timeSteps = stepsOfRun(value);
});
const fakeWMLayer = {
  getDimension: (name: string) =>
    name === 'time'
      ? timeDimension
      : name === 'reference_time'
        ? referenceTimeDimension
        : undefined,
  handleReferenceTime,
};

// Runs the hook for the store's one layer, the way ReduxLayerComponent does.
const LayerWithRuns = (): null => {
  const layer = useAppSelector(
    (state: ViewerState) => state.viewer.maps[mapId].layers[0],
  );
  useReferenceTimeSteps({ mapId, layerIndex: 0, layer });
  return null;
};

const setup = () => {
  const store = createAppStore({
    viewer: {
      services: {},
      baseLayers: [],
      maps: {
        [mapId]: emptyMap({
          layers: [
            {
              id: 'model',
              name: 'air_temperature',
              serviceUrl: 'https://example.com/wms?',
              style: '',
              enabled: true,
              opacity: 1,
              isReady: true,
              autoUpdate: true,
              dimensions: [
                { name: 'time', currentValue: hour(10) },
                { name: 'reference_time', currentValue: hour(9) },
              ],
            },
          ],
        }),
      },
    },
  });
  render(
    <Provider store={store}>
      <LayerWithRuns />
    </Provider>,
  );
  const layer = () => store.getState().viewer.maps[mapId].layers[0];
  const time = () =>
    layer().dimensions.find((dimension) => dimension.name === 'time')
      ?.currentValue;
  return { store, layer, time };
};

describe('useReferenceTimeSteps', () => {
  beforeEach(() => {
    // As first read, before the layer's own run is applied.
    timeSteps = [hour(0), hour(12)];
    offeredRuns = [hour(3), hour(6), hour(9)];
    handleReferenceTime.mockClear();
    referenceTimeDimension.setValue.mockClear();
    vi.mocked(getWMLayerById).mockReturnValue(
      fakeWMLayer as unknown as ReturnType<typeof getWMLayerById>,
    );
  });

  it("sets the time steps to the layer's own run, keeping a time that run has", () => {
    const { layer, time } = setup();

    expect(handleReferenceTime).toHaveBeenCalledWith('reference_time', hour(9));
    expect(referenceTimeDimension.setValue).toHaveBeenCalledWith(hour(9));
    expect(timeSteps).toEqual([hour(9), hour(10), hour(11)]);
    expect(time()).toBe(hour(10));
    expect(layer().timeStepsFor).toBe(hour(9));
  });

  it("sets them anew for another run, moving the time to that run's nearest step", () => {
    const { store, layer, time } = setup();

    act(() => {
      store.dispatch(
        actions.changeLayerDimension({
          mapId,
          layerIndex: 0,
          dimensionName: 'reference_time',
          dimensionValue: hour(6),
        }),
      );
    });

    expect(handleReferenceTime).toHaveBeenLastCalledWith(
      'reference_time',
      hour(6),
    );
    expect(timeSteps).toEqual([hour(6), hour(7), hour(8)]);
    expect(time()).toBe(hour(8));
    expect(layer().timeStepsFor).toBe(hour(6));
    // Not a time picked by hand.
    expect(layer().autoUpdate).toBe(true);
  });

  describe('with a run the layer does not offer (any more)', () => {
    const referenceTime = (
      layer: () => { dimensions: { name: string; currentValue?: string }[] },
    ): string | undefined =>
      layer().dimensions.find(
        (dimension) => dimension.name === 'reference_time',
      )?.currentValue;

    it("moves to the layer's latest run, as when a permalink is opened after its run was replaced", () => {
      // The link's run, of 09:00, has made way for those of 12:00 and on.
      offeredRuns = [hour(12), hour(15), hour(18)];

      const { layer, time } = setup();

      expect(referenceTime(layer)).toBe(hour(18));
      // Never worked out time steps for the run that is gone.
      expect(handleReferenceTime).not.toHaveBeenCalledWith(
        'reference_time',
        hour(9),
      );
      expect(handleReferenceTime).toHaveBeenLastCalledWith(
        'reference_time',
        hour(18),
      );
      expect(layer().timeStepsFor).toBe(hour(18));
      // The link's time, of 10:00, is before this run: its first step.
      expect(time()).toBe(hour(18));
      // Not a time picked by hand.
      expect(layer().autoUpdate).toBe(true);
    });

    it("keeps the link's time when the latest run has it too", () => {
      offeredRuns = [hour(6), hour(8)];

      const { layer, time } = setup();

      expect(referenceTime(layer)).toBe(hour(8));
      expect(time()).toBe(hour(10));
    });

    it('moves on when a run is dropped while the app is open', () => {
      const { store, layer } = setup();
      expect(referenceTime(layer)).toBe(hour(9));

      // The layer's capabilities are read again: 09:00 is gone. Anything
      // changing the layer's reference time then lands on a run it has.
      offeredRuns = [hour(12), hour(15)];
      act(() => {
        store.dispatch(
          actions.changeLayerDimension({
            mapId,
            layerIndex: 0,
            dimensionName: 'reference_time',
            dimensionValue: hour(3),
          }),
        );
      });

      expect(referenceTime(layer)).toBe(hour(15));
      expect(layer().timeStepsFor).toBe(hour(15));
    });

    it('takes the closest run when the default one is not a run either', () => {
      offeredRuns = [hour(12), hour(15)];
      Object.defineProperty(referenceTimeDimension, 'defaultValue', {
        configurable: true,
        get: () => 'current',
      });

      const { layer } = setup();

      expect(referenceTime(layer)).toBe(hour(12));
      Object.defineProperty(referenceTimeDimension, 'defaultValue', {
        configurable: true,
        get: () => offeredRuns[offeredRuns.length - 1],
      });
    });

    it('leaves a run alone that the layer does offer', () => {
      const { layer } = setup();

      expect(referenceTime(layer)).toBe(hour(9));
      expect(handleReferenceTime).toHaveBeenCalledTimes(1);
    });
  });
});
