// How the window is shared between the layer panel (left), the map and the
// tool panel (right) - see AdagucMosaic, which lays them out with it.
//
// A panel's width is a percentage of the window's once it has been dragged
// (or a permalink brought one), so that it comes out alike on another
// screen. Until then it has a fixed width in pixels.

// Wide enough that the footer icon row (now 8 icons, including the two
// move-up/move-down buttons) still leaves the opacity slider between
// them some real room, instead of squeezing it down to a sliver.
export const LAYER_PANEL_WIDTH = 494; // 380 * 1.3
export const TOOLS_PANEL_WIDTH = 500;
// Either side panel, collapsed: just wide enough for its expand button.
export const COLLAPSED_PANEL_WIDTH = 30;
// No open panel narrower than this, whatever its percentage comes to on a
// small screen...
export const MIN_PANEL_WIDTH = 200;
// ...and the map always keeps this share of the window: the open panels
// make room for it, each giving up the same part of its width.
export const MIN_MAP_SHARE = 0.2;
// The window's width where it can't be told (it has none yet).
const FALLBACK_WINDOW_WIDTH = 1280;

export interface PanelWidths {
  // Percentages of the window's width. Undefined: the panel's own default.
  layers?: number;
  tools?: number;
}

export interface PanelLayoutInput {
  windowWidth: number;
  layerPanelIsExpanded: boolean;
  toolsPanelIsExpanded: boolean;
  widths?: PanelWidths;
}

// The two splits the panels are laid out with: the outer one between the
// layer panel and the rest, the inner one - within that rest - between the
// map and the tool panel. Each is the first part's percentage.
export interface PanelSplits {
  layerPanelPercentage: number;
  mapPercentage: number;
}

// A panel's width as a percentage of the window that can be used: a number
// above 0 and below 100.
export const isPanelWidth = (value: unknown): value is number =>
  typeof value === 'number' &&
  Number.isFinite(value) &&
  value > 0 &&
  value < 100;

export const getPanelSplits = ({
  windowWidth,
  layerPanelIsExpanded,
  toolsPanelIsExpanded,
  widths,
}: PanelLayoutInput): PanelSplits => {
  const total = windowWidth > 0 ? windowWidth : FALLBACK_WINDOW_WIDTH;
  const openWidth = (
    percentage: number | undefined,
    defaultWidth: number,
  ): number =>
    isPanelWidth(percentage)
      ? Math.max(MIN_PANEL_WIDTH, (percentage / 100) * total)
      : defaultWidth;
  let left = layerPanelIsExpanded
    ? openWidth(widths?.layers, LAYER_PANEL_WIDTH)
    : COLLAPSED_PANEL_WIDTH;
  let right = toolsPanelIsExpanded
    ? openWidth(widths?.tools, TOOLS_PANEL_WIDTH)
    : COLLAPSED_PANEL_WIDTH;

  // More than the map can spare - two default panels on a small screen, or
  // two wide ones from a larger: the open panels shrink alike.
  const room = total * (1 - MIN_MAP_SHARE);
  if (left + right > room) {
    const open =
      (layerPanelIsExpanded ? left : 0) + (toolsPanelIsExpanded ? right : 0);
    const collapsed = left + right - open;
    const scale = open > 0 ? Math.max(0, room - collapsed) / open : 1;
    if (layerPanelIsExpanded) {
      left *= scale;
    }
    if (toolsPanelIsExpanded) {
      right *= scale;
    }
  }

  return {
    layerPanelPercentage: (left / total) * 100,
    mapPercentage: 100 - (right / (total - left)) * 100,
  };
};

// The other way around: the panels' widths, as percentages of the window,
// in a layout with these splits.
export const getPanelWidths = ({
  layerPanelPercentage,
  mapPercentage,
}: PanelSplits): Required<PanelWidths> => ({
  layers: layerPanelPercentage,
  tools: ((100 - layerPanelPercentage) * (100 - mapPercentage)) / 100,
});
