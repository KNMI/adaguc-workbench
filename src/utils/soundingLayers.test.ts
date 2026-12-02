import { LayerProps } from '@opengeoweb/webmap';
import {
  addsToProfile,
  findSoundingLayers,
  soundingRoleOf,
  toCelsius,
  toHectopascal,
} from './soundingLayers';

const layer = (
  name: string,
  title: string,
  dimensionNames: string[] = [],
): LayerProps => ({
  name,
  leaf: true,
  path: [],
  title,
  dimensions: dimensionNames.map((dimensionName) => ({
    name: dimensionName,
    currentValue: '',
  })),
});

describe('soundingRoleOf', () => {
  it("tells air temperature, dew point and the level's pressure apart from look-alikes", () => {
    expect(soundingRoleOf(layer('air_temperature_ml', ''))).toBe('temperature');
    expect(soundingRoleOf(layer('t', 'Temperature'))).toBe('temperature');
    expect(soundingRoleOf(layer('dew_point_temperature_ml', ''))).toBe(
      'dewPoint',
    );
    expect(soundingRoleOf(layer('air_pressure_ml', ''))).toBe('pressure');
    expect(soundingRoleOf(layer('air_pressure_msl', ''))).toBeUndefined();
    expect(
      soundingRoleOf(layer('wind_chill_temperature_hagl', '')),
    ).toBeUndefined();
    expect(
      soundingRoleOf(layer('sea_surface_temperature', '')),
    ).toBeUndefined();
    expect(soundingRoleOf(layer('wind_speed_ml', ''))).toBeUndefined();
  });
});

describe('findSoundingLayers', () => {
  // As in the uwcw-ha-det-dini-5p5km dataset.
  const service = [
    layer('air_pressure_msl', 'Air pressure at mean sea level'),
    layer('air_temperature_hagl', 'Air temperature at 2 m'),
    layer('dew_point_temperature_hagl', 'Dew point temperature at 2 m'),
    layer('air_pressure_ml', 'Air pressure at model level', ['model_level']),
    layer('air_temperature_ml', 'Air temperature at model level', [
      'model_level',
    ]),
    layer('dew_point_temperature_ml', 'Dew point temperature at model level', [
      'model_level',
    ]),
    layer('wind_speed_ml', 'Wind speed at model level', ['model_level']),
  ];

  it('finds the layers along the same vertical dimension', () => {
    expect(findSoundingLayers('wind_speed_ml', 'model_level', service)).toEqual(
      {
        temperature: 'air_temperature_ml',
        dewPoint: 'dew_point_temperature_ml',
        pressure: 'air_pressure_ml',
      },
    );
    expect(
      findSoundingLayers('air_temperature_ml', 'pressure_level', service),
    ).toEqual({});
  });

  it('only offers a sounding that adds to the profile', () => {
    expect(
      addsToProfile('air_temperature_ml', false, {
        temperature: 'air_temperature_ml',
      }),
    ).toBe(false);
    expect(
      addsToProfile('air_temperature_ml', true, {
        temperature: 'air_temperature_ml',
        pressure: 'air_pressure_ml',
      }),
    ).toBe(false);
    expect(
      addsToProfile('air_temperature_ml', false, {
        temperature: 'air_temperature_ml',
        pressure: 'air_pressure_ml',
      }),
    ).toBe(true);
  });
});

describe('unit conversion', () => {
  it('draws temperatures in °C and pressure in hPa', () => {
    expect(toCelsius(273.15, 'K')).toBe(0);
    expect(toCelsius(12, 'C')).toBe(12);
    expect(toHectopascal(101300, 'Pa')).toBe(1013);
    expect(toHectopascal(850, 'hPa')).toBe(850);
  });
});
