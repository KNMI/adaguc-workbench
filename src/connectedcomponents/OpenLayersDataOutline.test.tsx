import * as React from 'react';
import { act, render, waitFor } from '@testing-library/react';
import { Provider } from 'react-redux';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import type Feature from 'ol/Feature';
import type VectorLayer from 'ol/layer/Vector';
import type { Style } from 'ol/style';
import { MapContext } from '@opengeoweb/webmap-react';
import { actions, createAppStore } from '../store/store';
import { AdagucLayer } from '../store/types';
import { emptyMap } from '../testUtils/renderWithStore';
import { fetchFootprintLonLats } from '../utils/dataOutline';
import { getLayerMapExtent } from '../utils/getLayerMapExtent';
import OpenLayersDataOutline from './OpenLayersDataOutline';

vi.mock('@opengeoweb/webmap-react', async () => {
  const ReactLib = await import('react');
  return {
    MapContext: ReactLib.createContext({ map: null }),
  };
});

// What the layers' services answer, and what their capabilities list, is
// each test's to say - how those are read has tests of its own.
vi.mock('../utils/dataOutline', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../utils/dataOutline')>()),
  fetchFootprintLonLats: vi.fn(),
}));
vi.mock('../utils/getWMLayer', () => ({
  getWMLayer: (layerId: string) => ({ id: layerId }),
}));
vi.mock('../utils/getLayerMapExtent', () => ({
  getLayerMapExtent: vi.fn(),
}));

const mockFetchFootprint = vi.mocked(fetchFootprintLonLats);
const mockGetLayerMapExtent = vi.mocked(getLayerMapExtent);

const mapId = 'map1';

// A grid over the Netherlands, as lon/lat points around it.
const footprint = [
  [3, 50],
  [8, 50.5],
  [8.5, 54],
  [2.5, 53.5],
  [3, 50],
];
// A layer's bounding box in the base map's projection.
const boundingBox = [356222, 6571000, 812632, 7090000];

const makeLayer = (overrides: Partial<AdagucLayer> = {}): AdagucLayer => ({
  id: 'layer-radar',
  name: 'RAD_NL25_PCP_CM',
  serviceUrl: 'https://example.com/adaguc?dataset=RADAR',
  style: 'default',
  dimensions: [],
  enabled: true,
  opacity: 1,
  isReady: true,
  ...overrides,
});

// A stand-in for the OpenLayers map: just what the outline uses of it,
// with a projection the test can change.
const makeFakeMap = () => {
  let srs = 'EPSG:3857';
  const layers: VectorLayer[] = [];
  const viewListeners = new Set<() => void>();
  const map = {
    addLayer: vi.fn((layer: VectorLayer) => {
      layers.push(layer);
    }),
    removeLayer: vi.fn((layer: VectorLayer) => {
      layers.splice(layers.indexOf(layer), 1);
    }),
    getView: () => ({
      getProjection: () => ({ getCode: () => srs }),
    }),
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
    layers,
    viewListeners,
    switchProjection: (newSrs: string): void => {
      srs = newSrs;
      viewListeners.forEach((listener) => {
        listener();
      });
    },
  };
};

const renderOutline = (
  fake: ReturnType<typeof makeFakeMap>,
  layers: AdagucLayer[],
  zIndex = 10006,
) => {
  const store = createAppStore({
    viewer: {
      maps: { [mapId]: emptyMap({ layers }) },
      services: {},
      baseLayers: [],
    },
  });
  const queryClient = new QueryClient();
  const result = render(
    <Provider store={store}>
      <QueryClientProvider client={queryClient}>
        {/* eslint-disable-next-line @typescript-eslint/no-explicit-any */}
        <MapContext.Provider value={{ map: fake.map } as any}>
          <OpenLayersDataOutline mapId={mapId} zIndex={zIndex} />
        </MapContext.Provider>
      </QueryClientProvider>
    </Provider>,
  );
  return { store, ...result };
};

const featuresOf = (fake: ReturnType<typeof makeFakeMap>): Feature[] =>
  (fake.layers[0]?.getSource()?.getFeatures() ?? []) as Feature[];

