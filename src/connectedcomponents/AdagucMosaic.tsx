import * as React from 'react';
import { Mosaic, MosaicNode } from 'react-mosaic-component';
import { AdagucPanel } from '../store/types';
import {
  PanelWidths,
  getPanelSplits,
  getPanelWidths,
} from '../utils/panelLayout';

export interface AdagucMosaicProps {
  mosaicItems: { [viewId: string]: React.ReactElement };
  // Whether the layer panel (left) and the tool panel (right) are open, or
  // collapsed into a narrow strip with just their own expand button.
  layerPanelIsExpanded: boolean;
  toolsPanelIsExpanded: boolean;
  // Called when the user drags a collapsed panel's divider: see onRelease.
  onExpandPanel: (panel: AdagucPanel) => void;
  // The open panels' widths, as percentages of the window's - their own
  // defaults when not given (see utils/panelLayout).
  panelWidths?: PanelWidths;
  // Called when the user has dragged a divider, with the width of each
  // open panel since.
  onResizePanels?: (widths: PanelWidths) => void;
}

// The first part's percentage of a split in the mosaic's layout.
const firstPercentageOf = (node: unknown): number | undefined => {
  const percentage = (node as { splitPercentages?: unknown[] } | null)
    ?.splitPercentages?.[0];
  return typeof percentage === 'number' && Number.isFinite(percentage)
    ? percentage
    : undefined;
};

export const AdagucMosaic = ({
  mosaicItems,
  layerPanelIsExpanded,
  toolsPanelIsExpanded,
  onExpandPanel,
  panelWidths,
  onResizePanels,
}: AdagucMosaicProps): React.ReactElement<AdagucMosaicProps> => {
  const layerPanelWidth = panelWidths?.layers;
  const toolsPanelWidth = panelWidths?.tools;
  // Mosaic (used uncontrolled here) resets its whole layout - including
  // any panel the user resized by dragging - whenever initialValue is a
  // new object, so it's only rebuilt when a side panel is collapsed or
  // expanded, or given another width: by a permalink, or by a drag itself
  // (see onRelease - the layout it is then reset to is the one just
  // dragged). Only initialValue is memoized, not the Mosaic itself: that
  // used to also freeze renderTile, so the tiles kept showing whatever
  // mosaicItems were current at the last collapse/expand.
  const initialValue = React.useMemo((): MosaicNode<string> => {
    // The outer split is between the layer panel and the rest; the inner
    // one, within that rest, between the map and the tool panel.
    const {
      layerPanelPercentage: leftPanelWidthPercentage,
      mapPercentage: mapWidthPercentage,
    } = getPanelSplits({
      windowWidth: Math.max(
        document.documentElement.clientWidth || 0,
        window.innerWidth || 0,
      ),
      layerPanelIsExpanded,
      toolsPanelIsExpanded,
      widths: { layers: layerPanelWidth, tools: toolsPanelWidth },
    });
    // Used to nest this under an extra, always-empty 'a' pane (0% height)
    // in a column split - react-mosaic-component still renders that
    // split's resize handle even at 0%, showing up as a thin gray bar
    // between the top bar and the map. With nothing ever shown there,
    // this is the mosaic's root directly instead.
    return {
      type: 'split',
      direction: 'row',
      splitPercentages: [
        leftPanelWidthPercentage,
        100 - leftPanelWidthPercentage,
      ],
      children: [
        'b',
        {
          type: 'split',
          direction: 'row',
          splitPercentages: [mapWidthPercentage, 100 - mapWidthPercentage],
          children: ['c', 'd'],
        },
      ],
    };
  }, [
    layerPanelIsExpanded,
    toolsPanelIsExpanded,
    layerPanelWidth,
    toolsPanelWidth,
  ]);

  return (
    <Mosaic<string>
      renderTile={(id) => mosaicItems[id]}
      initialValue={initialValue}
      // A collapsed panel only hides its contents (see LayerPanel), so
      // dragging its strip wider by the divider - easily done by accident,
      // as the divider's grab area overlaps the strip's expand button -
      // used to leave a wide, empty panel. A drag like that now expands
      // the panel properly instead. The outer split (path []) sizes the
      // layer panel, the inner one (path [1]) the tool panel.
      //
      // Any other drag gives the open panels the widths they now have -
      // both of them: the outer divider moves the tool panel's edge too.
      onRelease={(node, meta) => {
        if (meta?.type !== 'resize') {
          return;
        }
        if (meta.path.length === 0 && !layerPanelIsExpanded) {
          onExpandPanel('layers');
          return;
        }
        if (meta.path.length === 1 && !toolsPanelIsExpanded) {
          onExpandPanel('tools');
          return;
        }
        const layerPanelPercentage = firstPercentageOf(node);
        const mapPercentage = firstPercentageOf(
          (node as { children?: unknown[] } | null)?.children?.[1],
        );
        if (layerPanelPercentage === undefined || mapPercentage === undefined) {
          return;
        }
        const widths = getPanelWidths({ layerPanelPercentage, mapPercentage });
        onResizePanels?.({
          layers: layerPanelIsExpanded ? widths.layers : undefined,
          tools: toolsPanelIsExpanded ? widths.tools : undefined,
        });
      }}
    />
  );
};
