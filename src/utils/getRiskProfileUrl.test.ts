import type { MockedFunction } from 'vitest';
import { getWMLayerById } from '@opengeoweb/webmap';
import type { WMLayer } from '@opengeoweb/webmap';
import { MapLocation } from '@opengeoweb/webmap-react';
import { AdagucLayer } from '../store/types';
import { getRiskProfileUrl, hasRiskProfiles } from './getRiskProfileUrl';

vi.mock('@opengeoweb/webmap', () => ({
  getWMLayerById: vi.fn(),
  getCorrectWMSDimName: (name: string) =>
    name === 'time' ? 'TIME' : `DIM_${name}`,
}));

vi.mock('ol/source', () => ({
  ImageWMS: vi.fn(function ImageWMSMock() {
    return {
      getFeatureInfoUrl: () => 'http://example.com/wms?LAYERS=gusts',
    };
  }),
}));

// opengeoweb types this as always returning a WMLayer, but it returns
// undefined for an unknown id.
const mockGetWMLayerById = vi.mocked(getWMLayerById) as MockedFunction<
  (layerId: string) => WMLayer | undefined
>;

const mapPinLocation: MapLocation = {
  lat: 52,
  lon: 5,
  projectionX: 500000,
  projectionY: 6800000,
  resolution: 1000,
  srs: 'EPSG:3857',
};

const layer: AdagucLayer = {
  id: 'layer-1',
  name: 'gusts',
  serviceUrl: 'http://example.com/wms?',
  style: 'default',
  dimensions: [
    { name: 'time', currentValue: 't140' },
    { name: 'reference_time', currentValue: 't100' },
  ],
  enabled: true,
  opacity: 1,
};

const dimension = (name: string, values: string[]) => ({
  name,
  currentValue: values[0],
  size: () => values.length,
  getFirstValue: () => values[0],
  getLastValue: () => values[values.length - 1],
  getIndexForValue: (value: string) => values.indexOf(value),
  getValueForIndex: (index: number) => values[index],
  getClosestValue: (value: string) => value,
});

const times = Array.from({ length: 500 }, (_, i) => `t${i}`);
const registerLayer = (dimensions: Array<ReturnType<typeof dimension>>) => {
  mockGetWMLayerById.mockReturnValue({
    getmapURL: 'http://example.com/wms?',
    getLayerName: () => 'gusts',
    getDimension: (name: string) =>
      dimensions.find((candidate) => candidate.name === name),
    getDimensions: () => dimensions,
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
  } as any);
};

const paramsOf = (url: string | undefined): URLSearchParams => {
  if (!url) {
    throw new Error('no url was built');
  }
  return new URL(url).searchParams;
};

describe('getRiskProfileUrl', () => {
  beforeEach(() => {
    mockGetWMLayerById.mockReset();
  });

  it('asks for every risk profile over the page of time steps the layer is on, its other dimensions as they are set', () => {
    registerLayer([
      dimension('time', times),
      dimension('risk_profile', ['a', 'b', 'c', 'd']),
      dimension('reference_time', times),
      dimension('radius', ['0.1']),
    ]);

    const params = paramsOf(getRiskProfileUrl(layer, mapPinLocation));

    expect(params.get('DIM_risk_profile')).toBe('*');
    // 512 values / 4 profiles: 128 steps, counted from the reference time.
    expect(params.get('TIME')).toBe('t100/t227');
    expect(params.get('DIM_reference_time')).toBe('t100');
    expect(params.get('DIM_radius')).toBe('0.1');
  });

  it('asks for less time when the server allows fewer values', () => {
    registerLayer([
      dimension('time', times),
      dimension('risk_profile', ['a', 'b', 'c', 'd']),
    ]);

    expect(
      paramsOf(getRiskProfileUrl(layer, mapPinLocation, 100)).get('TIME'),
    ).toBe('t125/t149');
  });

  it('has nothing to ask a layer without risk profiles, or without time', () => {
    registerLayer([dimension('time', times)]);
    expect(hasRiskProfiles(layer)).toBe(false);
    expect(getRiskProfileUrl(layer, mapPinLocation)).toBeUndefined();

    registerLayer([dimension('risk_profile', ['a', 'b'])]);
    expect(hasRiskProfiles(layer)).toBe(true);
    expect(getRiskProfileUrl(layer, mapPinLocation)).toBeUndefined();

    mockGetWMLayerById.mockReturnValue(undefined);
    expect(hasRiskProfiles(layer)).toBe(false);
  });
});
