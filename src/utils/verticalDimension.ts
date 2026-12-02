import { SERIES_DIMENSION_NAMES } from './seriesDimensions';

// A layer's vertical dimension, for a profile (sounding): WMS's own
// `elevation`, or what ADAGUC names after the data - `pressure_level_in_hpa`,
// `model_level_number`, `height_above_ground_level_in_m`, a depth, ...
const VERTICAL_NAME = /^elevation$|level|height|depth|altitude|pressure/i;

export const findVerticalDimensionName = (
  dimensionNames: string[],
): string | undefined =>
  dimensionNames.find(
    (name) =>
      name !== 'time' &&
      name !== 'reference_time' &&
      !SERIES_DIMENSION_NAMES.has(name) &&
      VERTICAL_NAME.test(name),
  );

// Whether higher values of this dimension lie lower in the atmosphere (or
// ocean) - pressure, model levels (counted down from the top) and depth -
// so a profile shows them at the bottom. Heights and elevations in metres
// go the other way.
export const increasesDownwards = (name: string, units?: string): boolean =>
  /pressure|model_level|level_number|depth/i.test(name) ||
  /^(hpa|pa|mb|mbar)$/i.test((units ?? '').trim());

// Whether the vertical dimension is pressure itself - then a sounding needs
// no separate pressure layer.
export const isPressureDimension = (name: string, units?: string): boolean =>
  /pressure/i.test(name) || /^(hpa|pa|mb|mbar)$/i.test((units ?? '').trim());
