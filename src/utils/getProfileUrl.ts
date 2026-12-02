import { ImageWMS } from 'ol/source';
import { getCorrectWMSDimName, getMapDimURL } from '@opengeoweb/webmap';
import { MapLocation } from '@opengeoweb/webmap-react';
import { getWMLayer } from './getWMLayer';
import { AdagucLayer } from '../store/types';
import { dimensionsWithValues } from './dimensionsWithValues';

// A GetFeatureInfo request (JSON) for one point, asking for every value of
// the layer's vertical dimension ("*"), and the current value of all its
// other dimensions - the layer's profile (sounding) there.
export const getProfileUrl = (
  layer: AdagucLayer,
  mapPinLocation: MapLocation,
  verticalDimensionName: string,
): string | undefined => {
  const wmLayer = getWMLayer(layer.id);
  if (!wmLayer || !mapPinLocation || !wmLayer.getmapURL) {
    return undefined;
  }
  const { projectionX, projectionY, resolution } = mapPinLocation;
  if (
    projectionX === undefined ||
    projectionY === undefined ||
    resolution === undefined
  ) {
    return undefined;
  }
  const source = new ImageWMS({
    url: wmLayer.getmapURL,
    params: { LAYERS: wmLayer.getLayerName() },
  });
  const url = source.getFeatureInfoUrl(
    [projectionX, projectionY],
    resolution,
    mapPinLocation.srs,
    { INFO_FORMAT: 'application/json' },
  );
  if (!url) {
    return undefined;
  }
  const dimensionParams = getMapDimURL(
    wmLayer,
    dimensionsWithValues(layer.dimensions),
  );
  dimensionParams.set(getCorrectWMSDimName(verticalDimensionName), '*');
  return `${url}&${dimensionParams.toString()}`;
};

// The same profile request for another layer of the same service - for the
// layers drawn together with it in a sounding.
export const withLayerName = (
  profileUrl: string,
  layerName: string,
): string => {
  const url = new URL(profileUrl);
  url.searchParams.set('LAYERS', layerName);
  url.searchParams.set('QUERY_LAYERS', layerName);
  return url.toString();
};
