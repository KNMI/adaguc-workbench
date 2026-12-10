import { Bbox, LayerProps, LayerType } from '@opengeoweb/webmap';
import { MapLocation } from '@opengeoweb/webmap-react';
import { ColorScaleRange } from '../utils/colorScaleRange';
import { LayerStyleSheet } from '../utils/styleSheet';

export interface AdagucLayerDimension {
  name: string;
  // Can be missing: a service may advertise a dimension with no values and
  // no default (e.g. a dataset without data yet).
  currentValue?: string;
  // When true, changing this dimension on any layer (see
  // reducers.changeLayerDimension) also updates this one to match - lets
  // e.g. several layers' own time sliders be "linked" into one sync group.
  linked?: boolean;
}
export interface AdagucLayer {
  name: string;
  serviceUrl: string;
  id: string;
  style: string;
  dimensions: AdagucLayerDimension[];
  enabled: boolean;
  opacity: number;
  // Flips to true once the layer's WMS capabilities have been parsed (see
  // the initializeLayer reducer). Exists purely so that, unlike dimensions
  // or style, this is guaranteed to be a real value change the first time
  // it happens — selectors here use a deep-equality result check, so
  // dispatching data that happens to already match redux's current value
  // (the common case, since the add-layer thunk already parses once) would
  // otherwise never cause the layer panel to re-render and pick up the
  // live WMLayer instance (title, dimension ranges) it reads separately.
  isReady?: boolean;
  // True when the add-layer flow couldn't fully resolve this layer (e.g.
  // the service was unreachable, or doesn't have a layer by this name) -
  // see thunks.addLayer. The layer is still added, just with no dimensions.
  hasError?: boolean;
  // Keeps the layer at the default time its WMS server advertises,
  // checking for a new one every 20 seconds (see useLayerAutoUpdate) -
  // until the time is changed by hand.
  autoUpdate?: boolean;
  // The reference_time (model run) the layer's time steps were last set to
  // (see useReferenceTimeSteps) - also what makes its time slider and the
  // TIME panel, which read those steps from the WMLayer, redraw.
  timeStepsFor?: string;
  // The RiskProfiles chart's "Profiles contain each other" checkbox, once
  // it has been used (or a permalink set it) - read from the data until
  // then.
  riskProfilesNested?: boolean;
  // The values the layer's colours run between, once set in its "Color
  // range" tab - the range of its style until then. See
  // utils/colorScaleRange.
  colorScaleRange?: ColorScaleRange;
  // The STYLESHEET the layer is drawn with, once one was applied in the
  // Style subtab - instead of its style, on a server that allows it. See
  // utils/styleSheet.
  styleSheet?: LayerStyleSheet;
  // What is written in the Style subtab, while it differs from what was
  // applied - kept here so that it survives switching tabs.
  styleSheetDraft?: string;
}

export interface AdagucService {
  id: string;
  serviceUrl: string;
  layers: LayerProps[];
}

export interface AdagucMapView {
  srs: string;
  bbox: Bbox;
}

export interface AdagucViewCommand {
  srs: string;
  bbox: Bbox;
  requestId: number;
}

export interface AdagucZoomToLayerCommand {
  layerId: string;
  requestId: number;
}

export interface AdagucHistogramBox {
  bbox: Bbox;
  srs: string;
  // The box's own on-screen size as dragged, in device pixels - passed
  // through as the GetHistoGram request's WIDTH/HEIGHT (sampling density),
  // matching adaguc-viewer's legacy histogram tool rather than a fixed grid.
  pixelWidth: number;
  pixelHeight: number;
}

// What an animation runs over: the layer whose own time steps drive it,
// and whether every layer follows ('all' - the TIME panel's Play) or just
// that layer and the layers linked with it ('group' - a layer card's Play).
export interface AdagucAnimation {
  layerId: string;
  scope: 'all' | 'group';
}

export interface AdagucMap {
  isAnimating: boolean;
  // Set while isAnimating; see isLayerInAnimation (store/animation.ts).
  animation?: AdagucAnimation;
  layers: AdagucLayer[];
  view: AdagucMapView;
  viewCommand?: AdagucViewCommand;
  zoomToLayerCommand?: AdagucZoomToLayerCommand;
  isGetFeatureInfoActive: boolean;
  mapPinLocation?: MapLocation;
  isHistogramBoxSelectActive: boolean;
  histogramBox?: AdagucHistogramBox;
}
export interface AdagucAutoWMSServiceCommand {
  service: string;
  requestId: number;
}

