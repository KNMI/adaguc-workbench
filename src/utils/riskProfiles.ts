import { TimeDimensionLike, TimeRange } from './getTimeSeriesUrl';
import { TimeSeriesSeries } from './parseTimeSeriesResponse';
import { SERIES_COLORS } from './seriesColors';

// The dimension along which a layer offers several risk profiles: the
// probability (in %) of each of a set of conditions, e.g. KNMI's PASCAL
// layers' "Wind gusts gte 75 kmh.", "... gte 90 kmh.", and so on. The
// RiskProfiles subtab asks for every one of them over time (see
// getRiskProfileUrl) and stacks them in one chart.
export const RISK_PROFILE_DIMENSION_NAMES: ReadonlySet<string> = new Set([
  'risk_profile',
]);

// adaguc-server's own default for how many values one request may return
// (time steps times risk profiles). A server set up differently says so
// when it refuses a request - see RiskProfilePanel, which then asks again
// within that limit.
export const DEFAULT_QUERY_LIMIT = 512;

interface RiskProfileTimeRangeOptions {
  profileCount: number;
  queryLimit: number;
  // The layer's current time and, if it has one, reference (model run)
  // time.
  currentTime?: string;
  referenceTime?: string;
}

// The time range to ask for: as many steps as fit in the server's limit
// next to every risk profile - the whole dimension if that fits, otherwise
// the "page" of that many steps the layer's current time is on. Pages
// count from the reference time (the run's own start), so stepping through
// time only asks for new data when it leaves the page, and clicking a time
// in the chart never moves the chart itself.
export const getRiskProfileTimeRange = (
  timeDimension: TimeDimensionLike,
  {
    profileCount,
    queryLimit,
    currentTime,
    referenceTime,
  }: RiskProfileTimeRangeOptions,
): TimeRange => {
  const size = timeDimension.size();
  const steps = Math.max(1, Math.floor(queryLimit / Math.max(1, profileCount)));
  if (size <= steps) {
    return {
      start: timeDimension.getFirstValue(),
      end: timeDimension.getLastValue(),
    };
  }
  const indexOf = (value: string | undefined, fallback: number): number => {
    const index = value ? timeDimension.getIndexForValue(value, true) : NaN;
    return Number.isFinite(index)
      ? Math.max(0, Math.min(index, size - 1))
      : fallback;
  };
  const baseIndex = indexOf(referenceTime, 0);
  const currentIndex = indexOf(currentTime, baseIndex);
  const pageStart =
    baseIndex + Math.floor((currentIndex - baseIndex) / steps) * steps;
  const startIndex = Math.max(0, Math.min(pageStart, size - steps));
  return {
    start: String(timeDimension.getValueForIndex(startIndex)),
    end: String(timeDimension.getValueForIndex(startIndex + steps - 1)),
  };
};

const THRESHOLD_PATTERN = /^(.*?)\b(lte|lt|gte|gt)\s+(m?)(\d+(?:\.\d+)?)/i;

// Risk profiles that are one condition at rising thresholds ("Visibility lt
// 800 m.", "... lt 200 m.") - told from their names - ordered from the
// mildest to the most severe. Undefined for any other set of names. "m"
// in front of a number is a minus ("Wind chill lt m20 degrees.").
export const orderByThreshold = (names: string[]): string[] | undefined => {
  const parsed = names.map((name) => {
    const match = THRESHOLD_PATTERN.exec(name);
    return match
      ? {
          name,
          family: `${match[1]}${match[2]}`.toLowerCase(),
          isBelow: match[2].toLowerCase().startsWith('l'),
          threshold: (match[3] ? -1 : 1) * Number(match[4]),
        }
      : undefined;
  });
  const [first] = parsed;
  if (
    !first ||
    parsed.some((profile) => !profile || profile.family !== first.family)
  ) {
    return undefined;
  }
  return (parsed as Array<NonNullable<(typeof parsed)[number]>>)
    .sort((a, b) =>
      first.isBelow ? b.threshold - a.threshold : a.threshold - b.threshold,
    )
    .map((profile) => profile.name);
};

