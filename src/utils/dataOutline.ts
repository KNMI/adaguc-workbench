import proj4 from 'proj4';
import { get as getOlProjection, transform } from 'ol/proj';
import { projectLine } from './graticule';
import { makeGoodServiceLink } from './makeGoodServiceLink';
import { WCSCoverage, parseDescribeCoverage } from './parseDescribeCoverage';
import { xmlToJson } from './xmlToJson';

// The outline of a data layer on the map: the edge of its grid, in the
// shape that grid really has on the map - a rotated or a polar grid is no
// rectangle there.
//
// Only an adaguc-server can be asked for that: the grid and its projection
// come from the service's WCS DescribeCoverage, which other WMS servers
// (GeoServer, ...) don't answer at the same address, or not in this form.
// So everything here answers "don't know" (null) rather than guess, at
// which the outline becomes the layer's bounding box from its WMS
// capabilities - which every server gives.

type Coordinate = number[];

const LON_LAT = 'EPSG:4326';
// How adaguc-server names a projection that has no code: the proj4
// definition itself, url encoded.
const PROJ4_PREFIX = 'PROJ4:';
// How many straight pieces each side of the grid is drawn with.
const PIECES_PER_SIDE = 64;
// A server that doesn't answer shouldn't keep the outline waiting.
const DESCRIBE_COVERAGE_TIMEOUT_MS = 15000;

export interface DataOutline {
  // The lines to draw, in the view's projection.
  pieces: Coordinate[][];
  // The grid's own edge - rather than only the layer's bounding box.
  isFootprint: boolean;
}

// PROJ takes a rotated pole's longitude to be 0 when it is left out - as
// adaguc-server does for a rotated lat/lon grid - where proj4js insists
// on being given one.
const withProjDefaults = (definition: string): string =>
  /\+proj=ob_tran\b/.test(definition) &&
  /\+o_lat_p=/.test(definition) &&
  !/\+o_lon_p=/.test(definition)
    ? `${definition} +o_lon_p=0`
    : definition;

// From the grid's own coordinates to lon/lat. Null for a projection the
// viewer doesn't know; throws for a definition proj4 can't read.
const lonLatConverter = (
  nativeCRS: string,
): ((point: Coordinate) => Coordinate) | null => {
  if (nativeCRS.startsWith(PROJ4_PREFIX)) {
    const converter = proj4(
      withProjDefaults(
        decodeURIComponent(nativeCRS.slice(PROJ4_PREFIX.length)),
      ),
    );
    return (point) => converter.inverse([point[0], point[1]]);
  }
  return getOlProjection(nativeCRS)
    ? (point) => transform(point, nativeCRS, LON_LAT)
    : null;
};

// The grid's area in its own projection, [minX, minY, maxX, maxY] - only
// when the service's two descriptions of it agree: the area it lists for
// the native projection, and the grid itself (origin, cell size, number of
// cells). That they do is what shows the "native projection" really is
// the grid's: where it is missing or something else, they are far apart.
const getNativeBox = (coverage: WCSCoverage): number[] | null => {
  const envelope = coverage.supportedProjections.find(
    (projection) => projection.srs === coverage.nativeCRS,
  )?.bbox;
  if (!envelope) {
    return null;
  }
  const box = [
    Math.min(envelope.left, envelope.right),
    Math.min(envelope.bottom, envelope.top),
    Math.max(envelope.left, envelope.right),
    Math.max(envelope.bottom, envelope.top),
  ];
  const width = box[2] - box[0];
  const height = box[3] - box[1];
  if (!(width > 0) || !(height > 0)) {
    return null;
  }

  const originX = parseFloat(coverage.originX);
  const originY = parseFloat(coverage.originY);
  const endX = originX + coverage.cellsizeX * coverage.width;
  const endY = originY + coverage.cellsizeY * coverage.height;
  const grid = [
    Math.min(originX, endX),
    Math.min(originY, endY),
    Math.max(originX, endX),
    Math.max(originY, endY),
  ];
  // Within a cell and a half (an origin given as the first cell's centre
  // is half a cell off), or within a hundredth of the grid's size (cell
  // sizes are given rounded, which adds up over many cells).
  const agrees = (side: number, cellsize: number, size: number): boolean =>
    Math.abs(box[side] - grid[side]) <=
    Math.max(1.5 * Math.abs(cellsize), 0.01 * size);
  return agrees(0, coverage.cellsizeX, width) &&
    agrees(2, coverage.cellsizeX, width) &&
    agrees(1, coverage.cellsizeY, height) &&
    agrees(3, coverage.cellsizeY, height)
    ? box
    : null;
};

