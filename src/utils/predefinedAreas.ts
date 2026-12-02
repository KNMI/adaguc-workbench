import { Bbox } from '@opengeoweb/webmap';
import { projections } from './projections';
import { fitBboxToAspectRatio } from './fitBboxToAspectRatio';

export type PredefinedAreaGroup = 'world' | 'polar' | 'regional' | 'satellite';

// The dialog's sections, in order.
export const predefinedAreaGroups: {
  id: PredefinedAreaGroup;
  title: string;
}[] = [
  { id: 'world', title: 'World' },
  { id: 'polar', title: 'Polar' },
  { id: 'regional', title: 'Regions' },
  { id: 'satellite', title: 'Satellite' },
];

export interface PredefinedArea {
  title: string;
  group: PredefinedAreaGroup;
  srs: string;
  bbox: Bbox;
  // The srs to draw the thumbnail in, if the thumbnail service doesn't
  // know `srs` itself (see getPredefinedAreaThumbnail).
  thumbnailSrs?: string;
  // The base map (an id from baseLayerPresets) picking it switches on, in
  // place of the others - overlays stay as they are.
  baseMap?: string;
  // false where the service fills land wrongly (in some polar
  // stereographic projections, it fills the sea too): the thumbnail then
  // has borders only.
  thumbnailLandFill?: boolean;
}

// Ported from adaguc-viewer's config.js mapTypeConfiguration (used by its
// MapTypeSelector panel) - the srs/bbox pairs there are the source of
// truth for these preset views, each in its own SRS's native units.
export const predefinedAreas: PredefinedArea[] = [
  {
    title: 'World WGS84',
    group: 'world',
    srs: 'EPSG:4326',
    bbox: { left: -180, bottom: -90, right: 180, top: 90 },
  },
  {
    title: 'Robinson',
    group: 'world',
    srs: 'EPSG:54030',
    bbox: {
      left: -17036744.451383516,
      bottom: -10711364.114367772,
      right: 16912038.081015453,
      top: 10488456.659686875,
    },
  },
  {
    title: 'World Mercator',
    group: 'world',
    srs: 'EPSG:3857',
    bbox: {
      left: -19000000,
      bottom: -19000000,
      right: 19000000,
      top: 19000000,
    },
  },
  {
    title: 'Openstreetmap',
    group: 'world',
    // Same area as World Mercator: what sets it apart is the base map
    // (as in adaguc-viewer, where it came with its own).
    baseMap: 'baselayer-openstreetmap',
    srs: 'EPSG:3857',
    bbox: {
      left: -19000000,
      bottom: -19000000,
      right: 19000000,
      top: 19000000,
    },
  },
  {
    title: 'Northern Hemisphere',
    group: 'polar',
    thumbnailLandFill: false,
    srs: 'EPSG:3411',
    bbox: {
      left: -5661541.927991125,
      bottom: -3634073.745615984,
      right: 5795287.923063262,
      top: 2679445.334384017,
    },
  },
  {
    title: 'Southern Hemisphere',
    group: 'polar',
    srs: 'EPSG:3412',
    bbox: {
      left: -4589984.273212382,
      bottom: -2752857.546211313,
      right: 5425154.657417289,
      top: 2986705.2537886878,
    },
  },
  {
    title: 'Europe North Pole',
    group: 'polar',
    srs: 'EPSG:3575',
    bbox: {
      left: -13000000,
      bottom: -13000000,
      right: 13000000,
      top: 13000000,
    },
  },
  {
    // The same bbox adaguc-viewer's Docker/config.js uses for its
    // "Europe stereographic - 5041" variant (EPSG:5041 in place of the
    // plain EPSG:32661 one) - both are "WGS 84 / UPS North", just with
    // 5041 already registered by @opengeoweb/webmap-react out of the box.
    title: 'Europe stereographic',
    group: 'regional',
    thumbnailLandFill: false,
    srs: 'EPSG:5041',
    bbox: {
      left: -2776118.977564746,
      bottom: -6499490.259201691,
      right: 9187990.785775745,
      top: 971675.53185069,
    },
  },
  {
    title: 'North America',
    group: 'regional',
    thumbnailLandFill: false,
    srs: 'EPSG:50001',
    bbox: {
      left: -2015360.8716608454,
      bottom: -697107.5349683464,
      right: 9961718.159421016,
      top: 6782157.107682772,
    },
  },
  {
    title: 'Openstreetmap NL',
    group: 'regional',
    srs: 'EPSG:3857',
    bbox: { left: 220000, bottom: 6500000, right: 1000000, top: 7200000 },
  },
  {
    // The standard full-country extent for the Dutch RD New CRS (as used
    // by e.g. PDOK's own default viewports), rather than reusing
    // Openstreetmap NL's Mercator-projected one above.
    title: 'Netherlands - RD NEW',
    group: 'regional',
    srs: 'EPSG:28992',
    bbox: { left: 0, bottom: 300000, right: 280000, top: 625000 },
  },
  {
    // The whole disk Meteosat sees from 0°E: EUMETSAT's own full-disk
    // area for its SEVIRI images, so their imagery fills it exactly.
    title: 'Satellite view - Meteosat 0°',
    group: 'satellite',
    srs: 'EPSG:40001',
    bbox: {
      left: -5570248.477339261,
      bottom: -5567248.074173444,
      right: 5567248.074173444,
      top: 5570248.477339261,
    },
    // adaguc-server also takes a projection as PROJ4:<proj4 string>, so
    // the thumbnail shows even while the thumbnail service has no
    // EPSG:40001 in its config yet.
    thumbnailSrs: `PROJ4:${projections['EPSG:40001'].proj4}`,
  },
];

// The thumbnail's shape, and its size in css pixels; drawn at twice that,
// so it stays sharp on a high-density screen.
export const THUMBNAIL_WIDTH = 240;
export const THUMBNAIL_HEIGHT = 180;

// Live WMS GetMap requests, as adaguc-viewer's own thumbnails are, rather
// than static preview images: land and sea under country borders, for the
// area grown to the thumbnail's shape (so it isn't stretched).
const BASELAYERS_SERVICE =
  'https://geoservices.knmi.nl/adagucserver?dataset=baselayers&';

export const getPredefinedAreaThumbnail = (
  area: PredefinedArea,
): { background?: string; borders: string } => {
  const { left, bottom, right, top } = fitBboxToAspectRatio(
    area.bbox,
    THUMBNAIL_WIDTH / THUMBNAIL_HEIGHT,
  );
  const getMap = (layer: string, transparent: boolean): string =>
    `${BASELAYERS_SERVICE}${new URLSearchParams({
      SERVICE: 'WMS',
      REQUEST: 'GetMap',
      // 1.1.1: its BBOX is always east first, whatever the srs.
      VERSION: '1.1.1',
      LAYERS: layer,
      STYLES: '',
      FORMAT: 'image/png',
      TRANSPARENT: transparent ? 'TRUE' : 'FALSE',
      WIDTH: String(THUMBNAIL_WIDTH * 2),
      HEIGHT: String(THUMBNAIL_HEIGHT * 2),
      SRS: area.thumbnailSrs ?? area.srs,
      BBOX: [left, bottom, right, top].join(','),
    }).toString()}`;
  return {
    background:
      area.thumbnailLandFill === false
        ? undefined
        : getMap('countryfilled', false),
    borders: getMap('countryborders', true),
  };
};