// The colours of weather warning codes, from the mildest to the most
// severe.
const WARNING_CODE_COLORS: ReadonlyArray<readonly [string, string]> = [
  ['green', '#3aa655'],
  ['yellow', '#f6d32d'],
  ['orange', '#f28a1e'],
  ['red', '#d62a23'],
];
const WARNING_CODE_PATTERN = /\b(green|yellow|orange|red)\b/i;
const getWarningCodeIndex = (name: string): number => {
  const code = WARNING_CODE_PATTERN.exec(name)?.[1].toLowerCase();
  return WARNING_CODE_COLORS.findIndex(([word]) => word === code);
};

// Risk profiles named after warning codes ("Road icing yellow.", "Road
// icing orange."), ordered from the mildest to the most severe. Undefined
// unless every name carries a code.
export const orderByWarningCode = (names: string[]): string[] | undefined => {
  const codes = names.map(getWarningCodeIndex);
  return names.length > 0 && codes.every((code) => code !== -1)
    ? names
        .map((name, index) => ({ name, code: codes[index] }))
        .sort((a, b) => a.code - b.code)
        .map(({ name }) => name)
    : undefined;
};

export interface RiskProfileBand {
  name: string;
  // The row keys of this band's height in the stack, and of the profile's
  // own probability.
  dataKey: string;
  valueKey: string;
  // Its place among all of the layer's risk profiles, which its colour
  // goes by - so a profile keeps its colour from one request to the next.
  colorIndex: number;
  // Nothing to see of it in the chart: 0 at every time.
  isZeroThroughout: boolean;
}

export interface RiskProfileChart {
  // One row per time: `time`, and per band its dataKey and valueKey.
  rows: Array<Record<string, number | string>>;
  // Every one of the layer's profiles, from the bottom of the stack to the
  // top.
  bands: RiskProfileBand[];
  profileCount: number;
  // Each profile contains the next, more severe one (a gust of 90 km/h is
  // also one of 75 km/h), so their probabilities can't be added up: the
  // most severe is at the bottom, and each band above it is only what its
  // own profile adds - its top edge is that profile's probability.
  // Otherwise the profiles are simply added up.
  isNested: boolean;
}

const EPSILON = 1e-6;

// Turns the profiles' time series into the stacked chart's rows and bands.
// Whether the profiles are nested is read from the data (each no more
// likely than the next milder one, at every time) unless `isNestedChoice`
// says which it is - the panel's checkbox.
export const buildRiskProfileChart = (
  series: TimeSeriesSeries[],
  isNestedChoice?: boolean,
): RiskProfileChart => {
  const names = series.map(({ seriesName }) => seriesName);
  const valuesByName = new Map(
    series.map(({ seriesName, points }) => [
      seriesName,
      new Map(points.map(({ time, value }) => [time, value])),
    ]),
  );
  const times = Array.from(
    new Set(series.flatMap(({ points }) => points.map(({ time }) => time))),
  ).sort();
  const valueOf = (name: string, time: string): number =>
    valuesByName.get(name)?.get(time) ?? 0;
  const totalOf = (name: string): number =>
    times.reduce((total, time) => total + valueOf(name, time), 0);

  // From the mildest to the most severe: by name if that says so (a
  // threshold, or a warning code), and otherwise from the most to the
  // least likely.
  const thresholdOrder = orderByThreshold(names) ?? orderByWarningCode(names);
  const mildestFirst =
    thresholdOrder ??
    [...names].sort(
      (a, b) =>
        totalOf(b) - totalOf(a) ||
        a.localeCompare(b, undefined, { numeric: true }),
    );
  const looksNested =
    names.length > 1 &&
    times.every((time) =>
      mildestFirst.every(
        (name, index) =>
          index === 0 ||
          valueOf(mildestFirst[index - 1], time) >=
            valueOf(name, time) - EPSILON,
      ),
    );
  const isNested = isNestedChoice ?? looksNested;

  // Bottom to top: the most severe first when nested or when the names give
  // an order, and otherwise simply as the server lists them.
  const stackOrder =
    isNested || thresholdOrder ? [...mildestFirst].reverse() : names;
  // Coloured from the mildest on where there is such an order (a colour
  // scheme may be a scale, see RISK_PROFILE_COLOR_SCHEMES), and otherwise
  // as the server lists them. By name alone if the names give the order:
  // a profile then keeps its colour whichever way they are stacked, and
  // whatever the data.
  const colorOrder = thresholdOrder ?? (isNested ? mildestFirst : names);
  const bands: RiskProfileBand[] = stackOrder.map((name) => {
    const colorIndex = colorOrder.indexOf(name);
    return {
      name,
      dataKey: `band${colorIndex}`,
      valueKey: `value${colorIndex}`,
      colorIndex,
      isZeroThroughout: times.every((time) => valueOf(name, time) <= EPSILON),
    };
  });
  const rows = times.map((time) => {
    const row: Record<string, number | string> = { time };
    // When nested: how far the stack has got, which is the highest
    // probability so far - simply the band below's, for data that really
    // are nested.
    let reached = 0;
    bands.forEach((band) => {
      const value = valueOf(band.name, time);
      row[band.valueKey] = value;
      row[band.dataKey] = isNested ? Math.max(0, value - reached) : value;
      reached = Math.max(reached, value);
    });
    return row;
  });
  return {
    rows,
    bands,
    profileCount: names.length,
    isNested,
  };
};

