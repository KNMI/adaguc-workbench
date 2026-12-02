import { getWMLayerById } from '@opengeoweb/webmap';
import {
  findVerticalDimensionName,
  increasesDownwards,
} from './verticalDimension';
import { parseProfileResponse } from './parseProfileResponse';
import { getProfileUrl } from './getProfileUrl';
import { AdagucLayer } from '../store/types';

vi.mock('@opengeoweb/webmap', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@opengeoweb/webmap')>()),
  getWMLayerById: vi.fn(),
}));

describe('findVerticalDimensionName', () => {
  it("finds WMS's elevation, and the level/height/pressure dimensions ADAGUC names after the data", () => {
    expect(findVerticalDimensionName(['time', 'elevation'])).toBe('elevation');
    expect(
      findVerticalDimensionName([
        'reference_time',
        'model_level_number',
        'time',
      ]),
    ).toBe('model_level_number');
    expect(findVerticalDimensionName(['time', 'pressure_level_in_hpa'])).toBe(
      'pressure_level_in_hpa',
    );
    expect(findVerticalDimensionName(['height_above_ground_level_in_m'])).toBe(
      'height_above_ground_level_in_m',
    );
  });

  it('ignores time, reference time and series dimensions', () => {
    expect(
      findVerticalDimensionName([
        'time',
        'reference_time',
        'member',
        'percentile',
      ]),
    ).toBeUndefined();
  });
});

describe('increasesDownwards', () => {
  it('puts the highest pressure, model level and depth at the bottom, and the highest height at the top', () => {
    expect(increasesDownwards('pressure_level_in_hpa')).toBe(true);
    expect(increasesDownwards('model_level_number')).toBe(true);
    expect(increasesDownwards('depth')).toBe(true);
    expect(increasesDownwards('elevation', 'hPa')).toBe(true);
    expect(increasesDownwards('elevation', 'm')).toBe(false);
    expect(increasesDownwards('height_above_ground_level_in_m')).toBe(false);
  });
});

describe('parseProfileResponse', () => {
  // ADAGUC's answer, shortened, for one point of the arcus Harmonie model
  // levels test dataset.
  const response = [
    {
      name: 'air-temperature-ml',
      standard_name: 'air_temperature',
      units: 'C',
      dims: ['reference_time', 'model_level_number', 'time'],
      data: {
        '2024-12-22T06:00:00Z': {
          '10': { '2024-12-23T13:00:00Z': '-59.360931' },
          '2': { '2024-12-23T13:00:00Z': '-67.366440' },
          '1': { '2024-12-23T13:00:00Z': '-70.150696' },
          '3': { '2024-12-23T13:00:00Z': 'nodata' },
        },
      },
    },
  ];

  it('reads one value per level, sorted by level, leaving out levels without a value', () => {
    expect(parseProfileResponse(response, 'model_level_number')).toEqual({
      standardName: 'air_temperature',
      units: 'C',
      points: [
        { level: '1', value: -70.150696 },
        { level: '2', value: -67.36644 },
        { level: '10', value: -59.360931 },
      ],
    });
  });

  it('gives up on an answer without the vertical dimension', () => {
    expect(parseProfileResponse(response, 'elevation')).toBeUndefined();
    expect(parseProfileResponse([], 'elevation')).toBeUndefined();
  });
});

describe('getProfileUrl', () => {
  it('asks at the pin for every value of the vertical dimension, and the current value of the others', () => {
    const dimension = (name: string, currentValue: string) => ({
      name,
      currentValue,
      getClosestValue: (value: string) => value,
    });
    vi.mocked(getWMLayerById).mockReturnValue({
      getmapURL: 'https://example.com/wms?',
      getLayerName: () => 'air-temperature-ml',
      dimensions: [
        dimension('time', '2024-12-23T13:00:00Z'),
        dimension('model_level_number', '90'),
      ],
    } as unknown as ReturnType<typeof getWMLayerById>);
    const layer: AdagucLayer = {
      id: 'model',
      name: 'air-temperature-ml',
      serviceUrl: 'https://example.com/wms?',
      style: '',
      enabled: true,
      opacity: 1,
      dimensions: [
        { name: 'time', currentValue: '2024-12-23T13:00:00Z' },
        { name: 'model_level_number', currentValue: '90' },
      ],
    };

    const url = getProfileUrl(
      layer,
      {
        lat: 52,
        lon: 5.4,
        projectionX: 600000,
        projectionY: 6800000,
        resolution: 1000,
        srs: 'EPSG:3857',
      },
      'model_level_number',
    );
    const params = new URL(url ?? '').searchParams;

    expect(params.get('REQUEST')).toBe('GetFeatureInfo');
    expect(params.get('INFO_FORMAT')).toBe('application/json');
    expect(params.get('DIM_MODEL_LEVEL_NUMBER')).toBe('*');
    expect(params.get('TIME')).toBe('2024-12-23T13:00:00Z');
  });
});
