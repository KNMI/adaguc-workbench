import { Bbox, LayerType } from '@opengeoweb/webmap';
import { makeGoodServiceLink } from './makeGoodServiceLink';
import { fitBboxToAspectRatio } from './fitBboxToAspectRatio';
import { parseBbox, parsePermalinkLayers } from './permalinkView';
import {
  parseBaseLayers,
  parseLayerDimensions,
} from '../connectedcomponents/permalinkLayerState';
import { DEFAULT_BASE_LAYERS } from './baseLayerPresets';

// The datasets the "Add data" dialog offers, one card each: single layers,
// and whole maps (several layers, in their own projection and area). All
// from KNMI's geoservices, and all live: each was checked to still serve
// its layer, with data up to the last hour or day (or, for forecasts, days
// ahead). Anything else can be added by url, or browsed in the AutoWMS
// panel.

const GEOSERVICES = 'https://geoservices.knmi.nl/adagucserver?dataset=';

export type AddDataCategory =
  'maps' | 'radar' | 'observations' | 'forecasts' | 'daily' | 'reference';

export const addDataCategories: {
  id: AddDataCategory;
  title: string;
  description: string;
}[] = [
  {
    id: 'maps',
    title: 'Complete maps',
    description:
      'Layers, projection and area together - in place of what is on the map now.',
  },
  {
    id: 'radar',
    title: 'Radar',
    description: 'Precipitation over the Netherlands, every 5 minutes.',
  },
  {
    id: 'observations',
    title: 'Observations',
    description: "KNMI's weather stations, every 10 minutes.",
  },
  {
    id: 'forecasts',
    title: 'HARMONIE forecasts',
    description: 'The weather model, from its latest run, days ahead.',
  },
  {
    id: 'daily',
    title: 'Daily gridded analyses',
    description: 'Station measurements interpolated to a grid, each day.',
  },
  {
    id: 'reference',
    title: 'Reference',
    description: 'Background information to combine with the others.',
  },
];

interface AddDataEntryBase {
  category: AddDataCategory;
  title: string;
  // What it is, in a few words: shown under the title.
  subtitle: string;
  // How often new data arrives.
  updates: string;
}

// One layer, added on top of those on the map.
export interface AddDataLayerEntry extends AddDataEntryBase {
  service: string;
  layer: string;
  // The style it's added (and previewed) in, when not the server's
  // default.
  style?: string;
  // The area its preview shows, in that srs's own units.
  srs: string;
  bbox: Bbox;
}

// A whole map: a permalink's query string (see makePermaLink), which the
// map is then set up as - and which its preview is drawn from. Anything
// the "Share permalink" dialog makes can go here.
export interface AddDataViewEntry extends AddDataEntryBase {
  view: string;
}

export type AddDataEntry = AddDataLayerEntry | AddDataViewEntry;

export const isAddDataView = (entry: AddDataEntry): entry is AddDataViewEntry =>
  'view' in entry;

export const getAddDataEntryKey = (entry: AddDataEntry): string =>
  isAddDataView(entry) ? entry.view : `${entry.service}${entry.layer}`;

// What the dialog's filter is matched against, besides the category.
export const getAddDataSearchText = (entry: AddDataEntry): string =>
  [
    entry.title,
    entry.subtitle,
    ...(isAddDataView(entry)
      ? parsePermalinkLayers(new URLSearchParams(entry.view)).map(
          (layer) => layer.name,
        )
      : [entry.layer]),
  ].join(' ');

// In EPSG:3857.
const NETHERLANDS: Bbox = {
  left: 220000,
  bottom: 6500000,
  right: 1000000,
  top: 7200000,
};
// The HARMONIE DINI domain: Denmark, Ireland, the Netherlands and Iceland.
const DINI_DOMAIN: Bbox = {
  left: -4692950,
  bottom: 4538470,
  right: 4322755,
  top: 10931777,
};
// In EPSG:4326.
const WORLD: Bbox = { left: -180, bottom: -90, right: 180, top: 90 };

const RADAR = `${GEOSERVICES}RADAR&`;
const OBSERVATIONS = `${GEOSERVICES}10-minute-in-situ-meteorological-observations&`;
const HARMONIE = `${GEOSERVICES}uwcw-ha-det-dini-5p5km&`;
const HARMONIE_ENSEMBLE = `${GEOSERVICES}uwcw-ha-ens-nl-2km&`;
const GRIDDED = `${GEOSERVICES}gridded_interpolations&`;

const netherlands = { srs: 'EPSG:3857', bbox: NETHERLANDS };