// A predefined entry in the Baselayers tab (see BaseLayersPanel) - ported
// from adaguc-viewer's own baseLayerConfiguration list of selectable base
// maps/overlays. Unlike AdagucLayer, these aren't added/removed by the
// user - the list itself is fixed, only `enabled` is ever toggled.
export interface AdagucBaseLayer {
  id: string;
  name: string;
  title: string;
  layerType: LayerType.baseLayer | LayerType.overLayer;
  enabled: boolean;
  type?: string;
  format?: string;
  service?: string;
  // A WMS style other than the layer's default, e.g. one of several outline
  // colours for the same borders layer.
  style?: string;
  // For latitude/longitude lines the viewer draws itself: about how many
  // meridians, and how many parallels, in view.
  lineCount?: number;
}

// A layer that is being added: shown in the layers panel straight away,
// while its service's capabilities are still being fetched. Not a layer of
// the map (yet) - only the panel shows it.
export interface AdagucPendingLayer {
  // The add-layer request it stands for (its thunk's requestId).
  requestId: string;
  mapId: string;
  // Missing when the service's first layer is going to be added.
  name?: string;
  serviceUrl: string;
}

export interface AdagucLayerAddedNotice {
  // The add-layer request it's about - a new one shows anew.
  requestId: string;
  layerName: string;
  layerTitle?: string;
  // The layer was added, but its service couldn't be (fully) read.
  hasError?: boolean;
}

export interface AdagucMapsState {
  maps: Record<string, AdagucMap>;
  services: Record<string, AdagucService>;
  // Not tied to a specific map: the AutoWMS panel is a single, global tool
  // (see SideToolPanel) - set when the top bar's "custom WMS service" field
  // is given a URL that looks like an AutoWMS explorer endpoint rather than
  // a plain OGC WMS GetCapabilities url, so it opens there instead of being
  // added as a map layer.
  autoWMSServiceCommand?: AdagucAutoWMSServiceCommand;
  // Also not tied to a specific map, for the same reason as above - this
  // app only ever has the one map.
  baseLayers: AdagucBaseLayer[];
  // The requestId handed out to the most recent view / zoom-to-layer /
  // AutoWMS command. Kept here rather than in a module-level variable so
  // reducers stay pure: each store (and each test) has its own count.
  lastCommandRequestId?: number;
  // Whether the layer panel (left) and the tool panel (right) are open, or
  // collapsed into a narrow strip - both open when unset.
  layerPanelIsExpanded?: boolean;
  toolsPanelIsExpanded?: boolean;
  // How wide those panels are while open, as a percentage of the window's
  // width - once dragged to a width, or brought by a permalink. Until then
  // each has its own default width (see utils/panelLayout).
  layerPanelWidth?: number;
  toolsPanelWidth?: number;
  // Which tab the tool panel shows, and which subtab its Queries tab - the
  // first of each when unset. Here rather than in those panels, so that a
  // permalink can carry them.
  toolTab?: AdagucToolTab;
  querySubTab?: AdagucQuerySubTab;
  // The RiskProfiles charts' colour scheme (its id), once one was picked
  // or a permalink brought one - until then it is the browser's own
  // remembered choice (see utils/riskProfileColorChoice).
  riskProfileColors?: string;
  // Layers being added, newest first (see AdagucPendingLayer).
  pendingLayers?: AdagucPendingLayer[];
  // The layer most recently added by the user (an add-layer request with
  // `announce`), for LayerAddedSnackbar to confirm.
  layerAddedNotice?: AdagucLayerAddedNotice;
}

export type AdagucPanel = 'layers' | 'tools';

// The tool panel's tabs, and the subtabs of its Queries tab.
export const TOOL_TABS = [
  'AUTOWMS',
  'Query',
  'Legend',
  'Baselayers',
  'Time',
] as const;
export type AdagucToolTab = (typeof TOOL_TABS)[number];

export const QUERY_SUB_TABS = [
  'GetFeatureInfo',
  'TimeSeries',
  'Profile',
  'RiskProfiles',
  'Histogram',
  'Style',
] as const;
export type AdagucQuerySubTab = (typeof QUERY_SUB_TABS)[number];

export const DEFAULT_TOOL_TAB: AdagucToolTab = 'AUTOWMS';
export const DEFAULT_QUERY_SUB_TAB: AdagucQuerySubTab = 'GetFeatureInfo';

export interface ViewerState {
  viewer: AdagucMapsState;
}
