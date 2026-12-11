import {
  AddDataEntry,
  AddDataPreview,
  AddDataViewEntry,
  addDataCategories,
  addDataEntries,
  getAddDataEntryKey,
  getAddDataPreview,
  isAddDataView,
} from './addDataCatalog';
import { parsePermalinkLayers } from './permalinkView';
import { DEFAULT_BASE_LAYERS } from './baseLayerPresets';
import {
  parseAutoUpdate,
  parseBaseLayers,
  parseCollapsedPanels,
  parseLayerDimensions,
} from '../connectedcomponents/permalinkLayerState';

// Regression guard: the list used to carry entries for hosts that no longer
// exist (MSG-CPP, NWCSAF at AEMET) and datasets and layers geoservices has
// since dropped.
const GEOSERVICES_DATASET =
  /^https:\/\/geoservices\.knmi\.nl\/adagucserver\?dataset=[\w.-]+&$/;

describe('addDataEntries', () => {
  it('only offers live KNMI geoservices datasets, each once, in a known category', () => {
    const categoryIds = addDataCategories.map((category) => category.id);
    addDataEntries.forEach((entry) => {
      const services = isAddDataView(entry)
        ? parsePermalinkLayers(new URLSearchParams(entry.view)).map(
            (layer) => layer.service,
          )
        : [entry.service];
      expect(services.length).toBeGreaterThan(0);
      services.forEach((service) => {
        expect(service).toMatch(GEOSERVICES_DATASET);
      });
      expect(categoryIds).toContain(entry.category);
    });
    expect(new Set(addDataEntries.map(getAddDataEntryKey)).size).toBe(
      addDataEntries.length,
    );
  });

  it('leaves no category empty', () => {
    addDataCategories.forEach(({ id }) => {
      expect(addDataEntries.some((entry) => entry.category === id)).toBe(true);
    });
  });

  it('shows HARMONIE temperature in the WOW colours', () => {
    expect(
      addDataEntries.find(
        (entry) =>
          !isAddDataView(entry) &&
          entry.service.includes('uwcw-ha-det-dini-5p5km') &&
          entry.layer === 'air_temperature_hagl',
      ),
    ).toMatchObject({ style: 'temperature_wow_shaded' });
  });
});

const base = {
  category: 'radar',
  title: 'T',
  subtitle: 'S',
  updates: 'U',
} as const;

describe('the complete maps', () => {
  it('come in this order', () => {
    expect(
      addDataEntries
        .filter((entry) => entry.category === 'maps')
        .map((entry) => entry.title),
    ).toEqual([
      'Rain and temperature, animated',
      'HARMONIE weather map',
      'Temperature and dew point by model level',
      'Daily mean temperature',
    ]);
  });

  it('open with both side panels collapsed', () => {
    const views = addDataEntries.filter(isAddDataView);
    expect(views.length).toBeGreaterThan(0);
    views.forEach((entry) => {
      expect(
        parseCollapsedPanels(new URLSearchParams(entry.view).get('collapsed')),
      ).toEqual(['layers', 'tools']);
    });
  });

  it('auto-update both layers of the rain and temperature map', () => {
    const entry = addDataEntries.find(
      (candidate) => candidate.title === 'Rain and temperature, animated',
    );
    expect(entry && isAddDataView(entry)).toBe(true);
    const params = new URLSearchParams((entry as AddDataViewEntry).view);
    expect(parsePermalinkLayers(params)).toHaveLength(2);
    expect(parseAutoUpdate(params.get('autoupdate'))).toEqual([0, 1]);
  });

  it('show coarse latitude/longitude lines and the data outline on the rain and temperature map', () => {
    const entry = addDataEntries.find(
      (candidate) => candidate.title === 'Rain and temperature, animated',
    ) as AddDataViewEntry;
    const params = new URLSearchParams(entry.view);
    expect(
      parseBaseLayers(
        params.get('baselayers'),
        DEFAULT_BASE_LAYERS.map((baseLayer) => baseLayer.id),
      ),
    ).toEqual([
      'baselayer-knmi-app-background',
      'overlay-graticule-coarse',
      'overlay-dataoutline',
    ]);
  });
});

describe('the model levels map', () => {
  it('previews and opens both layers at model level 90, linked', () => {
    const entry = addDataEntries.find(
      (candidate) =>
        candidate.title === 'Temperature and dew point by model level',
    );
    if (!entry || !isAddDataView(entry)) {
      throw new Error('no model levels map');
    }

    expect(
      getAddDataPreview(entry).layers.map(({ url }) => {
        const params = new URL(url).searchParams;
        return [params.get('LAYERS'), params.get('DIM_model_level')];
      }),
    ).toEqual([
      ['air_temperature_ml', '90'],
      ['dew_point_temperature_ml', '90'],
      ['countryborders', null],
    ]);
    expect(
      parseLayerDimensions(new URLSearchParams(entry.view).get('layerdims')),
    ).toEqual([
      { layerIndex: 0, name: 'model_level', value: '90', linked: true },
      { layerIndex: 1, name: 'model_level', value: '90', linked: true },
    ]);
  });
});