export const addDataEntries: AddDataEntry[] = [
  {
    category: 'maps',
    title: 'Rain and temperature, animated',
    subtitle: 'Radar over station temperatures, in RD',
    updates: 'Every 5 minutes',
    // Without a time, so it opens at the latest; animating the radar, and
    // the stations along with it (their times overlap, so they're linked).
    // Both auto-update, so new radar images and station values keep coming
    // in while the map stays open.
    view: [
      'srs=EPSG%3A28992',
      'bbox=-106830.99268685706,156321.6945539466,377490.0780473787,735789.0602209654',
      'service=https%3A%2F%2Fgeoservices.knmi.nl%2Fadagucserver%3Fdataset%3D10-minute-in-situ-meteorological-observations%26%2Chttps%3A%2F%2Fgeoservices.knmi.nl%2Fadagucserver%3Fdataset%3DRADAR%26',
      'layer=10M%2Fta$image%2Fpng$true$observation.temperature%2Fpoint$1$0,RAD_NL25_PCP_CM$image%2Fpng$true$radar%2Fnearest$1$1',
      'animate=1%24group',
      'autoupdate=0%2C1',
      // With coarse latitude/longitude lines and the outline of the data.
      'baselayers=baselayer-knmi-app-background%2Coverlay-graticule-coarse%2Coverlay-dataoutline',
      // Opens with both side panels collapsed: all map.
      'collapsed=layers%2Ctools',
    ].join('&'),
  },
  {
    category: 'maps',
    title: 'HARMONIE weather map',
    subtitle: 'Pressure, rain and temperature - Europe, polar stereographic',
    updates: 'Every model run',
    // Without a time or model run, so it opens at the latest of both.
    view: [
      'srs=EPSG%3A5041',
      'bbox=1489585.3803097582,-3631139.6506417105,3533690.8952651746,-1185463.6116022838',
      'service=https%3A%2F%2Fgeoservices.knmi.nl%2Fadagucserver%3Fdataset%3Duwcw-ha-det-dini-5p5km%26',
      'layer=air_pressure_msl$image%2Fpng$true$pressure_cwk_contour$1$0,total_precipitation_rate_gl$image%2Fpng$true$precipitation_int_mmh-1_shaded$1$0,air_temperature_hagl$image%2Fpng$true$temperature_wow_shaded$1$0',
      'baselayers=baselayer-worldmap-light-grey-canvas%2Coverlay-countryborders-white%2Coverlay-graticule',
      // Opens with both side panels collapsed: all map.
      'collapsed=layers%2Ctools',
    ].join('&'),
  },
  {
    category: 'maps',
    title: 'Temperature and dew point by model level',
    subtitle: 'HARMONIE, 90 levels - for vertical profiles',
    updates: 'Every model run',
    // Both at level 90, HARMONIE's lowest (it counts from the top), and
    // their levels linked, so stepping one up or down takes the other
    // along. Pin a spot with the profile tool to see both over all levels.
    view: [
      'srs=EPSG%3A3857',
      'bbox=220000,6500000,1000000,7200000',
      'service=https%3A%2F%2Fgeoservices.knmi.nl%2Fadagucserver%3Fdataset%3Duwcw-ha-det-dini-5p5km%26',
      'layer=dew_point_temperature_ml$image%2Fpng$true$temperature_wow_shaded$1$0,air_temperature_ml$image%2Fpng$true$temperature_wow_shaded$1$0',
      'layerdims=0%24model_level%2490%241%2C1%24model_level%2490%241',
      'baselayers=baselayer-worldmap-light-grey-canvas%2Coverlay-countryborders',
      // Opens with both side panels collapsed: all map.
      'collapsed=layers%2Ctools',
    ].join('&'),
  },
  {
    category: 'maps',
    title: 'Daily mean temperature',
    subtitle: 'Netherlands, by province, in RD',
    updates: 'Daily',
    // Without a time, so it opens at the latest day.
    view: [
      'srs=EPSG%3A28992',
      'bbox=0,294996.58935879945,280000,630003.4106412006',
      'service=https%3A%2F%2Fgeoservices.knmi.nl%2Fadagucserver%3Fdataset%3Dgsie-baselayers%26%2Chttps%3A%2F%2Fgeoservices.knmi.nl%2Fadagucserver%3Fdataset%3Dgridded_interpolations%26',
      'layer=provinces$image%2Fpng$true$provinces%2Fpolyline$1$0,countryborders$image%2Fpng$true$countryborders%2Fpolyline$1$0,overlaymask$image%2Fpng$true$filledcountries%2Fnearest$1$0,daily_temperature%2FINTER_OPER_R___TAVGD___L3__0005_prediction$image%2Fpng$true$wd_tg_wn%2Fshadedcontour$1$1',
      'baselayers=baselayer-worldmap-light-grey-canvas',
      // Opens with both side panels collapsed: all map.
      'collapsed=layers%2Ctools',
    ].join('&'),
  },
  {
    category: 'radar',
    title: 'Precipitation radar',
    subtitle: 'Rain and snow, in mm/h',
    updates: 'Every 5 minutes',
    service: RADAR,
    layer: 'RAD_NL25_PCP_CM',
    ...netherlands,
  },
  {
    category: 'radar',
    title: 'Radar reflectivity',
    subtitle: 'Echo strength, in dBZ',
    updates: 'Every 5 minutes',
    service: RADAR,
    layer: 'Reflectivity',
    ...netherlands,
  },
  ...(
    [
      ['Air temperature', 'At 1.5 m, 1-minute mean', '10M/ta'],
      ['Wind gusts', 'Maximum at 10 m', '10M/fx'],
      ['Precipitation intensity', 'Rain gauges', '10M/rg'],
      ['Air pressure', 'At mean sea level', '10M/pp'],
      ['Relative humidity', '1-minute mean', '10M/rh'],
      ['Cloud cover', 'Ceilometers, in octas', '10M/nc'],
      ['Solar radiation', 'Global, mean', '10M/qg'],
    ] as const
  ).map(([title, subtitle, layer]): AddDataEntry => ({
    category: 'observations',
    title,
    subtitle,
    updates: 'Every 10 minutes',
    service: OBSERVATIONS,
    layer,
    ...netherlands,
  })),
  ...(
    [
      // In the colours of WOW (KNMI's Weather Observations Website).
      [
        'Air temperature',
        'At 2 m',
        'air_temperature_hagl',
        'temperature_wow_shaded',
      ],
      ['Precipitation rate', 'At ground level', 'total_precipitation_rate_gl'],
      ['Air pressure', 'At mean sea level', 'air_pressure_msl'],
      ['Wind speed', 'At 10 m', 'wind_speed_hagl'],
    ] as [string, string, string, string?][]
  ).map(([title, subtitle, layer, style]): AddDataEntry => ({
    category: 'forecasts',
    title,
    subtitle: `${subtitle} - 5.5 km, northwest Europe`,
    updates: 'Every model run',
    service: HARMONIE,
    layer,
    ...(style ? { style } : {}),
    srs: 'EPSG:3857',
    bbox: DINI_DOMAIN,
  })),
  ...(
    [
      ['Ensemble air temperature', 'At 2 m', 'air_temperature_hagl'],
      [
        'Ensemble precipitation',
        'Past hour',
        'total_precipitation_accumulation_01h_gl',
      ],
    ] as const
  ).map(([title, subtitle, layer]): AddDataEntry => ({
    category: 'forecasts',
    title,
    subtitle: `${subtitle} - 2 km, the Netherlands`,
    updates: 'Every model run',
    service: HARMONIE_ENSEMBLE,
    layer,
    ...netherlands,
  })),
  ...(
    [
      [
        'Daily mean temperature',
        'daily_temperature/INTER_OPER_R___TAVGD___L3__0005_prediction',
      ],
      [
        'Daily maximum temperature',
        'daily_maximum_temperature/INTER_OPER_R___TX1_____L3__0005_prediction',
      ],
      [
        'Daily minimum temperature',
        'daily_minimum_temperature/INTER_OPER_R___TN1_____L3__0005_prediction',
      ],
      [
        'Daily evaporation',
        'daily_evaporation_sum/INTER_OPER_R___EVSUMD__L3__0005_prediction',
      ],
    ] as const
  ).map(([title, layer]): AddDataEntry => ({
    category: 'daily',
    title,
    subtitle: '1 km grid, the Netherlands',
    updates: 'Daily',
    service: GRIDDED,
    layer,
    ...netherlands,
  })),
  {
    category: 'reference',
    title: 'Weather stations',
    subtitle: "KNMI's stations, by name",
    updates: 'Static',
    service: `${GEOSERVICES}knmi_waarneemstations&`,
    layer: 'WMO_station_names',
    ...netherlands,
  },
  {
    category: 'reference',
    title: 'Day and night',
    subtitle: 'Solar zenith angle',
    updates: 'For any time',
    service: `${GEOSERVICES}solarterminator&`,
    layer: 'solarterminator',
    srs: 'EPSG:4326',
    bbox: WORLD,
  },
];

