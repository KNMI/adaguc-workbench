import {
  COLLAPSED_PANEL_WIDTH,
  LAYER_PANEL_WIDTH,
  MIN_PANEL_WIDTH,
  PanelLayoutInput,
  TOOLS_PANEL_WIDTH,
  getPanelSplits,
  getPanelWidths,
  isPanelWidth,
} from './panelLayout';

// The panels' and the map's widths in pixels, in a window laid out by the
// splits for the given input.
const pixelsFor = (
  input: PanelLayoutInput,
): { layers: number; map: number; tools: number } => {
  const { layerPanelPercentage, mapPercentage } = getPanelSplits(input);
  const layers = (input.windowWidth * layerPanelPercentage) / 100;
  const rest = input.windowWidth - layers;
  const map = (rest * mapPercentage) / 100;
  return { layers, map, tools: rest - map };
};

const bothOpen = { layerPanelIsExpanded: true, toolsPanelIsExpanded: true };

describe('getPanelSplits', () => {
  it("gives each open panel its own default width until it has one, and a collapsed one its strip's", () => {
    const open = pixelsFor({ windowWidth: 2560, ...bothOpen });
    expect(open.layers).toBeCloseTo(LAYER_PANEL_WIDTH, 6);
    expect(open.tools).toBeCloseTo(TOOLS_PANEL_WIDTH, 6);

    const collapsed = pixelsFor({
      windowWidth: 2560,
      layerPanelIsExpanded: false,
      toolsPanelIsExpanded: false,
      // Kept for when they are opened again.
      widths: { layers: 30, tools: 30 },
    });
    expect(collapsed.layers).toBeCloseTo(COLLAPSED_PANEL_WIDTH, 6);
    expect(collapsed.tools).toBeCloseTo(COLLAPSED_PANEL_WIDTH, 6);
  });

  it("gives a panel its percentage of the window, whatever the window's width", () => {
    [1600, 2560, 3840].forEach((windowWidth) => {
      const pixels = pixelsFor({
        windowWidth,
        ...bothOpen,
        widths: { layers: 20, tools: 30 },
      });
      expect(pixels.layers).toBeCloseTo(windowWidth * 0.2, 6);
      expect(pixels.tools).toBeCloseTo(windowWidth * 0.3, 6);
      expect(pixels.map).toBeCloseTo(windowWidth * 0.5, 6);
    });
  });

  it('takes one width with the other at its default', () => {
    const pixels = pixelsFor({
      windowWidth: 2000,
      ...bothOpen,
      widths: { tools: 40 },
    });
    expect(pixels.layers).toBeCloseTo(LAYER_PANEL_WIDTH, 6);
    expect(pixels.tools).toBeCloseTo(800, 6);
  });

  it('falls back to the default width for a percentage that can not be one', () => {
    [0, -5, 100, 250, NaN, Infinity].forEach((percentage) => {
      const pixels = pixelsFor({
        windowWidth: 2560,
        ...bothOpen,
        widths: { layers: percentage, tools: percentage },
      });
      expect(pixels.layers).toBeCloseTo(LAYER_PANEL_WIDTH, 6);
      expect(pixels.tools).toBeCloseTo(TOOLS_PANEL_WIDTH, 6);
    });
  });

  it('keeps an open panel usable where its percentage comes to very little', () => {
    const pixels = pixelsFor({
      windowWidth: 2000,
      ...bothOpen,
      widths: { layers: 2, tools: 5 },
    });
    expect(pixels.layers).toBeCloseTo(MIN_PANEL_WIDTH, 6);
    expect(pixels.tools).toBeCloseTo(MIN_PANEL_WIDTH, 6);
  });

  it('leaves the map a fifth of the window, the open panels giving up the same part of their width', () => {
    // Two wide panels, from a link made on a larger screen.
    const wide = pixelsFor({
      windowWidth: 1000,
      ...bothOpen,
      widths: { layers: 60, tools: 30 },
    });
    expect(wide.map).toBeCloseTo(200, 6);
    expect(wide.layers / wide.tools).toBeCloseTo(2, 6);

    // The default panels on a small screen - which used to leave the map
    // no width at all.
    const small = pixelsFor({ windowWidth: 1024, ...bothOpen });
    expect(small.map).toBeCloseTo(204.8, 6);
    expect(small.layers / small.tools).toBeCloseTo(
      LAYER_PANEL_WIDTH / TOOLS_PANEL_WIDTH,
      6,
    );

    // A collapsed panel keeps its strip: only the open one gives way.
    const oneOpen = pixelsFor({
      windowWidth: 1000,
      layerPanelIsExpanded: false,
      toolsPanelIsExpanded: true,
      widths: { tools: 95 },
    });
    expect(oneOpen.layers).toBeCloseTo(COLLAPSED_PANEL_WIDTH, 6);
    expect(oneOpen.map).toBeCloseTo(200, 6);
  });

  it('still lays the panels out for a window without a width', () => {
    const { layerPanelPercentage, mapPercentage } = getPanelSplits({
      windowWidth: 0,
      ...bothOpen,
    });
    expect(layerPanelPercentage).toBeGreaterThan(0);
    expect(layerPanelPercentage).toBeLessThan(100);
    expect(mapPercentage).toBeGreaterThan(0);
    expect(mapPercentage).toBeLessThan(100);
  });
});

describe('getPanelWidths', () => {
  it("reads the panels' widths back from the layout they were laid out with", () => {
    const widths = { layers: 22.5, tools: 31.25 };

    const read = getPanelWidths(
      getPanelSplits({ windowWidth: 2560, ...bothOpen, widths }),
    );

    expect(read.layers).toBeCloseTo(22.5, 9);
    expect(read.tools).toBeCloseTo(31.25, 9);
  });
});

describe('isPanelWidth', () => {
  it('takes a percentage above 0 and below 100 only', () => {
    expect([0.1, 25, 99.9].every(isPanelWidth)).toBe(true);
    expect(
      [0, 100, -1, NaN, Infinity, '25', null, undefined].some(isPanelWidth),
    ).toBe(false);
  });
});
