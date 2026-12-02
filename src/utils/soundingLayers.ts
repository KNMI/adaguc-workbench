import { LayerProps } from '@opengeoweb/webmap';

// The layers that make a sounding: air temperature and dew point against
// pressure. Each is a layer name in the service.
export interface SoundingLayers {
  temperature?: string;
  dewPoint?: string;
  pressure?: string;
}

export type SoundingRole = keyof SoundingLayers;

const textOf = (layer: LayerProps): string =>
  `${layer.name ?? ''} ${layer.title ?? ''}`
    .toLowerCase()
    .replace(/[-_]/g, ' ');

// What a layer is, from its name and title - undefined when it is none of
// the three. Leaves out temperatures that aren't the air's (wind chill,
// potential, soil, sea surface, ...), and pressures that aren't the level's
// (mean sea level, tendency, vapour).
export const soundingRoleOf = (layer: LayerProps): SoundingRole | undefined => {
  const text = textOf(layer);
  if (/dew ?point|\bdew\b|\btd\b/.test(text)) {
    return 'dewPoint';
  }
  if (
    /temperature|\btemp\b/.test(text) &&
    !/chill|potential|virtual|wet ?bulb|apparent|feels|soil|sea|surface|skin|\bmax|\bmin/.test(
      text,
    )
  ) {
    return 'temperature';
  }
  if (
    /pressure/.test(text) &&
    !/msl|mean sea level|tendency|vapou?r|reduced/.test(text)
  ) {
    return 'pressure';
  }
  return undefined;
};

const hasDimension = (layer: LayerProps, dimensionName: string): boolean =>
  (layer.dimensions ?? []).some(
    (dimension) => dimension.name === dimensionName,
  );

// The service's air temperature, dew point and pressure layers along the
// same vertical dimension as the given layer - the ones to draw together
// with it. The layer itself counts for its own role; otherwise the first
// layer in the service with that role.
export const findSoundingLayers = (
  layerName: string,
  verticalDimensionName: string,
  serviceLayers: LayerProps[],
): SoundingLayers => {
  const candidates = serviceLayers.filter(
    (layer) => layer.name && hasDimension(layer, verticalDimensionName),
  );
  const found: SoundingLayers = {};
  const self = candidates.find((layer) => layer.name === layerName);
  const selfRole = self && soundingRoleOf(self);
  if (selfRole) {
    found[selfRole] = layerName;
  }
  candidates.forEach((layer) => {
    const role = soundingRoleOf(layer);
    if (role && !found[role] && layer.name) {
      found[role] = layer.name;
    }
  });
  return found;
};

// Whether drawing the layer together with its sounding layers shows more
// than the layer on its own: another layer's temperature or dew point, or
// pressure to draw against (when the vertical dimension isn't pressure
// already).
export const addsToProfile = (
  layerName: string,
  verticalIsPressure: boolean,
  sounding: SoundingLayers,
): boolean =>
  (!!sounding.temperature && sounding.temperature !== layerName) ||
  (!!sounding.dewPoint && sounding.dewPoint !== layerName) ||
  (!verticalIsPressure &&
    !!sounding.pressure &&
    sounding.pressure !== layerName);

// To the units a sounding is drawn in: temperatures in °C, pressure in hPa.
export const toCelsius = (value: number, units?: string): number =>
  /^k(elvin)?$/i.test((units ?? '').trim()) ? value - 273.15 : value;

export const toHectopascal = (value: number, units?: string): number =>
  /^pa$/i.test((units ?? '').trim()) ? value / 100 : value;
