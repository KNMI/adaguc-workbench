// A layer's values along its vertical dimension at one point - see
// getProfileUrl.
export interface ProfilePoint {
  // The vertical dimension's value, as the server lists it.
  level: string;
  value: number;
}

export interface ProfileResult {
  standardName?: string;
  units?: string;
  points: ProfilePoint[];
}

type DataNode = string | { [key: string]: DataNode };

interface ProfileResponseEntry {
  standard_name?: string;
  // "{}" rather than left out when unknown.
  units?: string | Record<string, never>;
  // A bare string when there's only one dimension.
  dims?: string | string[];
  data?: DataNode;
}

// Down a node's nesting to its value, taking the (only) key at each level -
// the other dimensions are each asked for at one value.
const valueOf = (node: DataNode | undefined): number | undefined => {
  let current = node;
  while (current && typeof current === 'object') {
    const keys = Object.keys(current);
    if (keys.length === 0) {
      return undefined;
    }
    current = current[keys[0]];
  }
  if (typeof current !== 'string') {
    return undefined;
  }
  const value = parseFloat(current);
  return Number.isFinite(value) ? value : undefined;
};

// ADAGUC's GetFeatureInfo JSON nests `data` once per dimension, in the
// order of `dims` - e.g. reference_time > model_level_number > time >
// value. Walks down to the vertical dimension's level and reads one value
// per key there. Points without a (numeric) value are left out; points come
// sorted by level when the levels are numbers.
export const parseProfileResponse = (
  json: unknown,
  verticalDimensionName: string,
): ProfileResult | undefined => {
  if (!Array.isArray(json) || json.length === 0) {
    return undefined;
  }
  const entry = json[0] as ProfileResponseEntry;
  const dims =
    typeof entry.dims === 'string' ? [entry.dims] : (entry.dims ?? []);
  const verticalIndex = dims.indexOf(verticalDimensionName);
  if (verticalIndex === -1) {
    return undefined;
  }
  let levelNode: DataNode | undefined = entry.data;
  for (let i = 0; i < verticalIndex; i += 1) {
    if (!levelNode || typeof levelNode !== 'object') {
      return undefined;
    }
    const keys = Object.keys(levelNode);
    levelNode = keys.length > 0 ? levelNode[keys[0]] : undefined;
  }
  if (!levelNode || typeof levelNode !== 'object') {
    return undefined;
  }
  const points = Object.entries(levelNode).flatMap(([level, node]) => {
    const value = valueOf(node);
    return value === undefined ? [] : [{ level, value }];
  });
  if (points.every((point) => Number.isFinite(Number(point.level)))) {
    points.sort((a, b) => Number(a.level) - Number(b.level));
  }
  return {
    standardName: entry.standard_name,
    units: typeof entry.units === 'string' ? entry.units : undefined,
    points,
  };
};
