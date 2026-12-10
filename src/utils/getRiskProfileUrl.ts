import { MapLocation } from '@opengeoweb/webmap-react';
import { AdagucLayer } from '../store/types';
import { getWMLayer } from './getWMLayer';
import { getTimeSeriesUrl } from './getTimeSeriesUrl';
import { requestedDimensionValue } from './requestedDimensionValue';
import {
  DEFAULT_QUERY_LIMIT,
  RISK_PROFILE_DIMENSION_NAMES,
  getRiskProfileTimeRange,
} from './riskProfiles';

const REFERENCE_TIME_DIMENSION = 'reference_time';

// Whether the layer offers risk profiles at all (see riskProfiles.ts).
export const hasRiskProfiles = (layer: AdagucLayer): boolean =>
  !!getWMLayer(layer.id)
    ?.getDimensions()
    .some((dimension) => RISK_PROFILE_DIMENSION_NAMES.has(dimension.name));

// A GetFeatureInfo request, as JSON, for every one of the layer's risk
// profiles at the given point, over as much time as the server's limit
// (`queryLimit` values in one request) allows around the layer's current
// time - see getRiskProfileTimeRange. Its other dimensions stay as they are
// set. Undefined for a layer without risk profiles or without time.
export const getRiskProfileUrl = (
  layer: AdagucLayer,
  mapPinLocation: MapLocation,
  queryLimit: number = DEFAULT_QUERY_LIMIT,
): string | undefined => {
  const dimensions = getWMLayer(layer.id)?.getDimensions() ?? [];
  const timeDimension = dimensions.find(({ name }) => name === 'time');
  const profileDimension = dimensions.find(({ name }) =>
    RISK_PROFILE_DIMENSION_NAMES.has(name),
  );
  if (!timeDimension || !profileDimension) {
    return undefined;
  }
  const referenceTimeDimension = dimensions.find(
    ({ name }) => name === REFERENCE_TIME_DIMENSION,
  );
  return getTimeSeriesUrl(
    layer,
    mapPinLocation,
    undefined,
    getRiskProfileTimeRange(timeDimension, {
      profileCount: profileDimension.size(),
      queryLimit,
      currentTime: requestedDimensionValue(timeDimension, layer.dimensions),
      referenceTime: referenceTimeDimension
        ? requestedDimensionValue(referenceTimeDimension, layer.dimensions)
        : undefined,
    }),
    RISK_PROFILE_DIMENSION_NAMES,
  );
};