const mix = (from: string, to: string, fraction: number): string => {
  const channel = (hex: string, index: number): number =>
    parseInt(hex.slice(1 + index * 2, 3 + index * 2), 16);
  return `#${[0, 1, 2]
    .map((index) =>
      Math.round(
        channel(from, index) +
          (channel(to, index) - channel(from, index)) * fraction,
      )
        .toString(16)
        .padStart(2, '0'),
    )
    .join('')}`;
};

// The bands' colours, chosen to stay apart for viewers with a colour vision
// deficiency too - red-weak (protan) and green-weak (deutan) in particular,
// who see a red and a green of similar lightness as one colour. Any two of
// the nine, not just neighbours (bands of height 0 bring any two together),
// are at least 11.7 apart under either simulation and 19.5 in full colour
// vision (OKLab distance x 100, Machado et al.'s simulation at full
// severity; 8 is the usual target), and each stands out at 2:1 or more
// against both the light and the dark surface. Found by search under those
// constraints rather than picked by eye - when changing one, measure again.
export const RISK_PROFILE_COLORS: readonly string[] = [
  '#3488de', // blue
  '#9f2b06', // rust
  '#51cba2', // mint
  '#783fa4', // purple
  '#f1a529', // amber
  '#20615b', // deep teal
  '#c96791', // rose
  '#86881e', // olive
  '#c0abfe', // lavender
];

// One colour per profile from a fixed list: as it is, then (a layer can
// have more profiles than the list has colours) once more in a lighter
// tint, before starting over. Past the list itself the colours are no
// longer guaranteed to stay apart: the legend and the tooltip name them.
const fromPalette = (
  palette: readonly string[],
  colorIndex: number,
): string => {
  const index = colorIndex % (palette.length * 2);
  return index < palette.length
    ? palette[index]
    : mix(palette[index - palette.length], '#ffffff', 0.5);
};

// A colour along a scale, for profile `colorIndex` of `profileCount`: the
// mildest at its start, the most severe at its end, the others evenly in
// between (a single profile takes its middle).
const fromScale = (
  stops: readonly string[],
  colorIndex: number,
  profileCount: number,
): string => {
  const fraction =
    profileCount > 1
      ? Math.min(1, Math.max(0, colorIndex / (profileCount - 1)))
      : 0.5;
  const position = fraction * (stops.length - 1);
  const lower = Math.floor(position);
  return lower >= stops.length - 1
    ? stops[stops.length - 1]
    : mix(stops[lower], stops[lower + 1], position - lower);
};

// A colour out of a legend's own classes, for profile `colorIndex` of
// `profileCount`: exactly one of the classes' colours, spread evenly over
// them from the first to the last, while there are no more profiles than
// classes - and from the scale through them (see fromScale) beyond that.
const fromClasses = (
  classes: readonly string[],
  colorIndex: number,
  profileCount: number,
): string => {
  if (profileCount < 2 || profileCount > classes.length) {
    return fromScale(classes, colorIndex, profileCount);
  }
  const fraction = Math.min(1, Math.max(0, colorIndex / (profileCount - 1)));
  return classes[Math.round(fraction * (classes.length - 1))];
};

