import { getWMLayer } from './getWMLayer';

// Enough of opengeoweb's WMJSDimension to tell which values it has.
export interface DimensionValuesLike {
  name?: string;
  size: () => number;
  getValueForIndex: (index: number) => unknown;
}

// Beyond this many values, an unordered dimension is compared by its first
// ones only - real ones (ensemble members, model levels) are far smaller.
const MAX_VALUES_TO_COMPARE = 10000;

const ISO_TIME = /^\d{4}-\d\d-\d\dT/;

// A value as a number to compare ranges with: a time as epoch milliseconds,
// a number as itself - or null for anything else (a member name, say).
const toComparable = (value: unknown): number | null => {
  if (value instanceof Date) {
    return value.getTime();
  }
  const text = String(value).trim();
  if (ISO_TIME.test(text)) {
    const time = Date.parse(text);
    return Number.isFinite(time) ? time : null;
  }
  if (text !== '') {
    const number = Number(text);
    if (Number.isFinite(number)) {
      return number;
    }
  }
  return null;
};

const getRange = (dimension: DimensionValuesLike): [number, number] | null => {
  const size = dimension.size();
  if (size < 1) {
    return null;
  }
  const first = toComparable(dimension.getValueForIndex(0));
  const last = toComparable(dimension.getValueForIndex(size - 1));
  if (first === null || last === null) {
    return null;
  }
  // Some run downwards, like pressure levels.
  return [Math.min(first, last), Math.max(first, last)];
};

const getValues = (dimension: DimensionValuesLike): Set<string> => {
  const values = new Set<string>();
  const size = Math.min(dimension.size(), MAX_VALUES_TO_COMPARE);
  for (let index = 0; index < size; index += 1) {
    values.add(String(dimension.getValueForIndex(index)));
  }
  return values;
};

// Whether two layers' dimensions of the same name have values in common:
// times or numbers whose ranges overlap (each layer can have its own steps
// within them), or otherwise at least one value that's the same.
export const dimensionsOverlap = (
  a: DimensionValuesLike,
  b: DimensionValuesLike,
): boolean => {
  const rangeA = getRange(a);
  const rangeB = getRange(b);
  if (rangeA && rangeB) {
    return rangeA[0] <= rangeB[1] && rangeB[0] <= rangeA[1];
  }
  if (rangeA || rangeB) {
    // A time or number on one side, something else on the other.
    return false;
  }
  const valuesB = getValues(b);
  return [...getValues(a)].some((value) => valuesB.has(value));
};

// For each of a layer's dimensions, which of the other layers have the same
// one with values in common (see dimensionsOverlap) - read from the layers
// opengeoweb has parsed. A dimension no other layer overlaps is left out.
export const findOverlappingDimensions = (
  layerId: string,
  otherLayerIds: string[],
): Record<string, string[]> => {
  const overlaps: Record<string, string[]> = {};
  const dimensions = (getWMLayer(layerId)?.dimensions ??
    []) as DimensionValuesLike[];
  dimensions.forEach((dimension) => {
    if (!dimension.name) {
      return;
    }
    const layerIds = otherLayerIds.filter((otherLayerId) => {
      if (otherLayerId === layerId) {
        return false;
      }
      const otherDimension = (
        (getWMLayer(otherLayerId)?.dimensions ?? []) as DimensionValuesLike[]
      ).find((other) => other.name === dimension.name);
      try {
        return !!otherDimension && dimensionsOverlap(dimension, otherDimension);
      } catch {
        return false;
      }
    });
    if (layerIds.length > 0) {
      overlaps[dimension.name] = layerIds;
    }
  });
  return overlaps;
};
