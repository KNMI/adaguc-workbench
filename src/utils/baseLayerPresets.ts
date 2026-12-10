import { LayerType } from '@opengeoweb/webmap';
import { AdagucBaseLayer } from '../store/types';

// The `type`s of the overlays the viewer draws itself, rather than a server.
export const GRATICULE_LAYER_TYPE = 'graticule';
export const PROJECTION_GRID_LAYER_TYPE = 'projectiongrid';
export const DATA_OUTLINE_LAYER_TYPE = 'dataoutline';

// KNMI's WMS for overlays: country borders, ...
const BASELAYERS_SERVICE =
  'https://geoservices.knmi.nl/wms?DATASET=baselayers&';

// Ported from adaguc-viewer's config.js `baseLayerConfiguration` list (its
// "Select basemaps and overlays" tab) - same predefined base maps/overlays,
// using the equivalent named tile presets this app's webmap library already
// ships with (see @opengeoweb/webmap's tileServerSettingsList). Fixed,
// descriptive ids rather than generateLayerId(): this is a small, static,
// hand-authored list, not something added/removed at runtime.
export const DEFAULT_BASE_LAYERS: AdagucBaseLayer[] = [
  {
    id: 'baselayer-naturalearth2',
    name: 'NaturalEarth2',
    title: 'World base layer Natural Earth',
    type: 'twms',
    layerType: LayerType.baseLayer,
    enabled: false,
  },
  {
    id: 'baselayer-worldmap',
    name: 'WorldMap',
    title: 'KNMI Basemap',
    type: 'twms',
    layerType: LayerType.baseLayer,
    enabled: false,
  },
  {
    // https://geoweb-maps-assets.pmc.knmi.cloud/WorldMap_Light_Grey_Canvas/
    // EPSG3857/{z}/{x}/{y}.png - EPSG:3857 only.
    id: 'baselayer-worldmap-light-grey-canvas',
    name: 'WorldMap_Light_Grey_Canvas',
    title: 'KNMI Basemap Light Grey Canvas',
    type: 'twms',
    layerType: LayerType.baseLayer,
    // The default base map.
    enabled: true,
  },
  {
    id: 'baselayer-arcgis-canvas',
    name: 'arcGisCanvas',
    title: 'ESRI ArcGIS Canvas',
    type: 'twms',
    layerType: LayerType.baseLayer,
    enabled: false,
  },
  {
    id: 'baselayer-arcgis-satellite',
    name: 'arcGisSat',
    title: 'ESRI ArcGIS Satellite',
    type: 'twms',
    layerType: LayerType.baseLayer,
    enabled: false,
  },
  {
    id: 'baselayer-arcgis-topography',
    name: 'arcGisTopo',
    title: 'ESRI ArcGIS Topography',
    type: 'twms',
    layerType: LayerType.baseLayer,
    enabled: false,
  },
  {
    id: 'baselayer-arcgis-ocean',
    name: 'arcGisOceanBaseMap',
    title: 'ESRI ArcGIS Ocean',
    type: 'twms',
    layerType: LayerType.baseLayer,
    enabled: false,
  },
  {
    id: 'baselayer-openstreetmap',
    name: 'OpenStreetMap_Service',
    title: 'OpenStreetMap',
    type: 'twms',
    layerType: LayerType.baseLayer,
    enabled: false,
  },
  // KNMI's app background: land, sea and borders in muted blues, for
  // Europe only. A WMS layer rather than tiles, so unlike the base maps
  // above it shows in any projection (RD New, polar, ...).
  {
    id: 'baselayer-knmi-app-background',
    name: 'knmi_app_background',
    title: 'KNMI app background (Europe)',
    format: 'image/webp',
    service: 'https://geoservices.knmi.nl/adagucserver?dataset=baselayers&',
    layerType: LayerType.baseLayer,
    enabled: false,
  },
  {
    id: 'overlay-countryborders',
    name: 'countryborders',
    title: 'World country borders',
    format: 'image/png',
    service: BASELAYERS_SERVICE,
    layerType: LayerType.overLayer,
    enabled: true,
  },
  // The same borders in the other outline styles that service offers - a
  // white or black outline stays visible over dark or light data.
  {
    id: 'overlay-countryborders-white',
    name: 'countryborders',
    title: 'World country borders (white)',
    style: 'white-2px/polyline',
    format: 'image/png',
    service: BASELAYERS_SERVICE,
    layerType: LayerType.overLayer,
    enabled: false,
  },
  {
    id: 'overlay-countryborders-black',
    name: 'countryborders',
    title: 'World country borders (black)',
    style: 'black-2px/polyline',
    format: 'image/png',
    service: BASELAYERS_SERVICE,
    layerType: LayerType.overLayer,
    enabled: false,
  },
  {
    id: 'overlay-countryborders-blue',
    name: 'countryborders',
    title: 'World country borders (blue)',
    style: 'blue-2px/polyline',
    format: 'image/png',
    service: BASELAYERS_SERVICE,
    layerType: LayerType.overLayer,
    enabled: false,
  },
  // Not images from a server like the other overlays: drawn in the
  // browser (see OpenLayersGraticule), so their lines can follow the view
  // - about `lineCount` meridians and as many parallels at any zoom level.
  {
    id: 'overlay-graticule-coarse',
    name: 'graticule-coarse',
    title: 'Latitude/longitude lines (coarse)',
    type: GRATICULE_LAYER_TYPE,
    lineCount: 5,
    layerType: LayerType.overLayer,
    enabled: false,
  },
  {
    id: 'overlay-graticule',
    name: 'graticule',
    title: 'Latitude/longitude lines',
    type: GRATICULE_LAYER_TYPE,
    lineCount: 10,
    layerType: LayerType.overLayer,
    enabled: false,
  },
  {
    id: 'overlay-graticule-fine',
    name: 'graticule-fine',
    title: 'Latitude/longitude lines (fine)',
    type: GRATICULE_LAYER_TYPE,
    lineCount: 20,
    layerType: LayerType.overLayer,
    enabled: false,
  },
  // Drawn in the same way, but straight: the lines of a round x or y of
  // the projection the map is in, rather than of latitude and longitude.
  {
    id: 'overlay-projectiongrid',
    name: 'projectiongrid',
    title: 'Grid lines of the map projection',
    type: PROJECTION_GRID_LAYER_TYPE,
    layerType: LayerType.overLayer,
    enabled: false,
  },
  // Also drawn in the browser (see OpenLayersDataOutline): a line around
  // the area each data layer on the map covers.
  {
    id: 'overlay-dataoutline',
    name: 'dataoutline',
    title: 'Outline of the data layers',
    type: DATA_OUTLINE_LAYER_TYPE,
    layerType: LayerType.overLayer,
    enabled: false,
  },
];

// Presets that are gone, by the id of the one that took their place: what
// an older permalink asks for is shown with what there is now.
// - overlay-graticules10: latitude/longitude lines every 10 degrees, as an
//   image from the server.
export const REPLACED_BASE_LAYER_IDS: Record<string, string> = {
  'overlay-graticules10': 'overlay-graticule',
};