// The classes of the probability maps' legend (adaguc-server's
// "pascal-risks" style), from "5-10 %" to "> 90 %".
const PROBABILITY_CLASS_COLORS: readonly string[] = [
  '#b2eaff', // pale blue
  '#63c5eb', // blue
  '#c9e3bd', // pale green
  '#aac88e', // green
  '#ffdf00', // yellow
  '#fa9800', // orange
  '#e64a3d', // vermilion
  '#ca1122', // red
  '#aa1c6e', // magenta
  '#7c005d', // purple
];

// Scales run from the surface outwards: light to dark on a light surface,
// and the other way round on a dark one, so the most severe profile always
// stands out most.
const scale =
  (lightToDark: readonly string[]) =>
  (colorIndex: number, profileCount: number, isDarkMode: boolean): string =>
    fromScale(
      isDarkMode ? [...lightToDark].reverse() : lightToDark,
      colorIndex,
      profileCount,
    );

export interface RiskProfileColorScheme {
  id: string;
  label: string;
  // The colour of the profile at `colorIndex` (see RiskProfileBand) out of
  // `profileCount` - `name` being the profile's own, for a scheme that
  // goes by it.
  getColor: (
    colorIndex: number,
    profileCount: number,
    isDarkMode: boolean,
    name?: string,
  ) => string;
}

// The colour schemes the panel offers, the first being the default.
export const RISK_PROFILE_COLOR_SCHEMES: readonly RiskProfileColorScheme[] = [
  {
    id: 'colour-blind-safe',
    label: 'Colour-blind safe',
    getColor: (colorIndex) => fromPalette(RISK_PROFILE_COLORS, colorIndex),
  },
  {
    id: 'vivid',
    label: 'Vivid',
    getColor: (colorIndex) => fromPalette(SERIES_COLORS, colorIndex),
  },
  {
    // Matplotlib's viridis: one scale readable with any colour vision, and
    // in greyscale.
    id: 'viridis',
    label: 'Viridis scale',
    getColor: scale([
      '#fde725',
      '#addc30',
      '#5ec962',
      '#28ae80',
      '#21918c',
      '#2c728e',
      '#3b528b',
      '#472d7b',
      '#440154',
    ]),
  },
  {
    id: 'blues',
    label: 'Blue scale',
    getColor: scale([
      '#b6d5f8',
      '#84b9f3',
      '#519ced',
      '#257de0',
      '#1b64be',
      '#0f4a96',
      '#0b2f63',
    ]),
  },
  {
    // Yellow to dark red, like weather warnings - whichever the surface:
    // red is the severe end.
    id: 'warning',
    label: 'Yellow to red',
    getColor: (colorIndex, profileCount) =>
      fromScale(
        ['#f6d32d', '#f5a623', '#ee7b1c', '#e04a1a', '#c4221f', '#8f1325'],
        colorIndex,
        profileCount,
      ),
  },
  {
    // The warning codes' own colours: a profile named after one ("Road
    // icing orange.") gets exactly that colour, any other its place on the
    // scale from green to red. Green and red are hard to tell apart with a
    // red-green colour vision deficiency, so this is never the default.
    id: 'warning-codes',
    label: 'Green, yellow, orange, red',
    getColor: (colorIndex, profileCount, _isDarkMode, name) => {
      const code = name === undefined ? -1 : getWarningCodeIndex(name);
      return code !== -1
        ? WARNING_CODE_COLORS[code][1]
        : fromScale(
            WARNING_CODE_COLORS.map(([, color]) => color),
            colorIndex,
            profileCount,
          );
    },
  },
  {
    // The colours of a probability map's legend, from pale blue for the
    // mildest profile by way of green, yellow and red to purple for the
    // most severe - whichever the surface, as on the map.
    id: 'probability',
    label: 'Blue, green, yellow, red, purple',
    getColor: (colorIndex, profileCount) =>
      fromClasses(PROBABILITY_CLASS_COLORS, colorIndex, profileCount),
  },
];

export const DEFAULT_RISK_PROFILE_COLOR_SCHEME = RISK_PROFILE_COLOR_SCHEMES[0];
