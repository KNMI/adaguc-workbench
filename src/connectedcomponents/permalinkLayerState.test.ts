import { AdagucLayer, AdagucMap } from '../store/types';
import {
  formatAnimation,
  formatBaseLayers,
  formatCollapsedPanels,
  formatLayerDimensions,
  parseAnimation,
  parseBaseLayers,
  parseCollapsedPanels,
  parseLayerDimensions,
  formatAutoUpdate,
  parseAutoUpdate,
  formatPanelWidths,
  formatPin,
  formatRiskNested,
  parsePanelWidths,
  formatTool,
  parsePin,
  parseRiskNested,
  parseTool,
} from './permalinkLayerState';
import {
  DEFAULT_BASE_LAYERS,
  REPLACED_BASE_LAYER_IDS,
} from '../utils/baseLayerPresets';

const layer = (
  id: string,
  dimensions: AdagucLayer['dimensions'],
): AdagucLayer => ({
  id,
  name: id,
  serviceUrl: 'https://example.com/wms?',
  style: '',
  enabled: true,
  opacity: 1,
  dimensions,
});

describe('layerdims', () => {
  it("round-trips every layer's own values and link checkboxes", () => {
    const layers = [
      layer('a', [
        { name: 'time', currentValue: '2026-11-13T12:10:00Z', linked: true },
        { name: 'elevation', currentValue: '850' },
      ]),
      layer('b', [
        { name: 'time', currentValue: '2026-11-13T12:00:00Z', linked: false },
      ]),
    ];

    const param = formatLayerDimensions(layers);

    expect(param).toBe(
      '0$time$2026-11-13T12:10:00Z$1,0$elevation$850$0,1$time$2026-11-13T12:00:00Z$0',
    );
    expect(parseLayerDimensions(param)).toEqual([
      {
        layerIndex: 0,
        name: 'time',
        value: '2026-11-13T12:10:00Z',
        linked: true,
      },
      { layerIndex: 0, name: 'elevation', value: '850', linked: false },
      {
        layerIndex: 1,
        name: 'time',
        value: '2026-11-13T12:00:00Z',
        linked: false,
      },
    ]);
  });

  it('keeps values containing the separators ($ and ,) or % intact', () => {
    const param = formatLayerDimensions([
      layer('a', [{ name: 'member', currentValue: 'a$b,c%d' }]),
    ]);

    expect(parseLayerDimensions(param)).toEqual([
      { layerIndex: 0, name: 'member', value: 'a$b,c%d', linked: false },
    ]);
  });

  it("skips entries it can't make sense of, keeping the rest", () => {
    expect(parseLayerDimensions('x$time$v$1,0$time,1$$v$0,2$time$v$1')).toEqual(
      [{ layerIndex: 2, name: 'time', value: 'v', linked: true }],
    );
    expect(parseLayerDimensions(null)).toEqual([]);
  });
});

describe('animate', () => {
  const map = (overrides: Partial<AdagucMap>): AdagucMap => ({
    isAnimating: false,
    isGetFeatureInfoActive: false,
    isHistogramBoxSelectActive: false,
    layers: [layer('a', []), layer('b', [])],
    view: { srs: 'EPSG:3857', bbox: { left: 0, bottom: 0, right: 1, top: 1 } },
    ...overrides,
  });

  it('names the animated layer by its position, and the scope', () => {
    expect(
      formatAnimation(
        map({ isAnimating: true, animation: { layerId: 'b', scope: 'group' } }),
      ),
    ).toBe('1$group');
    expect(parseAnimation('1$group')).toEqual({
      layerIndex: 1,
      scope: 'group',
    });
    expect(parseAnimation('0$all')).toEqual({ layerIndex: 0, scope: 'all' });
  });

  it('writes nothing while not animating', () => {
    expect(
      formatAnimation(map({ animation: { layerId: 'b', scope: 'group' } })),
    ).toBeUndefined();
    expect(formatAnimation(map({ isAnimating: true }))).toBeUndefined();
  });

  it('ignores a missing or unreadable value', () => {
    expect(parseAnimation(null)).toBeUndefined();
    expect(parseAnimation('')).toBeUndefined();
    expect(parseAnimation('x$all')).toBeUndefined();
  });
});

