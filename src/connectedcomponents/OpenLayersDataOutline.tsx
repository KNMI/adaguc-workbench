import * as React from 'react';
import { isEqual } from 'lodash';
import Feature from 'ol/Feature';
import MultiLineString from 'ol/geom/MultiLineString';
import VectorLayer from 'ol/layer/Vector';
import VectorSource from 'ol/source/Vector';
import { Stroke, Style } from 'ol/style';
import { useQueries, UseQueryResult } from '@tanstack/react-query';
import { MapContext } from '@opengeoweb/webmap-react';
import { useAppSelector } from '../store/store';
import { selectors } from '../store/selectors';
import { ViewerState } from '../store/types';
import { fetchFootprintLonLats, getDataOutline } from '../utils/dataOutline';
import { getLayerMapExtent } from '../utils/getLayerMapExtent';
import { getWMLayer } from '../utils/getWMLayer';
import { useMapProjectionCode } from './useMapProjectionCode';

export interface OpenLayersDataOutlineProps {
  mapId: string;
  zIndex: number;
}

// Drawn on the map's canvas, so in fixed colours rather than the theme's:
// a colour that neither the base maps nor the border overlays use, on a
// light edge that keeps it visible over dark data.
const LINE_COLOR = 'rgb(200, 30, 100)';
const LINE_EDGE_COLOR = 'rgba(255, 255, 255, 0.7)';

const edgeStyle = new Style({
  stroke: new Stroke({ color: LINE_EDGE_COLOR, width: 4 }),
});
// The grid's own edge.
const footprintStyle = [
  edgeStyle,
  new Style({ stroke: new Stroke({ color: LINE_COLOR, width: 2 }) }),
];
// Dashed: only the layer's bounding box, the data is somewhere inside it.
// Thinner and fainter than the grid's edge, as it says less.
const boundingBoxStyle = [
  new Style({
    stroke: new Stroke({ color: 'rgba(255, 255, 255, 0.4)', width: 2.5 }),
  }),
  new Style({
    stroke: new Stroke({
      color: 'rgba(200, 30, 100, 0.55)',
      width: 1.25,
      lineDash: [6, 6],
    }),
  }),
];

// What of a layer the outline depends on - and nothing else, so that a
// layer's time or style changing (as it does on every step of an
// animation) doesn't redraw the outlines.
interface OutlinedLayer {
  id: string;
  name: string;
  serviceUrl: string;
  isReady: boolean;
}

// Each layer's grid edge in lon/lat: null when its service can't tell (or
// couldn't be reached), undefined while it is still being asked.
const combineFootprints = (
  results: UseQueryResult<number[][] | null>[],
): (number[][] | null | undefined)[] =>
  results.map((result) =>
    result.isPending ? undefined : (result.data ?? null),
  );

// A line around the area of each data layer on the map, drawn in the
// browser like the latitude/longitude lines (see OpenLayersGraticule).
//
// For a layer of an adaguc-server that is the edge of its grid, in the
// shape the grid has in the map's projection. For any other layer - of a
// server without adaguc's WCS, or with a grid the viewer can't place - it
// is the bounding box from the layer's WMS capabilities instead, dashed to
// tell the two apart (see utils/dataOutline).
const OpenLayersDataOutline = ({
  mapId,
  zIndex,
}: OpenLayersDataOutlineProps): null => {
  const { map } = React.useContext(MapContext);

  const outlinedLayers = useAppSelector(
    (state: ViewerState): OutlinedLayer[] =>
      selectors
        .getMapLayers(state, mapId)
        .filter((layer) => layer.enabled && !layer.hasError)
        .map((layer) => ({
          id: layer.id,
          name: layer.name,
          serviceUrl: layer.serviceUrl,
          // The bounding box is read from the layer's capabilities, which
          // are there once it is ready.
          isReady: !!layer.isReady,
        })),
    isEqual,
  );

  const footprints = useQueries({
    queries: outlinedLayers.map((layer) => ({
      queryKey: ['data-outline', layer.serviceUrl, layer.name],
      queryFn: () => fetchFootprintLonLats(layer.serviceUrl, layer.name),
      // A grid stays where it is: asked for once. Not again for a service
      // that didn't answer either, until the layer is added anew.
      staleTime: Infinity,
      retry: false,
      refetchOnWindowFocus: false,
      refetchOnReconnect: false,
    })),
    combine: combineFootprints,
  });

  const srs = useMapProjectionCode();

  const [source] = React.useState(() => new VectorSource());

  React.useEffect(() => {
    if (!map) {
      return undefined;
    }
    const layer = new VectorLayer({
      source,
      zIndex,
      updateWhileAnimating: true,
      updateWhileInteracting: true,
    });
    map.addLayer(layer);
    return (): void => {
      map.removeLayer(layer);
    };
  }, [map, source, zIndex]);

  React.useEffect(() => {
    source.clear(true);
    if (!srs) {
      return;
    }
    outlinedLayers.forEach((layer, index) => {
      const footprint = footprints[index];
      if (footprint === undefined) {
        return;
      }
      const outline = getDataOutline(
        footprint,
        () => {
          const wmLayer = getWMLayer(layer.id);
          return wmLayer && getLayerMapExtent(wmLayer, srs);
        },
        srs,
      );
      if (outline) {
        const feature = new Feature(new MultiLineString(outline.pieces));
        feature.setStyle(
          outline.isFootprint ? footprintStyle : boundingBoxStyle,
        );
        source.addFeature(feature);
      }
    });
  }, [source, srs, outlinedLayers, footprints]);

  return null;
};

export default OpenLayersDataOutline;
