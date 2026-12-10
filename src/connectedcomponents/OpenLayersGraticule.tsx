import * as React from 'react';
import Feature from 'ol/Feature';
import MultiLineString from 'ol/geom/MultiLineString';
import Point from 'ol/geom/Point';
import VectorLayer from 'ol/layer/Vector';
import VectorSource from 'ol/source/Vector';
import { unByKey } from 'ol/Observable';
import { Fill, Stroke, Style, Text } from 'ol/style';
import { MapContext } from '@opengeoweb/webmap-react';
import {
  buildGraticule,
  buildProjectionGrid,
  GraticuleLabel,
  LabelEdge,
} from '../utils/graticule';

// Which lines: those of latitude and longitude, or the grid of the map's
// own projection (see utils/graticule).
export type GraticuleGrid = 'lonlat' | 'projection';

export interface OpenLayersGraticuleProps {
  zIndex: number;
  grid?: GraticuleGrid;
  // About how many lines each way - the builder's own number when left out.
  lineCount?: number;
}

// Drawn on the map's canvas, so in fixed colours rather than the theme's:
// a blue-grey that shows on the light and the dark base maps alike, with a
// light edge around the labels to keep them readable over data. The grid
// of the projection in a brown instead, to tell the two apart when both
// are on the map.
const COLORS: Record<GraticuleGrid, { line: string; label: string }> = {
  lonlat: { line: 'rgba(40, 70, 110, 0.6)', label: 'rgb(25, 45, 75)' },
  projection: { line: 'rgba(125, 60, 20, 0.6)', label: 'rgb(95, 40, 10)' },
};
const LINE_EDGE_COLOR = 'rgba(255, 255, 255, 0.35)';
const LABEL_EDGE_COLOR = 'rgba(255, 255, 255, 0.9)';
const LABEL_FONT = '11px "Roboto", "Helvetica", "Arial", sans-serif';
// Pixels between a label and the edge of the map it sits at.
const LABEL_MARGIN = 4;

// A faint light line under each dark one: on a dark base map (satellite
// imagery) it is that one that shows.
const lineStyle = (grid: GraticuleGrid): Style[] => [
  new Style({ stroke: new Stroke({ color: LINE_EDGE_COLOR, width: 3 }) }),
  new Style({ stroke: new Stroke({ color: COLORS[grid].line, width: 1 }) }),
];

// Text drawn inward from the edge of the map the label sits at.
const LABEL_PLACEMENT: Record<
  LabelEdge,
  {
    textAlign: CanvasTextAlign;
    textBaseline: CanvasTextBaseline;
    offsetX: number;
    offsetY: number;
  }
> = {
  top: {
    textAlign: 'center',
    textBaseline: 'top',
    offsetX: 0,
    offsetY: LABEL_MARGIN,
  },
  bottom: {
    textAlign: 'center',
    textBaseline: 'bottom',
    offsetX: 0,
    offsetY: -LABEL_MARGIN,
  },
  left: {
    textAlign: 'left',
    textBaseline: 'middle',
    offsetX: LABEL_MARGIN,
    offsetY: 0,
  },
  right: {
    textAlign: 'right',
    textBaseline: 'middle',
    offsetX: -LABEL_MARGIN,
    offsetY: 0,
  },
  none: { textAlign: 'center', textBaseline: 'middle', offsetX: 0, offsetY: 0 },
};

const labelStyle = (label: GraticuleLabel, grid: GraticuleGrid): Style =>
  new Style({
    text: new Text({
      text: label.text,
      font: LABEL_FONT,
      fill: new Fill({ color: COLORS[grid].label }),
      stroke: new Stroke({ color: LABEL_EDGE_COLOR, width: 3 }),
      ...LABEL_PLACEMENT[label.edge],
    }),
  });

// The lines as map features, in the view's projection.
export const graticuleFeatures = (
  extent: number[],
  srs: string,
  grid: GraticuleGrid = 'lonlat',
  lineCount?: number,
): Feature[] => {
  const graticule =
    grid === 'projection'
      ? buildProjectionGrid(extent, srs, lineCount)
      : buildGraticule(extent, srs, lineCount);
  if (!graticule) {
    return [];
  }
  const style = lineStyle(grid);
  const features: Feature[] = [];
  graticule.lines.forEach((line) => {
    const lineFeature = new Feature(new MultiLineString(line.pieces));
    lineFeature.setStyle(style);
    features.push(lineFeature);
    if (line.label) {
      const labelFeature = new Feature(new Point(line.label.coordinate));
      labelFeature.setStyle(labelStyle(line.label, grid));
      features.push(labelFeature);
    }
  });
  return features;
};

// Latitude/longitude lines over the map, drawn in the browser - unlike the
// other overlays, which are images from a server. That is what lets the
// lines follow the view: about ten meridians and ten parallels at any zoom
// level (or as many as asked for), each labelled where it leaves the map.
// Or, in the same way, the grid of the map's own projection (see
// utils/graticule for both).
const OpenLayersGraticule = ({
  zIndex,
  grid = 'lonlat',
  lineCount,
}: OpenLayersGraticuleProps): null => {
  const { map } = React.useContext(MapContext);

  React.useEffect(() => {
    if (!map) {
      return undefined;
    }
    const source = new VectorSource();
    const layer = new VectorLayer({
      source,
      zIndex,
      // Leaves out a label that would overlap another one.
      declutter: true,
      updateWhileAnimating: true,
      updateWhileInteracting: true,
    });
    map.addLayer(layer);

    // The lines belong to one view of the map: redrawn whenever what the
    // map shows has changed - a pan, a zoom, a resize or another
    // projection. Checked after each rendering of the map, which is what
    // all of those lead to (changing the lines renders the map once more,
    // by then showing the same view - which ends it).
    let drawnFor = '';
    const update = (): void => {
      const size = map.getSize();
      const view = map.getView();
      if (!size || !view.isDef()) {
        return;
      }
      const extent = view.calculateExtent(size);
      const srs = view.getProjection().getCode();
      const current = `${srs} ${extent.join(' ')}`;
      if (current === drawnFor) {
        return;
      }
      drawnFor = current;
      source.clear(true);
      source.addFeatures(graticuleFeatures(extent, srs, grid, lineCount));
    };
    const listenerKey = map.on('postrender', update);
    update();

    return (): void => {
      unByKey(listenerKey);
      map.removeLayer(layer);
    };
  }, [map, zIndex, grid, lineCount]);

  return null;
};

export default OpenLayersGraticule;
