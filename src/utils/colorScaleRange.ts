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
