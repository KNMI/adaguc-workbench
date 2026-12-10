// A layer's own colour scale range: the values its colours run between,
// instead of the range its style has by default. Asked of the WMS server
// with the COLORSCALERANGE parameter (an ncWMS extension, which
// adaguc-server follows).
export interface ColorScaleRange {
  min: number;
  max: number;
}

// The range typed into two fields, or undefined when either isn't a number.
export const parseColorScaleRange = (
  min: string,
  max: string,
): ColorScaleRange | undefined => {
  const range = { min: Number(min), max: Number(max) };
  return min.trim() !== '' &&
    max.trim() !== '' &&
    Number.isFinite(range.min) &&
    Number.isFinite(range.max)
    ? range
    : undefined;
};

export const formatColorScaleRange = ({ min, max }: ColorScaleRange): string =>
  `${min},${max}`;

const queryParamsByRange = new Map<string, Record<string, string>>();

// The extra query parameters of a layer with this range - for webmap-react,
// which adds them to the layer's GetMap requests (see ReduxMapLayer). The
// same object for the same range: webmap-react sets a layer up anew when
// given another one, even with the same contents.
export const getColorScaleRangeQueryParams = (
  range: ColorScaleRange | undefined,
): Record<string, string> | undefined => {
  if (!range) {
    return undefined;
  }
  const value = formatColorScaleRange(range);
  let queryParams = queryParamsByRange.get(value);
  if (!queryParams) {
    queryParams = { COLORSCALERANGE: value };
    queryParamsByRange.set(value, queryParams);
  }
  return queryParams;
};

// A request's url with the range added to it, for the requests this app
// makes itself (the legend image).
export const withColorScaleRange = (
  url: string,
  range: ColorScaleRange | undefined,
): string =>
  url && range
    ? `${url}${url.includes('?') ? '&' : '?'}COLORSCALERANGE=${formatColorScaleRange(range)}`
    : url;
