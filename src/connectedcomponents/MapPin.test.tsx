import * as React from 'react';
import { act, render } from '@testing-library/react';
import { MapContext } from '@opengeoweb/webmap-react';
import MapPin from './MapPin';

// webmap-react's pin, as far as it matters here: it works out where the
// pin goes once, in the projection the map has at that moment.
const mockPlacedIn = vi.hoisted(() => [] as string[]);
vi.mock('@opengeoweb/webmap-react', async () => {
  const ReactLib = await import('react');
  const Context = ReactLib.createContext<{
    map: { getView: () => { getProjection: () => { getCode: () => string } } };
  } | null>(null);
  return {
    MapContext: Context,
    OpenLayersGetFeatureInfo: () => {
      const map = ReactLib.useContext(Context)?.map;
      ReactLib.useMemo(() => {
        if (map) {
          mockPlacedIn.push(map.getView().getProjection().getCode());
        }
      }, [map]);
      return null;
    },
  };
});

// A stand-in for the OpenLayers map, with a projection the test can change.
const makeFakeMap = () => {
  let srs = 'EPSG:3857';
  const viewListeners = new Set<() => void>();
  const map = {
    getView: () => ({ getProjection: () => ({ getCode: () => srs }) }),
    on: vi.fn((event: string, listener: () => void) => {
      if (event === 'change:view') {
        viewListeners.add(listener);
      }
      return { listener, target: map, type: event };
    }),
    // What OpenLayers' unByKey calls on the listener's target.
    removeEventListener: vi.fn((_event: string, listener: () => void) => {
      viewListeners.delete(listener);
    }),
  };
  return {
    map,
    viewListeners,
    switchProjection: (newSrs: string): void => {
      srs = newSrs;
      viewListeners.forEach((listener) => {
        listener();
      });
    },
  };
};

const pin = { lon: 6.13, lat: 49.61 };

describe('MapPin', () => {
  beforeEach(() => {
    mockPlacedIn.length = 0;
  });

  it('places the pin anew when the map changes projection - as right after a permalink brought both', () => {
    const fake = makeFakeMap();
    const { rerender } = render(
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      <MapContext.Provider value={{ map: fake.map } as any}>
        <MapPin displayMapPin mapPinLocation={pin} selectLocation={vi.fn()} />
      </MapContext.Provider>,
    );
    expect(mockPlacedIn).toEqual(['EPSG:3857']);

    act(() => {
      fake.switchProjection('EPSG:5041');
    });
    expect(mockPlacedIn).toEqual(['EPSG:3857', 'EPSG:5041']);

    // Not again while the projection stays what it is.
    rerender(
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      <MapContext.Provider value={{ map: fake.map } as any}>
        <MapPin displayMapPin mapPinLocation={pin} selectLocation={vi.fn()} />
      </MapContext.Provider>,
    );
    expect(mockPlacedIn).toEqual(['EPSG:3857', 'EPSG:5041']);
  });

  it('stops following the map when it is taken away', () => {
    const fake = makeFakeMap();
    const { unmount } = render(
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      <MapContext.Provider value={{ map: fake.map } as any}>
        <MapPin displayMapPin mapPinLocation={pin} selectLocation={vi.fn()} />
      </MapContext.Provider>,
    );

    unmount();

    expect(fake.viewListeners.size).toBe(0);
  });
});