describe('getAddDataPreview', () => {
  it('draws a layer over land and sea and under the borders, all for the same area at the same size, in its own style', () => {
    const preview = getAddDataPreview({
      ...base,
      service: 'https://geoservices.knmi.nl/adagucserver?dataset=RADAR&',
      layer: 'RAD_NL25_PCP_CM',
      style: 'precip/nearest',
      srs: 'EPSG:3857',
      bbox: { left: 0, bottom: 0, right: 160, top: 90 },
    });
    const background = new URL(preview.background);
    const [layer, overlay] = preview.layers.map(({ url }) => new URL(url));

    expect(background.searchParams.get('dataset')).toBe('baselayers');
    expect(background.searchParams.get('LAYERS')).toBe('countryfilled');
    expect(background.searchParams.get('TRANSPARENT')).toBe('FALSE');
    expect(layer.searchParams.get('dataset')).toBe('RADAR');
    expect(layer.searchParams.get('LAYERS')).toBe('RAD_NL25_PCP_CM');
    expect(layer.searchParams.get('STYLES')).toBe('precip/nearest');
    expect(layer.searchParams.get('TRANSPARENT')).toBe('TRUE');
    expect(overlay.searchParams.get('LAYERS')).toBe('countryborders');
    expect(overlay.searchParams.get('STYLES')).toBe('');
    [background, layer, overlay].forEach((url) => {
      expect(url.searchParams.get('REQUEST')).toBe('GetMap');
      expect(url.searchParams.get('SRS')).toBe('EPSG:3857');
      // Already 16:9, so as given.
      expect(url.searchParams.get('BBOX')).toBe('0,0,160,90');
      expect(url.searchParams.get('WIDTH')).toBe('640');
      expect(url.searchParams.get('HEIGHT')).toBe('360');
    });
  });

  it("draws a whole map's own enabled layers, bottom first, in its projection, area, styles, opacity and times", () => {
    const view: AddDataEntry = {
      ...base,
      category: 'maps',
      view: [
        'srs=EPSG%3A28992',
        'bbox=0,0,160,90',
        `service=${encodeURIComponent('https://a.nl/wms?x=1&,https://b.nl/wms?')}`,
        'layer=borders$image%2Fpng$true$lines$1$0,hidden$image%2Fpng$false$$1$0,temp$image%2Fpng$true$warm%2Fshaded$0.5$1',
        'layerdims=2$time$2026-12-01T00%3A00%3A00Z$0,2$member$m1$0',
        'baselayers=none',
      ].join('&'),
    };

    const preview = getAddDataPreview(view);

    expect(new URL(preview.background).searchParams.get('SRS')).toBe(
      'EPSG:28992',
    );
    expect(preview.layers.map(({ opacity }) => opacity)).toEqual([0.5, 1]);
    const [temp, borders] = preview.layers.map(
      ({ url }) => new URL(url).searchParams,
    );
    expect(temp.get('LAYERS')).toBe('temp');
    expect(temp.get('STYLES')).toBe('warm/shaded');
    expect(temp.get('TIME')).toBe('2026-12-01T00:00:00Z');
    expect(temp.get('DIM_member')).toBe('m1');
    expect(temp.get('SRS')).toBe('EPSG:28992');
    expect(temp.get('BBOX')).toBe('0,0,160,90');
    expect(borders.get('LAYERS')).toBe('borders');
    expect(borders.get('x')).toBe('1');
    expect(borders.get('TIME')).toBeNull();
  });

  it("draws a whole map's own base map and overlays, where a server draws them", () => {
    const preview = (baseLayers?: string) =>
      getAddDataPreview({
        ...base,
        category: 'maps',
        view: [
          'srs=EPSG%3A28992',
          'bbox=0,0,160,90',
          'service=https%3A%2F%2Fa.nl%2Fwms%3F',
          'layer=temp$image%2Fpng$true$$1$0',
          ...(baseLayers ? [`baselayers=${baseLayers}`] : []),
        ].join('&'),
      });
    const layersOf = ({ background, layers }: AddDataPreview) =>
      [background, ...layers.map(({ url }) => url)].map((url) =>
        new URL(url).searchParams.get('LAYERS'),
      );

    expect(
      layersOf(
        preview('baselayer-knmi-app-background,overlay-countryborders-white'),
      ),
    ).toEqual(['knmi_app_background', 'temp', 'countryborders']);
    // A tiled base map: land and sea in its place.
    expect(layersOf(preview('baselayer-worldmap'))).toEqual([
      'countryfilled',
      'temp',
    ]);
    // None given: the app's defaults, borders on top.
    expect(layersOf(preview())).toEqual([
      'countryfilled',
      'temp',
      'countryborders',
    ]);
  });
});
