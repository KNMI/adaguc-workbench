import { TimeDimensionLike } from './getTimeSeriesUrl';
import { TimeSeriesSeries } from './parseTimeSeriesResponse';
import {
  DEFAULT_RISK_PROFILE_COLOR_SCHEME,
  RISK_PROFILE_COLORS,
  RISK_PROFILE_COLOR_SCHEMES,
  buildRiskProfileChart,
  getRiskProfileTimeRange,
  orderByThreshold,
  orderByWarningCode,
} from './riskProfiles';

// A time dimension of t0, t1, ... - with a value it doesn't have at -1, as
// opengeoweb's own does.
const makeTimeDimension = (length: number): TimeDimensionLike => {
  const values = Array.from({ length }, (_, i) => `t${i}`);
  return {
    size: () => values.length,
    getFirstValue: () => values[0],
    getLastValue: () => values[values.length - 1],
    getIndexForValue: (value: string) => values.indexOf(value),
    getValueForIndex: (index: number) => values[index],
  };
};

const series = (seriesName: string, values: number[]): TimeSeriesSeries => ({
  seriesName,
  points: values.map((value, index) => ({ time: `t${index}`, value })),
});

describe('getRiskProfileTimeRange', () => {
  it('asks for the whole time dimension when that fits in the limit next to every profile', () => {
    expect(
      getRiskProfileTimeRange(makeTimeDimension(100), {
        profileCount: 5,
        queryLimit: 512,
        currentTime: 't40',
      }),
    ).toEqual({ start: 't0', end: 't99' });
  });

  it('otherwise asks for the page of steps the current time is on, counted from the reference time', () => {
    const range = (currentTime: string) =>
      getRiskProfileTimeRange(makeTimeDimension(500), {
        // 512 / 9 profiles: 56 steps to a page.
        profileCount: 9,
        queryLimit: 512,
        currentTime,
        referenceTime: 't150',
      });

    // Anywhere on a page gives that same page: stepping through time, or
    // clicking a time in the chart, doesn't move it.
    expect(range('t150')).toEqual({ start: 't150', end: 't205' });
    expect(range('t205')).toEqual({ start: 't150', end: 't205' });
    expect(range('t206')).toEqual({ start: 't206', end: 't261' });
    // Before the reference time: the page before it.
    expect(range('t149')).toEqual({ start: 't94', end: 't149' });
  });

  it('keeps a page within the dimension at either end', () => {
    const range = (currentTime: string) =>
      getRiskProfileTimeRange(makeTimeDimension(500), {
        profileCount: 9,
        queryLimit: 512,
        currentTime,
        referenceTime: 't150',
      });

    expect(range('t499')).toEqual({ start: 't444', end: 't499' });
    expect(range('t0')).toEqual({ start: 't0', end: 't55' });
  });

  it('counts pages from the start without a reference time, and starts there without a usable current time', () => {
    const dimension = makeTimeDimension(500);
    const options = { profileCount: 4, queryLimit: 512 };

    expect(
      getRiskProfileTimeRange(dimension, { ...options, currentTime: 't130' }),
    ).toEqual({ start: 't128', end: 't255' });
    expect(getRiskProfileTimeRange(dimension, options)).toEqual({
      start: 't0',
      end: 't127',
    });
  });
});

describe('orderByThreshold', () => {
  it('orders one condition at several thresholds from the mildest to the most severe, either way round', () => {
    expect(
      orderByThreshold([
        'Wind gusts gte 100 kmh.',
        'Wind gusts gte 120 kmh.',
        'Wind gusts gte 75 kmh.',
        'Wind gusts gte 90 kmh.',
      ]),
    ).toEqual([
      'Wind gusts gte 75 kmh.',
      'Wind gusts gte 90 kmh.',
      'Wind gusts gte 100 kmh.',
      'Wind gusts gte 120 kmh.',
    ]);
    expect(
      orderByThreshold([
        'Visibility lt 10 m.',
        'Visibility lt 1500 m.',
        'Visibility lt 200 m.',
      ]),
    ).toEqual([
      'Visibility lt 1500 m.',
      'Visibility lt 200 m.',
      'Visibility lt 10 m.',
    ]);
  });

  it('reads "m" in front of a number as a minus, and only the threshold itself as the number', () => {
    expect(
      orderByThreshold([
        'Wind chill lt m20 degrees.',
        'Wind chill lt m15 degrees.',
      ]),
    ).toEqual(['Wind chill lt m15 degrees.', 'Wind chill lt m20 degrees.']);
    expect(
      orderByThreshold([
        'WBGT gte 18 C. Heat Force 3.',
        'WBGT gte 16 C. Heat Force 2.',
      ]),
    ).toEqual(['WBGT gte 16 C. Heat Force 2.', 'WBGT gte 18 C. Heat Force 3.']);
  });

  it('gives no order for anything else', () => {
    expect(
      orderByThreshold(['Road icing orange.', 'Road icing yellow.']),
    ).toBeUndefined();
    // Two conditions, not one.
    expect(
      orderByThreshold([
        'Wind shear 0 to 3000 m gte 25 kt.',
        'Wind shear 0 to 6000 m gte 25 kt.',
      ]),
    ).toBeUndefined();
    expect(
      orderByThreshold(['Snowdrift', 'Snowfall 1H gte 3 cm']),
    ).toBeUndefined();
  });
});