// The preview's size in css pixels, and how many image pixels it gets per
// css pixel - so it stays sharp on a high-density screen.
export const PREVIEW_WIDTH = 320;
export const PREVIEW_HEIGHT = 180;
const PREVIEW_PIXEL_RATIO = 2;

// A GetMap request for the preview: the layer, drawn into the area at the
// preview's size.
const getMapUrl = ({
  service,
  layer,
  style = '',
  srs,
  bbox,
  transparent = true,
  dimensions = {},
}: {
  service: string;
  layer: string;
  style?: string;
  srs: string;
  bbox: Bbox;
  transparent?: boolean;
  // Extra request parameters: TIME, ELEVATION, DIM_<name>.
  dimensions?: Record<string, string>;
}): string => {
  const { left, bottom, right, top } = fitBboxToAspectRatio(
    bbox,
    PREVIEW_WIDTH / PREVIEW_HEIGHT,
  );
  const params = new URLSearchParams({
    SERVICE: 'WMS',
    REQUEST: 'GetMap',
    // 1.1.1: its BBOX is always east first, whatever the srs.
    VERSION: '1.1.1',
    LAYERS: layer,
    STYLES: style,
    FORMAT: 'image/png',
    TRANSPARENT: transparent ? 'TRUE' : 'FALSE',
    WIDTH: String(PREVIEW_WIDTH * PREVIEW_PIXEL_RATIO),
    HEIGHT: String(PREVIEW_HEIGHT * PREVIEW_PIXEL_RATIO),
    SRS: srs,
    BBOX: [left, bottom, right, top].join(','),
    ...dimensions,
  });
  return `${makeGoodServiceLink(service)}${params.toString()}`;
};

