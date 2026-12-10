// Everyday names for colours, to say in words what a swatch shows.

// The names on offer, each with a typical colour of that name (some with
// two). A colour is called after the nearest of these.
const NAMED_COLORS: ReadonlyArray<readonly [name: string, hex: string]> = [
  ['pale blue', '#b8e2fb'],
  ['light blue', '#74bdf0'],
  ['blue', '#2b7fdc'],
  ['dark blue', '#173f80'],
  ['teal', '#20807c'],
  ['teal', '#20615b'],
  ['mint', '#51cba2'],
  ['pale green', '#c9e3bd'],
  ['light green', '#a3cd86'],
  ['green', '#35964a'],
  ['dark green', '#1c5530'],
  ['lime', '#aedb32'],
  ['olive', '#86881e'],
  ['yellow', '#fadf22'],
  ['amber', '#f4ac25'],
  ['orange', '#f07d1b'],
  ['red-orange', '#e2491c'],
  ['rust', '#9f2b06'],
  ['brown', '#5d4037'],
  ['red', '#d0231f'],
  ['dark red', '#8f1325'],
  ['pink', '#eaa6c2'],
  ['rose', '#c96791'],
  ['magenta', '#aa1c6e'],
  ['purple', '#783fa4'],
  ['purple', '#7c005d'],
  ['dark purple', '#47105a'],
  ['lavender', '#c0abfe'],
  ['white', '#ffffff'],
  ['light grey', '#c4c4c4'],
  ['grey', '#6b6b6b'],
  ['black', '#101010'],
];

// OKLab coordinates of a "#rrggbb" colour: distances in it are close to
// the differences seen.
const toOklab = (hex: string): [number, number, number] => {
  const [r, g, b] = [0, 1, 2].map((index) => {
    const channel = parseInt(hex.slice(1 + index * 2, 3 + index * 2), 16) / 255;
    return channel <= 0.04045
      ? channel / 12.92
      : ((channel + 0.055) / 1.055) ** 2.4;
  });
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
};

const NAMED_OKLAB = NAMED_COLORS.map(
  ([name, hex]) => [name, toOklab(hex)] as const,
);

// The name of a "#rrggbb" colour, e.g. "blue" or "dark red".
export const getColorName = (hex: string): string => {
  const [l, a, b] = toOklab(hex);
  let nearestName = NAMED_OKLAB[0][0];
  let nearestDistance = Infinity;
  NAMED_OKLAB.forEach(([name, [namedL, namedA, namedB]]) => {
    const distance = (l - namedL) ** 2 + (a - namedA) ** 2 + (b - namedB) ** 2;
    if (distance < nearestDistance) {
      nearestName = name;
      nearestDistance = distance;
    }
  });
  return nearestName;
};

// As many names as fit a label.
const MAX_NAMES = 5;

// A row of colours in words: "Blue" for a single one, "Yellow, orange, red"
// for a few - neighbours of the same name said once, and of more than a
// handful only some, from the first to the last.
export const describeColors = (colors: readonly string[]): string => {
  const names = colors
    .map(getColorName)
    .filter((name, index, all) => name !== all[index - 1]);
  const said =
    names.length > MAX_NAMES
      ? Array.from(
          { length: MAX_NAMES },
          (_, position) =>
            names[
              Math.round((position * (names.length - 1)) / (MAX_NAMES - 1))
            ],
        )
      : names;
  const text = said.join(', ');
  return text.charAt(0).toUpperCase() + text.slice(1);
};
