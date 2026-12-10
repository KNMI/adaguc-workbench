import {
  AdagucAnimation,
  AdagucBaseLayer,
  AdagucLayer,
  AdagucMap,
  AdagucPanel,
  AdagucQuerySubTab,
  AdagucToolTab,
  DEFAULT_QUERY_SUB_TAB,
  DEFAULT_TOOL_TAB,
  QUERY_SUB_TABS,
  TOOL_TABS,
} from '../store/types';
import { REPLACED_BASE_LAYER_IDS } from '../utils/baseLayerPresets';
import { PanelWidths, isPanelWidth } from '../utils/panelLayout';

// Permalink parameters on top of the original `layer`/`dims` ones, for
// state those can't hold. They're separate parameters on purpose: an older
// version of the app ignores parameters it doesn't know, whereas adding
// fields to `layer` entries would make it drop those layers entirely
// (it only accepts entries with exactly six fields).
//
// layerdims=<layer>$<dimension>$<value>$<linked>,...
//   Every layer's own value for each of its dimensions, and whether that
//   dimension is linked (the checkbox in front of its slider: 1 or 0).
//   <layer> is the layer's position in the `layer` parameter.
// baselayers=<id>,<id>,...
//   The base maps and overlays (the Baselayers tab) that are switched on,
//   by their fixed ids (see utils/baseLayerPresets.ts). 'none' when all of
//   them are off. Empty (as some links have) counts as not given: the
//   defaults, rather than a map with nothing under the data.
// collapsed=<panel>,...
//   The side panels that are collapsed: 'layers' (left), 'tools' (right).
//   Left out while both are open.
// panelwidths=<layers>$<tools>
//   How wide the side panels are while open, each as a percentage of the
//   window's width - so that a link opens alike on another screen. Either
//   is empty for a panel still at its default width; left out while both
//   are. A percentage that can't be used is ignored, and on a screen it
//   doesn't fit, the panels make room for the map (see utils/panelLayout).
// animate=<layer>$<scope>
//   A running animation: the layer whose time values it steps through, and
//   'group' (that layer's own Play, taking along its linked layers) or
//   'all' (the TIME panel's Play, animating every layer).
// autoupdate=<layer>,...
//   The layers with auto-update on, which then open at their default time.
//   Left out when there are none.
// tool=<tab>[$<subtab>]
//   The tool panel's tab ('AUTOWMS', 'Query', 'Legend', 'Baselayers',
//   'Time') and, for Query, its subtab ('GetFeatureInfo', 'TimeSeries',
//   'Profile', 'RiskProfiles', 'Histogram', 'Style'). Left out while the
//   panel shows what it opens with.
// pin=<lon>$<lat>$<srs>$<resolution>
//   The point clicked on the map, which the Query tab's charts are for:
//   where it is, and the projection and resolution (map units per pixel)
//   the map had when it was clicked - which decide the size of the spot
//   the services are asked about. The charts themselves are not in the
//   link: they are asked for anew, so they show the data as it is by then.
// riskcolors=<id>
//   The RiskProfiles charts' colour scheme (see utils/riskProfiles.ts).
//   Only while that subtab is the one showing.
// risknested=<layer>$<1 or 0>,...
//   The layers whose "Profiles contain each other" checkbox was used, and
//   to what.
//
// On a layer's values going out of date: a link holds the values its
// layers had - a time, a model run - and the data may have moved on by the
// time it is opened. A value the layer no longer offers becomes the closest
// one it does (see requestedDimensionValue); a model run that is gone
// becomes the layer's latest (see useReferenceTimeSteps).

export interface PermalinkLayerDimension {
  layerIndex: number;
  name: string;
  value: string;
  linked: boolean;
}

export interface PermalinkAnimation {
  layerIndex: number;
  scope: AdagucAnimation['scope'];
}

// Escapes just the characters that separate fields ($) and entries (,),
// and % itself - so a value containing either can't break the parsing.
const escapeField = (value: string): string =>
  value.replace(/%/g, '%25').replace(/\$/g, '%24').replace(/,/g, '%2C');

const unescapeField = (value: string): string => {
  try {
    return decodeURIComponent(value);
  } catch {
    return value;
  }
};

const parseIndex = (value: string | undefined): number | undefined => {
  if (!value || !/^\d+$/.test(value)) {
    return undefined;
  }
  return Number(value);
};