// Once around the box, each side in PIECES_PER_SIDE steps, ending where it
// started.
const ringAround = ([left, bottom, right, top]: number[]): Coordinate[] => {
  const corners = [
    [left, bottom],
    [right, bottom],
    [right, top],
    [left, top],
    [left, bottom],
  ];
  const ring: Coordinate[] = [corners[0]];
  for (let side = 0; side < 4; side += 1) {
    const [fromX, fromY] = corners[side];
    const [toX, toY] = corners[side + 1];
    for (let step = 1; step <= PIECES_PER_SIDE; step += 1) {
      const fraction = step / PIECES_PER_SIDE;
      ring.push([
        fromX + (toX - fromX) * fraction,
        fromY + (toY - fromY) * fraction,
      ]);
    }
  }
  return ring;
};

// The edge of a coverage's grid, as lon/lat points once around it. Null
// when it can't be told with confidence - see getNativeBox, and below.
export const getFootprintLonLats = (
  coverage: WCSCoverage,
): Coordinate[] | null => {
  try {
    const box = getNativeBox(coverage);
    const toLonLat = box && lonLatConverter(coverage.nativeCRS);
    if (!box || !toLonLat) {
      return null;
    }
    const lonLats = ringAround(box).map(toLonLat);
    // Part of the grid's edge is not on the globe - as the corners of a
    // geostationary satellite's image are.
    if (!lonLats.every((lonLat) => lonLat.every(Number.isFinite))) {
      return null;
    }
    // A last check on the projection itself: the edge has to lie between
    // the latitudes the service says the coverage spans. A projection
    // understood differently here than by the server (other units, other
    // defaults) ends up somewhere else entirely.
    if (coverage.lonLatBbox) {
      const south = Math.min(
        coverage.lonLatBbox.bottom,
        coverage.lonLatBbox.top,
      );
      const north = Math.max(
        coverage.lonLatBbox.bottom,
        coverage.lonLatBbox.top,
      );
      const tolerance = Math.max(0.5, 0.05 * (north - south));
      if (
        !lonLats.every(
          ([, lat]) => lat >= south - tolerance && lat <= north + tolerance,
        )
      ) {
        return null;
      }
    }
    // Longitudes counted on past 180 where the edge crosses the date line,
    // rather than jumping back to -180: that keeps it one line.
    let previousLon = lonLats[0][0];
    return lonLats.map(([lon, lat]) => {
      previousLon = lon + 360 * Math.round((previousLon - lon) / 360);
      return [previousLon, Math.max(-90, Math.min(90, lat))];
    });
  } catch {
    return null;
  }
};

// Asks a layer's service for its grid (see getFootprintLonLats). Null when
// the service answered, but not with a grid that can be drawn - which is
// what any server other than an adaguc-server does. Throws when it didn't
// answer at all.
export const fetchFootprintLonLats = async (
  serviceUrl: string,
  layerName: string,
): Promise<Coordinate[] | null> => {
  const controller = new AbortController();
  const timeout = setTimeout(() => {
    controller.abort();
  }, DESCRIBE_COVERAGE_TIMEOUT_MS);
  try {
    const response = await fetch(
      `${makeGoodServiceLink(serviceUrl)}SERVICE=WCS&REQUEST=DescribeCoverage&COVERAGE=${encodeURIComponent(layerName)}`,
      { signal: controller.signal },
    );
    const text = await response.text();
    if (!response.ok) {
      return null;
    }
    try {
      const xml = new DOMParser().parseFromString(text, 'text/xml');
      return getFootprintLonLats(
        parseDescribeCoverage(xmlToJson(xml), serviceUrl),
      );
    } catch {
      // Not a coverage description: an error report, a web page, ...
      return null;
    }
  } finally {
    clearTimeout(timeout);
  }
};

const isUsableExtent = (extent: number[] | undefined): extent is number[] =>
  !!extent &&
  extent.length === 4 &&
  extent.every(Number.isFinite) &&
  extent[2] > extent[0] &&
  extent[3] > extent[1];

// What to draw for a layer, in the view's projection: its grid's edge when
// that is known (and this projection can show it), or else its bounding
// box - `getBoundingBox` gives that one in the view's projection, as
// [minX, minY, maxX, maxY]. Null when there is neither.
export const getDataOutline = (
  footprintLonLats: Coordinate[] | null,
  getBoundingBox: () => number[] | undefined,
  srs: string,
): DataOutline | null => {
  if (footprintLonLats) {
    const pieces = projectLine(footprintLonLats, srs);
    if (pieces.length > 0) {
      return { pieces, isFootprint: true };
    }
  }
  let extent: number[] | undefined;
  try {
    extent = getBoundingBox();
  } catch {
    return null;
  }
  if (!isUsableExtent(extent)) {
    return null;
  }
  const [minX, minY, maxX, maxY] = extent;
  return {
    pieces: [
      [
        [minX, minY],
        [maxX, minY],
        [maxX, maxY],
        [minX, maxY],
        [minX, minY],
      ],
    ],
    isFootprint: false,
  };
};