describe('orderByWarningCode', () => {
  it('orders profiles named after warning codes from the mildest to the most severe', () => {
    expect(
      orderByWarningCode([
        'Road icing orange.',
        'Road icing red.',
        'Road icing yellow.',
      ]),
    ).toEqual(['Road icing yellow.', 'Road icing orange.', 'Road icing red.']);
  });

  it('gives no order unless every name carries a code', () => {
    expect(
      orderByWarningCode(['Road icing orange.', 'Snowdrift']),
    ).toBeUndefined();
    expect(orderByWarningCode(['Reduced visibility'])).toBeUndefined();
    expect(orderByWarningCode([])).toBeUndefined();
  });
});

describe('buildRiskProfileChart', () => {
  it('stacks nested profiles from the most severe up, each band only what its profile adds', () => {
    const chart = buildRiskProfileChart([
      series('Wind gusts gte 100 kmh.', [0, 10, 0]),
      series('Wind gusts gte 120 kmh.', [0, 0, 0]),
      series('Wind gusts gte 75 kmh.', [20, 60, 8]),
      series('Wind gusts gte 90 kmh.', [0, 25, 8]),
    ]);

    expect(chart.isNested).toBe(true);
    expect(chart.profileCount).toBe(4);
    // All four are there, coloured by their place from the mildest on -
    // also the one there's nothing to see of.
    expect(
      chart.bands.map(({ name, colorIndex, isZeroThroughout }) => [
        name,
        colorIndex,
        isZeroThroughout,
      ]),
    ).toEqual([
      ['Wind gusts gte 120 kmh.', 3, true],
      ['Wind gusts gte 100 kmh.', 2, false],
      ['Wind gusts gte 90 kmh.', 1, false],
      ['Wind gusts gte 75 kmh.', 0, false],
    ]);
    const [, severe, middle, mild] = chart.bands;
    // The band heights add up to the mildest profile's own probability...
    expect(
      chart.rows.map((row) => [
        row[severe.dataKey],
        row[middle.dataKey],
        row[mild.dataKey],
      ]),
    ).toEqual([
      [0, 0, 20],
      [10, 15, 35],
      [0, 8, 0],
    ]);
    // ...and each profile's own probability is kept next to it.
    expect(
      chart.rows.map((row) => [
        row.time,
        row[severe.valueKey],
        row[middle.valueKey],
        row[mild.valueKey],
      ]),
    ).toEqual([
      ['t0', 0, 0, 20],
      ['t1', 10, 25, 60],
      ['t2', 0, 8, 8],
    ]);
  });

  it('stacks profiles named after warning codes from the most severe up, and colours them from the mildest on, nested or not', () => {
    const icing = [
      series('Road icing orange.', [50]),
      series('Road icing yellow.', [90]),
    ];

    [true, false].forEach((isNested) => {
      const chart = buildRiskProfileChart(icing, isNested);
      expect(
        chart.bands.map(({ name, colorIndex }) => [name, colorIndex]),
      ).toEqual([
        ['Road icing orange.', 1],
        ['Road icing yellow.', 0],
      ]);
    });
  });

  it('finds nesting in the data where the names do not tell', () => {
    const chart = buildRiskProfileChart([
      series('Heavy thunderstorms.', [0, 4]),
      series('Mild thunderstorms.', [2, 10]),
    ]);

    expect(chart.isNested).toBe(true);
    expect(chart.bands.map(({ name }) => name)).toEqual([
      'Heavy thunderstorms.',
      'Mild thunderstorms.',
    ]);
    expect(chart.rows.map((row) => row[chart.bands[1].dataKey])).toEqual([
      2, 6,
    ]);
  });

  it('adds up profiles that are not nested, as the server lists them', () => {
    const chart = buildRiskProfileChart([
      series('convection mode pulse storm', [30, 0]),
      series('convection mode single cell', [0, 0]),
      series('convection mode supercell', [10, 40]),
    ]);

    expect(chart.isNested).toBe(false);
    expect(
      chart.bands.map(({ name, colorIndex, isZeroThroughout }) => [
        name,
        colorIndex,
        isZeroThroughout,
      ]),
    ).toEqual([
      ['convection mode pulse storm', 0, false],
      ['convection mode single cell', 1, true],
      ['convection mode supercell', 2, false],
    ]);
    expect(
      chart.rows.map((row) => chart.bands.map((band) => row[band.dataKey])),
    ).toEqual([
      [30, 0, 10],
      [0, 0, 40],
    ]);
  });

  it('stacks either way when told to, whatever the data look like, each profile keeping its colour', () => {
    const gusts = [
      series('Wind gusts gte 75 kmh.', [60]),
      series('Wind gusts gte 90 kmh.', [25]),
    ];
    const added = buildRiskProfileChart(gusts, false);
    const nested = buildRiskProfileChart(gusts, true);

    // Added up in full, in the same order: the most severe at the bottom.
    expect(added.isNested).toBe(false);
    expect(
      added.bands.map((band) => [band.name, added.rows[0][band.dataKey]]),
    ).toEqual([
      ['Wind gusts gte 90 kmh.', 25],
      ['Wind gusts gte 75 kmh.', 60],
    ]);
    expect(
      nested.bands.map((band) => [band.name, nested.rows[0][band.dataKey]]),
    ).toEqual([
      ['Wind gusts gte 90 kmh.', 25],
      ['Wind gusts gte 75 kmh.', 35],
    ]);
    expect(nested.isNested).toBe(true);
    const colorOf = (chart: typeof added) =>
      Object.fromEntries(
        chart.bands.map(({ name, colorIndex }) => [name, colorIndex]),
      );
    expect(colorOf(added)).toEqual(colorOf(nested));
  });

  it('stacks profiles that do not really contain each other up to the most likely one so far, when told they do', () => {
    // 3000 m shear is more likely here than the "milder" 6000 m one.
    const chart = buildRiskProfileChart(
      [series('shear a', [40, 10]), series('shear b', [30, 50])],
      true,
    );

    // Bottom to top: the less likely overall first.
    expect(chart.bands.map(({ name }) => name)).toEqual(['shear a', 'shear b']);
    expect(
      chart.rows.map((row) => chart.bands.map((band) => row[band.dataKey])),
    ).toEqual([
      // b adds nothing to a's 40...
      [40, 0],
      // ...and 40 to its 10: the bar ends at the highest of the two.
      [10, 40],
    ]);
    // Each profile's own probability is kept as it is.
    expect(chart.rows[0][chart.bands[1].valueKey]).toBe(30);
  });

  it('does not take a threshold order for granted when the data go against it', () => {
    const chart = buildRiskProfileChart([
      series('Wind gusts gte 75 kmh.', [10]),
      series('Wind gusts gte 90 kmh.', [30]),
    ]);

    expect(chart.isNested).toBe(false);
    expect(
      chart.bands.map((band) => [band.name, chart.rows[0][band.dataKey]]),
    ).toEqual([
      ['Wind gusts gte 90 kmh.', 30],
      ['Wind gusts gte 75 kmh.', 10],
    ]);
  });

  it('keeps every profile and every time when all are 0 throughout, and has nothing at all without data', () => {
    const allZero = buildRiskProfileChart([
      series('Heavy thunderstorms.', [0, 0]),
      series('Mild thunderstorms.', [0, 0]),
    ]);
    expect(
      allZero.bands.map(({ isZeroThroughout }) => isZeroThroughout),
    ).toEqual([true, true]);
    expect(allZero.rows).toHaveLength(2);

    expect(buildRiskProfileChart([]).rows).toEqual([]);
  });
});

