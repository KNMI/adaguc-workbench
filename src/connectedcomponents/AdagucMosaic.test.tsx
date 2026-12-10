import * as React from 'react';
import { render } from '@testing-library/react';
import { AdagucMosaic, AdagucMosaicProps } from './AdagucMosaic';

// react-mosaic's own layout and dragging aren't under test: this records
// the layout it is given, and lets a test end a drag the way it does.
interface SplitNode {
  splitPercentages: number[];
  children: [string, { splitPercentages: number[] }];
}
const mockMosaic = vi.hoisted(
  (): {
    initialValues: unknown[];
    release: (node: unknown, meta: unknown) => void;
  } => ({
    initialValues: [],
    release: () => {},
  }),
);
vi.mock('react-mosaic-component', () => ({
  Mosaic: (props: {
    initialValue: unknown;
    onRelease: (node: unknown, meta: unknown) => void;
  }) => {
    if (mockMosaic.initialValues.at(-1) !== props.initialValue) {
      mockMosaic.initialValues.push(props.initialValue);
    }
    mockMosaic.release = props.onRelease;
    return null;
  },
}));

const WINDOW_WIDTH = 2000;

const lastLayout = (): SplitNode =>
  mockMosaic.initialValues.at(-1) as SplitNode;

// The side panels' widths in the layout last given to the mosaic, as
// percentages of the window.
const shownWidths = (): { layers: number; tools: number } => {
  const layout = lastLayout();
  const layers = layout.splitPercentages[0];
  return {
    layers,
    tools: ((100 - layers) * layout.children[1].splitPercentages[1]) / 100,
  };
};

// A layout as react-mosaic hands it back after a drag.
const draggedTo = (layers: number, map: number): SplitNode => ({
  splitPercentages: [layers, 100 - layers],
  children: ['b', { splitPercentages: [map, 100 - map] }],
});

const renderMosaic = (props: Partial<AdagucMosaicProps> = {}) => {
  const allProps: AdagucMosaicProps = {
    mosaicItems: {},
    layerPanelIsExpanded: true,
    toolsPanelIsExpanded: true,
    onExpandPanel: vi.fn(),
    onResizePanels: vi.fn(),
    ...props,
  };
  const result = render(<AdagucMosaic {...allProps} />);
  return {
    ...allProps,
    rerenderWith: (changed: Partial<AdagucMosaicProps>): void => {
      result.rerender(<AdagucMosaic {...allProps} {...changed} />);
    },
  };
};

describe('AdagucMosaic', () => {
  beforeEach(() => {
    mockMosaic.initialValues.length = 0;
    vi.stubGlobal('innerWidth', WINDOW_WIDTH);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('opens the panels at their default widths, and at the percentages given', () => {
    const { rerenderWith } = renderMosaic();
    expect((shownWidths().layers * WINDOW_WIDTH) / 100).toBeCloseTo(494, 6);
    expect((shownWidths().tools * WINDOW_WIDTH) / 100).toBeCloseTo(500, 6);

    // As a permalink brings them.
    rerenderWith({ panelWidths: { layers: 20, tools: 35 } });

    expect(shownWidths().layers).toBeCloseTo(20, 9);
    expect(shownWidths().tools).toBeCloseTo(35, 9);
  });

  it('keeps the layout as it is while nothing about the panels changes', () => {
    // Regression guard: a new layout resets whatever is being dragged.
    const { rerenderWith } = renderMosaic({
      panelWidths: { layers: 20, tools: 35 },
    });

    rerenderWith({ mosaicItems: { b: <div /> } });
    rerenderWith({ panelWidths: { layers: 20, tools: 35 } });

    expect(mockMosaic.initialValues).toHaveLength(1);
  });

  it("tells the open panels' widths once a divider has been dragged", () => {
    const { onResizePanels } = renderMosaic();

    // The layer panel to 30% of the window; the tool panel a quarter of
    // the rest.
    mockMosaic.release(draggedTo(30, 75), { type: 'resize', path: [] });

    expect(onResizePanels).toHaveBeenCalledTimes(1);
    const widths = vi.mocked(onResizePanels)?.mock.calls[0][0];
    expect(widths?.layers).toBeCloseTo(30, 9);
    expect(widths?.tools).toBeCloseTo(17.5, 9);
  });

  it('lays the panels out just as they were dragged, given those widths back', () => {
    const { rerenderWith } = renderMosaic();

    rerenderWith({ panelWidths: { layers: 30, tools: 17.5 } });

    expect(lastLayout().splitPercentages[0]).toBeCloseTo(30, 9);
    expect(lastLayout().children[1].splitPercentages[0]).toBeCloseTo(75, 9);
  });

  it('tells no width for a collapsed panel, whose strip is not a width to keep', () => {
    const { onResizePanels } = renderMosaic({ layerPanelIsExpanded: false });

    mockMosaic.release(draggedTo(1.5, 60), { type: 'resize', path: [1] });

    expect(onResizePanels).toHaveBeenCalledWith({
      layers: undefined,
      tools: expect.closeTo(39.4, 5) as number,
    });
  });

  it("opens a collapsed panel whose own divider is dragged, rather than taking the drag's width", () => {
    const { onExpandPanel, onResizePanels } = renderMosaic({
      toolsPanelIsExpanded: false,
    });

    mockMosaic.release(draggedTo(25, 70), { type: 'resize', path: [1] });

    expect(onExpandPanel).toHaveBeenCalledWith('tools');
    expect(onResizePanels).not.toHaveBeenCalled();
  });

  it('ignores what is not the end of a drag, or a layout it can not read', () => {
    const { onResizePanels } = renderMosaic();

    mockMosaic.release(draggedTo(30, 75), { type: 'move', path: [] });
    mockMosaic.release(draggedTo(30, 75), undefined);
    mockMosaic.release('b', { type: 'resize', path: [] });
    mockMosaic.release(null, { type: 'resize', path: [] });

    expect(onResizePanels).not.toHaveBeenCalled();
  });
});
