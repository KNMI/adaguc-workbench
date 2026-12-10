import type { AdagucLayer } from '../store/types';
import { formatColorScaleRange } from './colorScaleRange';

// The extra query parameters a layer's own settings add to its requests:
// its colour range (see utils/colorScaleRange) and its STYLESHEET (see
// utils/styleSheet). Undefined for a layer without either.
type LayerSettings = Pick<AdagucLayer, 'colorScaleRange' | 'styleSheet'>;

const queryParamsByKey = new Map<string, Record<string, string>>();

// For webmap-react, which adds them to the layer's GetMap requests (see
// ReduxMapLayer). The same object for the same parameters: webmap-react
// sets a layer's source up anew when given another one, even with the same
// contents.
export const getLayerQueryParams = (
  layer: LayerSettings,
): Record<string, string> | undefined => {
  const params: Record<string, string> = {};
  if (layer.colorScaleRange) {
    params.COLORSCALERANGE = formatColorScaleRange(layer.colorScaleRange);
  }
  if (layer.styleSheet) {
    params.STYLESHEET = layer.styleSheet.encoded;
  }
  const key = JSON.stringify(params);
  if (key === '{}') {
    return undefined;
  }
  let cached = queryParamsByKey.get(key);
  if (!cached) {
    cached = params;
    queryParamsByKey.set(key, cached);
  }
  return cached;
};

// A request's url with them added, for the requests this app makes itself
// (the legend image).
export const withLayerQueryParams = (
  url: string,
  layer: LayerSettings,
): string => {
  const params = getLayerQueryParams(layer);
  if (!url || !params) {
    return url;
  }
  const query = Object.entries(params)
    .map(([key, value]) => `${key}=${encodeURIComponent(value)}`)
    .join('&');
  return `${url}${url.includes('?') ? '&' : '?'}${query}`;
};