// A dimension without a value (its service advertises none, e.g. an empty
// dataset) has nothing to restore, and is left out.
export const formatLayerDimensions = (layers: AdagucLayer[]): string =>
  layers
    .flatMap((layer, layerIndex) =>
      layer.dimensions
        .filter((dimension) => dimension.currentValue !== undefined)
        .map((dimension) =>
          [
            String(layerIndex),
            escapeField(dimension.name),
            escapeField(dimension.currentValue ?? ''),
            dimension.linked ? '1' : '0',
          ].join('$'),
        ),
    )
    .join(',');

// Skips any entry it can't make sense of, rather than giving up on all.
export const parseLayerDimensions = (
  param: string | null,
): PermalinkLayerDimension[] =>
  (param ?? '').split(',').flatMap((entry) => {
    const fields = entry.split('$');
    const layerIndex = parseIndex(fields[0]);
    if (fields.length !== 4 || layerIndex === undefined || !fields[1]) {
      return [];
    }
    return [
      {
        layerIndex,
        name: unescapeField(fields[1]),
        value: unescapeField(fields[2]),
        linked: fields[3] === '1',
      },
    ];
  });

export const formatAnimation = (map: AdagucMap): string | undefined => {
  const { animation } = map;
  if (!map.isAnimating || !animation) {
    return undefined;
  }
  const layerIndex = map.layers.findIndex(
    (layer) => layer.id === animation.layerId,
  );
  return layerIndex === -1 ? undefined : `${layerIndex}$${animation.scope}`;
};

export const parseAnimation = (
  param: string | null,
): PermalinkAnimation | undefined => {
  const [index, scope] = (param ?? '').split('$');
  const layerIndex = parseIndex(index);
  if (layerIndex === undefined) {
    return undefined;
  }
  return { layerIndex, scope: scope === 'all' ? 'all' : 'group' };
};

export const formatAutoUpdate = (layers: AdagucLayer[]): string =>
  layers
    .flatMap((layer, layerIndex) =>
      layer.autoUpdate ? [String(layerIndex)] : [],
    )
    .join(',');

export const parseAutoUpdate = (param: string | null): number[] =>
  (param ?? '').split(',').flatMap((entry) => {
    const layerIndex = parseIndex(entry);
    return layerIndex === undefined ? [] : [layerIndex];
  });

const NO_BASE_LAYERS = 'none';

export const formatBaseLayers = (baseLayers: AdagucBaseLayer[]): string =>
  baseLayers
    .filter((baseLayer) => baseLayer.enabled)
    .map((baseLayer) => baseLayer.id)
    .join(',') || NO_BASE_LAYERS;

// The ids of the base maps/overlays to switch on (none for 'none') - or
// undefined to leave the defaults alone: when the parameter is missing (an
// older permalink) or empty, or names only ids this version doesn't know
// (rather than switching everything off over, say, a renamed preset). The
// id of a preset that has since been replaced stands for its replacement.
export const parseBaseLayers = (
  param: string | null,
  knownIds: string[],
): string[] | undefined => {
  if (param === NO_BASE_LAYERS) {
    return [];
  }
  const ids = (param ?? '')
    .split(',')
    .filter(Boolean)
    .map((id) => REPLACED_BASE_LAYER_IDS[id] ?? id);
  const known = [...new Set(ids)].filter((id) => knownIds.includes(id));
  return known.length > 0 ? known : undefined;
};

export interface PanelsExpanded {
  layers: boolean;
  tools: boolean;
  // Their widths while open - see panelwidths.
  widths?: PanelWidths;
}

export const formatCollapsedPanels = (panels: PanelsExpanded): string =>
  (['layers', 'tools'] as AdagucPanel[])
    .filter((panel) => !panels[panel])
    .join(',');

// The panels to collapse - none for a missing parameter (an older
// permalink), and anything it doesn't recognise is ignored.
export const parseCollapsedPanels = (param: string | null): AdagucPanel[] =>
  (param ?? '')
    .split(',')
    .filter(
      (panel): panel is AdagucPanel => panel === 'layers' || panel === 'tools',
    );

export interface PermalinkTool {
  tab: AdagucToolTab;
  subTab?: AdagucQuerySubTab;
}