describe('RISK_PROFILE_COLOR_SCHEMES', () => {
  const scheme = (id: string) => {
    const found = RISK_PROFILE_COLOR_SCHEMES.find(
      (candidate) => candidate.id === id,
    );
    if (!found) {
      throw new Error(`no colour scheme ${id}`);
    }
    return found;
  };

  it('offers the colour-blind safe scheme first, as the default', () => {
    expect(DEFAULT_RISK_PROFILE_COLOR_SCHEME.id).toBe('colour-blind-safe');
    expect(RISK_PROFILE_COLOR_SCHEMES.map(({ label }) => label)).toEqual([
      'Colour-blind safe',
      'Vivid',
      'Viridis scale',
      'Blue scale',
      'Yellow to red',
      'Green, yellow, orange, red',
      'Blue, green, yellow, red, purple',
    ]);
  });

  it("gives each of a layer's nine profiles a colour of its own, in every scheme", () => {
    RISK_PROFILE_COLOR_SCHEMES.forEach(({ getColor }) => {
      [false, true].forEach((isDarkMode) => {
        const colors = Array.from({ length: 9 }, (_, index) =>
          getColor(index, 9, isDarkMode),
        );
        expect(new Set(colors).size).toBe(9);
        colors.forEach((color) => {
          expect(color).toMatch(/^#[0-9a-f]{6}$/);
        });
      });
    });
  });

  it('takes a list of colours as it is, then in lighter tints, before starting over', () => {
    const { getColor } = scheme('colour-blind-safe');

    expect(RISK_PROFILE_COLORS).toHaveLength(9);
    expect(getColor(0, 20, false)).toBe('#3488de');
    expect(getColor(8, 20, false)).toBe('#c0abfe');
    // Halfway to white.
    expect(getColor(9, 20, false)).toBe('#9ac4ef');
    expect(getColor(18, 20, false)).toBe('#3488de');
  });

  it('runs a scale from the mildest profile to the most severe, away from the surface, whatever their number', () => {
    const { getColor } = scheme('viridis');

    // Light: the lightest for the mildest, the darkest for the most severe.
    expect(getColor(0, 4, false)).toBe('#fde725');
    expect(getColor(3, 4, false)).toBe('#440154');
    // Dark: the other way round.
    expect(getColor(0, 4, true)).toBe('#440154');
    expect(getColor(3, 4, true)).toBe('#fde725');
    // A single profile takes the middle.
    expect(getColor(0, 1, false)).toBe('#21918c');
  });

  it("gives a profile named after a warning code that code's own colour, and any other its place from green to red", () => {
    const { getColor } = scheme('warning-codes');

    // Whatever their place among the layer's profiles.
    expect(getColor(0, 2, false, 'Road icing orange.')).toBe('#f28a1e');
    expect(getColor(1, 2, false, 'Road icing yellow.')).toBe('#f6d32d');
    expect(getColor(1, 2, true, 'Road icing yellow.')).toBe('#f6d32d');
    // "red" only as a word of its own.
    expect(getColor(0, 4, false, 'Reduced visibility')).toBe('#3aa655');
    // Four unnamed profiles: the four codes, from the mildest on.
    expect(
      [0, 1, 2, 3].map((index) => getColor(index, 4, false, 'Wind gusts')),
    ).toEqual(['#3aa655', '#f6d32d', '#f28a1e', '#d62a23']);
    expect(getColor(0, 1, false)).toBe('#f4af26');
  });

  it("gives the profiles the probability legend's own colours, from pale blue to purple, on either surface", () => {
    const { getColor } = scheme('probability');
    const colorsOf = (count: number, isDarkMode = false): string[] =>
      Array.from({ length: count }, (_, index) =>
        getColor(index, count, isDarkMode),
      );

    // As many profiles as the legend has classes: each of them, in order.
    expect(colorsOf(10)).toEqual([
      '#b2eaff',
      '#63c5eb',
      '#c9e3bd',
      '#aac88e',
      '#ffdf00',
      '#fa9800',
      '#e64a3d',
      '#ca1122',
      '#aa1c6e',
      '#7c005d',
    ]);
    // Fewer: still the legend's own colours, spread from its first to its
    // last.
    expect(colorsOf(4)).toEqual(['#b2eaff', '#aac88e', '#e64a3d', '#7c005d']);
    expect(colorsOf(4, true)).toEqual(colorsOf(4));
    // More: in between them too, each profile still its own colour.
    expect(new Set(colorsOf(18)).size).toBe(18);
  });

  it('keeps red for the most severe in the warning colours, on either surface', () => {
    const { getColor } = scheme('warning');

    expect(getColor(0, 3, false)).toBe('#f6d32d');
    expect(getColor(2, 3, false)).toBe('#8f1325');
    expect(getColor(2, 3, true)).toBe('#8f1325');
  });
});