describe('baselayers', () => {
  const known = ['baselayer-a', 'baselayer-b', 'overlay-c'];

  it('lists the ids of the switched-on base maps and overlays', () => {
    expect(
      formatBaseLayers(
        known.map((id) => ({
          id,
          name: id,
          layerType: 'baseLayer',
          enabled: id !== 'baselayer-a',
        })) as never,
      ),
    ).toBe('baselayer-b,overlay-c');
  });

  it('reads them back, ignoring ids it does not know', () => {
    expect(parseBaseLayers('baselayer-b,gone,overlay-c', known)).toEqual([
      'baselayer-b',
      'overlay-c',
    ]);
  });

  it('reads the id of a preset that has been replaced as its replacement', () => {
    const ids = DEFAULT_BASE_LAYERS.map((baseLayer) => baseLayer.id);

    // The latitude/longitude lines every 10 degrees, once an image from
    // the server: now the ones the viewer draws itself.
    expect(
      parseBaseLayers('baselayer-osm,overlay-graticules10', [
        'baselayer-osm',
        'overlay-graticule',
      ]),
    ).toEqual(['baselayer-osm', 'overlay-graticule']);
    expect(parseBaseLayers('overlay-graticules10', ids)).toEqual([
      'overlay-graticule',
    ]);
    // Once, when a link names both.
    expect(
      parseBaseLayers('overlay-graticules10,overlay-graticule', ids),
    ).toEqual(['overlay-graticule']);
    Object.entries(REPLACED_BASE_LAYER_IDS).forEach(([gone, replacement]) => {
      expect(ids).not.toContain(gone);
      expect(ids).toContain(replacement);
    });
  });

  it("writes and reads 'none' for everything switched off", () => {
    expect(
      formatBaseLayers(
        known.map((id) => ({
          id,
          name: id,
          layerType: 'baseLayer',
          enabled: false,
        })) as never,
      ),
    ).toBe('none');
    expect(parseBaseLayers('none', known)).toEqual([]);
  });

  it('leaves the defaults alone without the parameter, an empty one, or only unknown ids', () => {
    expect(parseBaseLayers(null, known)).toBeUndefined();
    // As some links have - not a map with nothing under the data.
    expect(parseBaseLayers('', known)).toBeUndefined();
    expect(parseBaseLayers('renamed-preset', known)).toBeUndefined();
  });
});

describe('collapsed', () => {
  it('lists only the collapsed panels', () => {
    expect(formatCollapsedPanels({ layers: false, tools: true })).toBe(
      'layers',
    );
    expect(formatCollapsedPanels({ layers: false, tools: false })).toBe(
      'layers,tools',
    );
    expect(formatCollapsedPanels({ layers: true, tools: true })).toBe('');
  });

  it('reads them back, ignoring anything it does not recognise', () => {
    expect(parseCollapsedPanels('tools,sidebar')).toEqual(['tools']);
    expect(parseCollapsedPanels(null)).toEqual([]);
  });
});

describe('autoupdate', () => {
  it('lists the auto-updating layers by position, and reads them back', () => {
    const layers = [
      { ...layer('a', []), autoUpdate: true },
      layer('b', []),
      { ...layer('c', []), autoUpdate: true },
    ];

    expect(formatAutoUpdate(layers)).toBe('0,2');
    expect(formatAutoUpdate([layer('a', [])])).toBe('');
    expect(parseAutoUpdate('0,2')).toEqual([0, 2]);
  });

  it('ignores entries it cannot read, and a missing parameter', () => {
    expect(parseAutoUpdate('1,x,-2,')).toEqual([1]);
    expect(parseAutoUpdate(null)).toEqual([]);
  });
});

describe('tool', () => {
  it('names the tab the tool panel shows, and the subtab of Queries', () => {
    expect(formatTool('Legend', 'GetFeatureInfo')).toBe('Legend');
    expect(formatTool('Query', 'RiskProfiles')).toBe('Query$RiskProfiles');
    expect(parseTool('Legend')).toEqual({ tab: 'Legend' });
    expect(parseTool('Query$RiskProfiles')).toEqual({
      tab: 'Query',
      subTab: 'RiskProfiles',
    });
  });

  it('writes nothing while the panel shows what it opens with', () => {
    expect(formatTool('AUTOWMS', 'GetFeatureInfo')).toBeUndefined();
    // The subtab doesn't show under another tab.
    expect(formatTool('AUTOWMS', 'RiskProfiles')).toBeUndefined();
    expect(formatTool('Legend', 'RiskProfiles')).toBe('Legend');
    expect(formatTool('Query', 'GetFeatureInfo')).toBe('Query');
  });

  it('reads names whatever their case', () => {
    expect(parseTool('query$riskprofiles')).toEqual({
      tab: 'Query',
      subTab: 'RiskProfiles',
    });
    expect(parseTool('autowms')).toEqual({ tab: 'AUTOWMS' });
  });

  it('leaves the panel alone without the parameter, or for a tab it does not have', () => {
    expect(parseTool(null)).toBeUndefined();
    expect(parseTool('')).toBeUndefined();
    expect(parseTool('Settings')).toBeUndefined();
    expect(parseTool('$RiskProfiles')).toBeUndefined();
  });

  it('ignores a subtab it does not have, and one under another tab', () => {
    expect(parseTool('Query$Soundings')).toEqual({ tab: 'Query' });
    expect(parseTool('Legend$RiskProfiles')).toEqual({ tab: 'Legend' });
  });
});