export const formatTool = (
  tab: AdagucToolTab,
  subTab: AdagucQuerySubTab,
): string | undefined => {
  if (tab !== 'Query') {
    return tab === DEFAULT_TOOL_TAB ? undefined : tab;
  }
  return subTab === DEFAULT_QUERY_SUB_TAB ? tab : `${tab}$${subTab}`;
};

const findIgnoringCase = <T extends string>(
  known: readonly T[],
  value: string | undefined,
): T | undefined =>
  known.find((item) => item.toLowerCase() === value?.toLowerCase());

// Undefined for a missing parameter (an older permalink) or a tab this
// version doesn't have: the panel is then left as it is. A subtab it
// doesn't have is ignored the same way.
export const parseTool = (param: string | null): PermalinkTool | undefined => {
  const [tabName, subTabName] = (param ?? '').split('$');
  const tab = findIgnoringCase(TOOL_TABS, tabName);
  if (!tab) {
    return undefined;
  }
  const subTab =
    tab === 'Query' ? findIgnoringCase(QUERY_SUB_TABS, subTabName) : undefined;
  return subTab ? { tab, subTab } : { tab };
};

export interface PermalinkPin {
  lon: number;
  lat: number;
  srs: string;
  resolution: number;
}

// Without the rounding noise of a click: to about a decimetre.
const formatDegrees = (value: number): string =>
  String(Number(value.toFixed(6)));

export const formatPin = (
  location:
    { lon: number; lat: number; srs?: string; resolution?: number } | undefined,
): string | undefined => {
  if (
    !location ||
    !Number.isFinite(location.lon) ||
    !Number.isFinite(location.lat) ||
    !location.srs ||
    !(Number(location.resolution) > 0)
  ) {
    return undefined;
  }
  return [
    formatDegrees(location.lon),
    formatDegrees(location.lat),
    escapeField(location.srs),
    String(Number(Number(location.resolution).toPrecision(8))),
  ].join('$');
};

export const parsePin = (param: string | null): PermalinkPin | undefined => {
  const fields = (param ?? '').split('$');
  if (fields.length !== 4 || fields.some((field) => field === '')) {
    return undefined;
  }
  const lon = Number(fields[0]);
  const lat = Number(fields[1]);
  const resolution = Number(fields[3]);
  if (
    !Number.isFinite(lon) ||
    !Number.isFinite(lat) ||
    Math.abs(lat) > 90 ||
    !(resolution > 0) ||
    !Number.isFinite(resolution)
  ) {
    return undefined;
  }
  return { lon, lat, srs: unescapeField(fields[2]), resolution };
};

export interface PermalinkRiskNested {
  layerIndex: number;
  nested: boolean;
}

export const formatRiskNested = (layers: AdagucLayer[]): string =>
  layers
    .flatMap((layer, layerIndex) =>
      layer.riskProfilesNested === undefined
        ? []
        : [`${layerIndex}$${layer.riskProfilesNested ? '1' : '0'}`],
    )
    .join(',');

export const parseRiskNested = (param: string | null): PermalinkRiskNested[] =>
  (param ?? '').split(',').flatMap((entry) => {
    const fields = entry.split('$');
    const layerIndex = parseIndex(fields[0]);
    if (
      fields.length !== 2 ||
      layerIndex === undefined ||
      (fields[1] !== '1' && fields[1] !== '0')
    ) {
      return [];
    }
    return [{ layerIndex, nested: fields[1] === '1' }];
  });

// To a tenth of a percent: a pixel or two on the widest of screens.
const formatPanelWidth = (width: number | undefined): string =>
  isPanelWidth(width) ? String(Number(width.toFixed(1))) : '';

export const formatPanelWidths = (
  widths: PanelWidths | undefined,
): string | undefined => {
  const layers = formatPanelWidth(widths?.layers);
  const tools = formatPanelWidth(widths?.tools);
  return layers || tools ? `${layers}$${tools}` : undefined;
};

// The widths a permalink gives - each undefined when it gives none for
// that panel (an older permalink gives neither), or one that can't be a
// panel's share of a window.
export const parsePanelWidths = (param: string | null): PanelWidths => {
  const [layers, tools] = (param ?? '').split('$').map((field) => {
    const width = field.trim() === '' ? NaN : Number(field);
    return isPanelWidth(width) ? width : undefined;
  });
  return { layers, tools };
};