const coordinatesOf = (feature: Feature): number[][][] =>
  (
    feature.getGeometry() as unknown as { getCoordinates: () => number[][][] }
  ).getCoordinates();

// The dashes of the line a feature is drawn with - none for a solid one.
const dashesOf = (feature: Feature): number[] | null =>
  (feature.getStyle() as Style[])
    .map((style) => style.getStroke()?.getLineDash() ?? null)
    .find((dashes) => dashes !== null) ?? null;

describe('OpenLayersDataOutline', () => {
  beforeEach(() => {
    mockFetchFootprint.mockReset();
    mockGetLayerMapExtent.mockReset();
    mockGetLayerMapExtent.mockReturnValue(boundingBox);
  });

  it("draws the edge of a layer's grid as a solid line, above the other layers", async () => {
    mockFetchFootprint.mockResolvedValue(footprint);
    const fake = makeFakeMap();

    renderOutline(fake, [makeLayer()]);

    expect(fake.layers).toHaveLength(1);
    expect(fake.layers[0].getZIndex()).toBe(10006);
    await waitFor(() => {
      expect(featuresOf(fake)).toHaveLength(1);
    });
    expect(mockFetchFootprint).toHaveBeenCalledWith(
      'https://example.com/adaguc?dataset=RADAR',
      'RAD_NL25_PCP_CM',
    );
    const [feature] = featuresOf(fake);
    expect(dashesOf(feature)).toBeNull();
    // The grid's own shape, in the map's projection: not the bounding box.
    const [line] = coordinatesOf(feature);
    expect(line).toHaveLength(5);
    expect(line[0][0]).toBeCloseTo(333958.47, 1);
    expect(line[0][1]).toBeCloseTo(6446275.84, 1);
    expect(mockGetLayerMapExtent).not.toHaveBeenCalled();
  });

  it("draws the layer's bounding box, dashed, when its service gives no grid - as with a server other than adaguc", async () => {
    mockFetchFootprint.mockResolvedValue(null);
    const fake = makeFakeMap();

    renderOutline(fake, [makeLayer()]);

    await waitFor(() => {
      expect(featuresOf(fake)).toHaveLength(1);
    });
    const [feature] = featuresOf(fake);
    expect(dashesOf(feature)).not.toBeNull();
    expect(coordinatesOf(feature)).toEqual([
      [
        [356222, 6571000],
        [812632, 6571000],
        [812632, 7090000],
        [356222, 7090000],
        [356222, 6571000],
      ],
    ]);
    expect(mockGetLayerMapExtent).toHaveBeenCalledWith(
      { id: 'layer-radar' },
      'EPSG:3857',
    );
  });

  it("draws the layer's bounding box when its service can't be reached at all", async () => {
    mockFetchFootprint.mockRejectedValue(new TypeError('Failed to fetch'));
    const fake = makeFakeMap();

    renderOutline(fake, [makeLayer()]);

    await waitFor(() => {
      expect(featuresOf(fake)).toHaveLength(1);
    });
    expect(dashesOf(featuresOf(fake)[0])).not.toBeNull();
  });

  it('draws nothing for a layer that has neither, and leaves the map alone', async () => {
    mockFetchFootprint.mockResolvedValue(null);
    mockGetLayerMapExtent.mockReturnValue(undefined);
    const fake = makeFakeMap();

    renderOutline(fake, [makeLayer()]);

    await waitFor(() => {
      expect(mockGetLayerMapExtent).toHaveBeenCalled();
    });
    expect(featuresOf(fake)).toEqual([]);
  });

  it('waits for the answer rather than drawing the bounding box first', async () => {
    let answer: (lonLats: number[][] | null) => void = () => {};
    mockFetchFootprint.mockReturnValue(
      new Promise((resolve) => {
        answer = resolve;
      }),
    );
    const fake = makeFakeMap();

    renderOutline(fake, [makeLayer()]);
    expect(featuresOf(fake)).toEqual([]);
    expect(mockGetLayerMapExtent).not.toHaveBeenCalled();

    await act(async () => {
      answer(footprint);
      await Promise.resolve();
    });
    await waitFor(() => {
      expect(featuresOf(fake)).toHaveLength(1);
    });
  });

  it('outlines each layer that is shown, in its own way', async () => {
    mockFetchFootprint.mockImplementation((serviceUrl) =>
      Promise.resolve(serviceUrl.includes('adaguc') ? footprint : null),
    );
    const fake = makeFakeMap();

    renderOutline(fake, [
      makeLayer(),
      makeLayer({
        id: 'layer-geoserver',
        name: 'topp:states',
        serviceUrl: 'https://example.com/geoserver/wms',
      }),
      makeLayer({ id: 'layer-hidden', name: 'hidden', enabled: false }),
      makeLayer({ id: 'layer-broken', name: 'broken', hasError: true }),
    ]);

    await waitFor(() => {
      expect(featuresOf(fake)).toHaveLength(2);
    });
    expect(
      featuresOf(fake).map((feature) => dashesOf(feature) !== null),
    ).toEqual([false, true]);
    expect(mockFetchFootprint).toHaveBeenCalledTimes(2);
  });

  it('asks once for a grid, however often the layer changes', async () => {
    mockFetchFootprint.mockResolvedValue(footprint);
    const fake = makeFakeMap();
    const { store } = renderOutline(fake, [
      makeLayer({
        dimensions: [{ name: 'time', currentValue: '2026-12-10T12:00:00Z' }],
      }),
    ]);
    await waitFor(() => {
      expect(featuresOf(fake)).toHaveLength(1);
    });
    const [drawn] = featuresOf(fake);

    // As every step of an animation does.
    act(() => {
      store.dispatch(
        actions.changeLayerDimension({
          mapId,
          layerIndex: 0,
          dimensionName: 'time',
          dimensionValue: '2026-12-10T12:05:00Z',
        }),
      );
    });

    expect(mockFetchFootprint).toHaveBeenCalledTimes(1);
    // The very same line, not a new one drawn for the same grid.
    expect(featuresOf(fake)[0]).toBe(drawn);
  });

  it('follows the layers: gone when a layer is hidden', async () => {
    mockFetchFootprint.mockResolvedValue(footprint);
    const fake = makeFakeMap();
    const { store } = renderOutline(fake, [makeLayer()]);
    await waitFor(() => {
      expect(featuresOf(fake)).toHaveLength(1);
    });

    act(() => {
      store.dispatch(
        actions.layerChangeEnabled({ mapId, layerIndex: 0, enabled: false }),
      );
    });

    expect(featuresOf(fake)).toEqual([]);
  });

  it('follows the map into another projection', async () => {
    mockFetchFootprint.mockResolvedValue(footprint);
    const fake = makeFakeMap();
    renderOutline(fake, [makeLayer()]);
    await waitFor(() => {
      expect(featuresOf(fake)).toHaveLength(1);
    });

    act(() => {
      fake.switchProjection('EPSG:4326');
    });

    expect(coordinatesOf(featuresOf(fake)[0])).toEqual([footprint]);
  });

  it('takes its layer off the map, and stops following it, when switched off', async () => {
    mockFetchFootprint.mockResolvedValue(footprint);
    const fake = makeFakeMap();
    const { unmount } = renderOutline(fake, [makeLayer()]);
    await waitFor(() => {
      expect(featuresOf(fake)).toHaveLength(1);
    });
    const [layer] = fake.layers;

    unmount();

    expect(fake.map.removeLayer).toHaveBeenCalledWith(layer);
    expect(fake.layers).toHaveLength(0);
    expect(fake.viewListeners.size).toBe(0);
  });

  it('draws nothing without a map', () => {
    mockFetchFootprint.mockResolvedValue(footprint);
    const store = createAppStore({
      viewer: {
        maps: { [mapId]: emptyMap({ layers: [makeLayer()] }) },
        services: {},
        baseLayers: [],
      },
    });

    expect(() => {
      render(
        <Provider store={store}>
          <QueryClientProvider client={new QueryClient()}>
            <OpenLayersDataOutline mapId={mapId} zIndex={1} />
          </QueryClientProvider>
        </Provider>,
      );
    }).not.toThrow();
  });
});