describe('pin', () => {
  const clicked = {
    lon: 6.123456789,
    lat: 49.6100004,
    srs: 'EPSG:5041',
    resolution: 1234.56789012345,
    projectionX: 2400000,
    projectionY: -2300000,
  };

  it('holds where the point is, and the projection and resolution it was clicked at', () => {
    const param = formatPin(clicked);

    expect(param).toBe('6.123457$49.61$EPSG:5041$1234.5679');
    expect(parsePin(param ?? null)).toEqual({
      lon: 6.123457,
      lat: 49.61,
      srs: 'EPSG:5041',
      resolution: 1234.5679,
    });
  });

  it('writes nothing without a point, or for one without what the requests need', () => {
    expect(formatPin(undefined)).toBeUndefined();
    expect(formatPin({ lon: 5, lat: 52 })).toBeUndefined();
    expect(formatPin({ ...clicked, resolution: 0 })).toBeUndefined();
    expect(formatPin({ ...clicked, lon: NaN })).toBeUndefined();
  });

  it('ignores a missing or unreadable value', () => {
    [
      null,
      '',
      '5$52',
      '5$52$EPSG:3857',
      'five$52$EPSG:3857$100',
      '5$52$EPSG:3857$0',
      '5$52$EPSG:3857$-1',
      '5$95$EPSG:3857$100',
      '5$52$$100',
      '5$52$EPSG:3857$100$extra',
    ].forEach((param) => {
      expect(parsePin(param)).toBeUndefined();
    });
  });
});

describe('risknested', () => {
  it("lists the layers whose 'Profiles contain each other' was used, by position, and reads them back", () => {
    const layers = [
      { ...layer('a', []), riskProfilesNested: true },
      layer('b', []),
      { ...layer('c', []), riskProfilesNested: false },
    ];

    const param = formatRiskNested(layers);

    expect(param).toBe('0$1,2$0');
    expect(parseRiskNested(param)).toEqual([
      { layerIndex: 0, nested: true },
      { layerIndex: 2, nested: false },
    ]);
  });

  it('writes nothing while no checkbox was used', () => {
    expect(formatRiskNested([layer('a', []), layer('b', [])])).toBe('');
  });

  it('ignores entries it cannot read, and a missing parameter', () => {
    expect(parseRiskNested(null)).toEqual([]);
    expect(parseRiskNested('x$1,1$yes,2,3$0')).toEqual([
      { layerIndex: 3, nested: false },
    ]);
  });
});

describe('panelwidths', () => {
  it("holds the open panels' widths as percentages of the window, to a tenth", () => {
    const param = formatPanelWidths({ layers: 24.1234, tools: 31.96 });

    expect(param).toBe('24.1$32');
    expect(parsePanelWidths(param ?? null)).toEqual({
      layers: 24.1,
      tools: 32,
    });
  });

  it('leaves a panel still at its default width empty, and writes nothing while both are', () => {
    expect(formatPanelWidths({ tools: 40 })).toBe('$40');
    expect(formatPanelWidths({ layers: 25 })).toBe('25$');
    expect(formatPanelWidths({})).toBeUndefined();
    expect(formatPanelWidths(undefined)).toBeUndefined();
    expect(parsePanelWidths('$40')).toEqual({ layers: undefined, tools: 40 });
    expect(parsePanelWidths('25$')).toEqual({ layers: 25, tools: undefined });
  });

  it('gives no width without the parameter, or for one that can not be a width', () => {
    const none = { layers: undefined, tools: undefined };
    expect(parsePanelWidths(null)).toEqual(none);
    expect(parsePanelWidths('')).toEqual(none);
    expect(parsePanelWidths('wide$narrow')).toEqual(none);
    expect(parsePanelWidths('0$100')).toEqual(none);
    expect(parsePanelWidths('-20$250')).toEqual(none);
    // One that can, next to one that can't.
    expect(parsePanelWidths('30$abc')).toEqual({
      layers: 30,
      tools: undefined,
    });
    expect(formatPanelWidths({ layers: NaN, tools: 120 })).toBeUndefined();
  });
});