const BASELAYERS = `${GEOSERVICES}baselayers&`;

// The WMS parameter a dimension's value goes in.
const dimensionParam = (name: string): string => {
  const lowerCaseName = name.toLowerCase();
  if (lowerCaseName === 'time' || lowerCaseName === 'elevation') {
    return lowerCaseName.toUpperCase();
  }
  return `DIM_${name}`;
};

export interface AddDataPreview {
  // Land and sea, under everything else.
  background: string;
  // The entry's own layers, bottom first, with their opacity.
  layers: { url: string; opacity: number }[];
}

// A preview is images on top of each other, all for the same area: land
// and sea, then the entry's own layers - for a single layer, with country
// borders over it; a whole map has its own. Each at the time the map says,
// or else its latest (the server's default).
export const getAddDataPreview = (entry: AddDataEntry): AddDataPreview => {
  if (!isAddDataView(entry)) {
    const { srs, bbox } = entry;
    return {
      background: getMapUrl({
        service: BASELAYERS,
        layer: 'countryfilled',
        srs,
        bbox,
        transparent: false,
      }),
      layers: [
        getMapUrl({ ...entry, srs, bbox }),
        getMapUrl({ service: BASELAYERS, layer: 'countryborders', srs, bbox }),
      ].map((url) => ({ url, opacity: 1 })),
    };
  }
  const params = new URLSearchParams(entry.view);
  const srs = params.get('srs') ?? 'EPSG:3857';
  const bbox = parseBbox(params.get('bbox')) ?? NETHERLANDS;
  const layerDimensions = parseLayerDimensions(params.get('layerdims'));
  // Its base maps and overlays (see baseLayerPresets) - those a server
  // draws: a tiled base map is left out, for land and sea instead.
  const baseLayerIds =
    parseBaseLayers(
      params.get('baselayers'),
      DEFAULT_BASE_LAYERS.map((baseLayer) => baseLayer.id),
    ) ??
    DEFAULT_BASE_LAYERS.filter((baseLayer) => baseLayer.enabled).map(
      (baseLayer) => baseLayer.id,
    );
  const wmsBaseLayers = DEFAULT_BASE_LAYERS.filter(
    (baseLayer) => baseLayer.service && baseLayerIds.includes(baseLayer.id),
  );
  const getBaseLayerMap = (
    baseLayer: (typeof wmsBaseLayers)[number],
    transparent: boolean,
  ): string =>
    getMapUrl({
      service: baseLayer.service ?? '',
      layer: baseLayer.name,
      style: baseLayer.style,
      srs,
      bbox,
      transparent,
    });
  const baseMap = wmsBaseLayers
    .filter((baseLayer) => baseLayer.layerType === LayerType.baseLayer)
    .pop();
  const overlays = wmsBaseLayers.filter(
    (baseLayer) => baseLayer.layerType === LayerType.overLayer,
  );
  return {
    background: baseMap
      ? getBaseLayerMap(baseMap, false)
      : getMapUrl({
          service: BASELAYERS,
          layer: 'countryfilled',
          srs,
          bbox,
          transparent: false,
        }),
    layers: parsePermalinkLayers(params)
      .filter((layer) => layer.enabled)
      .reverse()
      .map((layer) => ({
        url: getMapUrl({
          service: layer.service,
          layer: layer.name,
          style: layer.style,
          srs,
          bbox,
          dimensions: Object.fromEntries(
            layerDimensions
              .filter((dimension) => dimension.layerIndex === layer.urlIndex)
              .map((dimension) => [
                dimensionParam(dimension.name),
                dimension.value,
              ]),
          ),
        }),
        opacity: layer.opacity,
      }))
      .concat(
        overlays.map((overlay) => ({
          url: getBaseLayerMap(overlay, true),
          opacity: 1,
        })),
      ),
  };
};
