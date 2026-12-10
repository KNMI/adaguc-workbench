import { Style } from '@opengeoweb/webmap';
import { MapLocation } from '@opengeoweb/webmap-react';
import {
  AdagucHistogramBox,
  AdagucLayer,
  AdagucMapsState,
  AdagucService,
  AdagucMapView,
  AdagucPanel,
  AdagucQuerySubTab,
  AdagucToolTab,
} from './types';
import { AddLayerInterfaceFulFilled } from './thunks';
import { isLayerInAnimation } from './animation';
import { ColorScaleRange } from '../utils/colorScaleRange';
import { LayerStyleSheet } from '../utils/styleSheet';

// Commands (view, zoom-to-layer, AutoWMS) are applied by components that
// remember the last requestId they handled, so every new command needs an
// id different from the previous one - even when it repeats the same
// payload (e.g. zooming to the same layer twice).
const nextCommandRequestId = (draftState: AdagucMapsState): number => {
  draftState.lastCommandRequestId = (draftState.lastCommandRequestId ?? 0) + 1;
  return draftState.lastCommandRequestId;
};

const getReduxLayer = (
  draftState: AdagucMapsState,
  mapId: string,
  layerIndex: number,
): AdagucLayer | null => {
  const map = draftState.maps[mapId];
  if (!map || !map.layers[layerIndex]) {
    // eslint-disable-next-line no-console
    console.error(`No layer with index ${layerIndex} found for mapId ${mapId}`);
    return null;
  }
  return map.layers[layerIndex];
};

const setDimensionForReduxLayer = (
  reduxLayer: AdagucLayer,
  dimensionName: string,
  dimensionValue: string,
) => {
  if (reduxLayer) {
    const reduxDim = reduxLayer.dimensions.find(
      (dim) => dim.name === dimensionName,
    );
    if (reduxDim) {
      reduxDim.currentValue = dimensionValue;
    } else {
      reduxLayer.dimensions.push({
        name: dimensionName,
        currentValue: dimensionValue,
      });
    }
  }
};

const getServiceByServiceUrl = (
  draftState: AdagucMapsState,
  serviceUrl: string,
): AdagucService | undefined => {
  const service = Object.values(draftState.services).find(
    (s) => s.serviceUrl === serviceUrl,
  );
  return service;
};

// Mirrors selectors.getStyleListForLayer, but as a plain (unmemoized)
// lookup - reducers run inside an Immer produce() call, and feeding that
// draft state into a memoized reselect selector leaves its cache holding a
// reference to this draft; once produce() finishes, Immer revokes the
// draft's proxy, and the next call to the selector crashes trying to
// compare against that now-revoked reference ("Cannot perform 'IsArray'
// on a proxy that has been revoked").
const getStyleListForReduxLayer = (
  draftState: AdagucMapsState,
  draftLayer: AdagucLayer,
): Style[] => {
  const service = getServiceByServiceUrl(draftState, draftLayer.serviceUrl);
  const serviceLayer = service?.layers.find((l) => l.name === draftLayer.name);
  return serviceLayer?.styles ?? [];
};

// Links a newly added layer's dimensions with the same dimension of other
// layers it has values in common with, so they're in sync by default: it
// joins those already linked together, taking on their value, or - when
// none of them is linked yet - forms a linked pair with the most recently
// added of them (the first in the list), taking on its value. Only where
// nobody chose otherwise: a dimension whose `linked` is already set either
// way (by its checkbox, a permalink, or a duplicated layer) is left as is,
// on both sides.
const linkOverlappingDimensions = (
  mapLayers: AdagucLayer[],
  draftLayer: AdagucLayer,
  overlappingDimensions: Record<string, string[]>,
): void => {
  Object.entries(overlappingDimensions).forEach(([name, layerIds]) => {
    const dimension = draftLayer.dimensions.find((dim) => dim.name === name);
    if (!dimension || dimension.linked !== undefined) {
      return;
    }
    const partners = mapLayers.flatMap((layer) => {
      if (layer.id === draftLayer.id || !layerIds.includes(layer.id)) {
        return [];
      }
      const partner = layer.dimensions.find((dim) => dim.name === name);
      return partner && partner.linked !== false ? [partner] : [];
    });
    const linkWith = partners.find((partner) => partner.linked) ?? partners[0];
    if (!linkWith) {
      return;
    }
    linkWith.linked = true;
    dimension.linked = true;
    if (linkWith.currentValue !== undefined) {
      dimension.currentValue = linkWith.currentValue;
    }
  });
};

export const reducers = {
  registerMap: (
    draftState: AdagucMapsState,
    action: { payload: { mapId: string } },
  ): AdagucMapsState => {
    const { mapId } = action.payload;
    if (!draftState.maps[mapId]) {
      draftState.maps[mapId] = {
        layers: [],
        isAnimating: false,
        isGetFeatureInfoActive: false,
        isHistogramBoxSelectActive: false,
        view: {
          srs: 'EPSG:3857',
          bbox: {
            left: -19000000,
            bottom: -19000000,
            right: 19000000,
            top: 19000000,
          },
        },
      };
    }
    return draftState;
  },
  updateMapView: (
    draftState: AdagucMapsState,
    action: { payload: { mapId: string; view: AdagucMapView } },
  ): AdagucMapsState => {
    const { mapId, view } = action.payload;
    if (!draftState.maps[mapId]) {
      return draftState;
    }
    draftState.maps[mapId].view = view;
    return draftState;
  },
  requestSetProjection: (
    draftState: AdagucMapsState,
    action: {
      payload: { mapId: string; srs: string; bbox: AdagucMapView['bbox'] };
    },
  ): AdagucMapsState => {
    const { mapId, srs, bbox } = action.payload;
    if (!draftState.maps[mapId]) {
      return draftState;
    }
    draftState.maps[mapId].viewCommand = {
      srs,
      bbox,
      requestId: nextCommandRequestId(draftState),
    };
    return draftState;
  },
  requestAutoWMSService: (
    draftState: AdagucMapsState,
    action: { payload: { service: string } },
  ): AdagucMapsState => {
    const { service } = action.payload;
    draftState.autoWMSServiceCommand = {
      service,
      requestId: nextCommandRequestId(draftState),
    };
    return draftState;
  },
  requestZoomToLayer: (
    draftState: AdagucMapsState,
    action: { payload: { mapId: string; layerId: string } },
  ): AdagucMapsState => {
    const { mapId, layerId } = action.payload;
    if (!draftState.maps[mapId]) {
      return draftState;
    }
    draftState.maps[mapId].zoomToLayerCommand = {
      layerId,
      requestId: nextCommandRequestId(draftState),
    };
    return draftState;
  },
  setGetFeatureInfoActive: (
    draftState: AdagucMapsState,
    action: { payload: { mapId: string; active: boolean } },
  ): AdagucMapsState => {
    const { mapId, active } = action.payload;
    if (!draftState.maps[mapId]) {
      return draftState;
    }
    // Deliberately keeps mapPinLocation on deactivate: both GetFeatureInfo
    // and TimeSeries read it, and switching between those tabs toggles
    // this flag without the pin itself having moved - clearing it would
    // erase whichever of them isn't currently in front.
    draftState.maps[mapId].isGetFeatureInfoActive = active;
    return draftState;
  },
  setMapPinLocation: (
    draftState: AdagucMapsState,
    action: {
      payload: { mapId: string; location: MapLocation | undefined };
    },
  ): AdagucMapsState => {
    const { mapId, location } = action.payload;
    if (!draftState.maps[mapId]) {
      return draftState;
    }
    draftState.maps[mapId].mapPinLocation = location;
    return draftState;
  },
  setHistogramBoxSelectActive: (
    draftState: AdagucMapsState,
    action: { payload: { mapId: string; active: boolean } },
  ): AdagucMapsState => {
    const { mapId, active } = action.payload;
    if (!draftState.maps[mapId]) {
      return draftState;
    }
    draftState.maps[mapId].isHistogramBoxSelectActive = active;
    return draftState;
  },
  setHistogramBox: (
    draftState: AdagucMapsState,
    action: {
      payload: { mapId: string; box: AdagucHistogramBox | undefined };
    },
  ): AdagucMapsState => {
    const { mapId, box } = action.payload;
    if (!draftState.maps[mapId]) {
      return draftState;
    }
    draftState.maps[mapId].histogramBox = box;
    return draftState;
  },
  setBaseLayerEnabled: (
    draftState: AdagucMapsState,
    action: { payload: { id: string; enabled: boolean } },
  ): AdagucMapsState => {
    const { id, enabled } = action.payload;
    const baseLayer = draftState.baseLayers.find((l) => l.id === id);
    if (baseLayer) {
      baseLayer.enabled = enabled;
    }
    return draftState;
  },
  setPanelExpanded: (
    draftState: AdagucMapsState,
    action: { payload: { panel: AdagucPanel; expanded: boolean } },
  ): AdagucMapsState => {
    const { panel, expanded } = action.payload;
    if (panel === 'layers') {
      draftState.layerPanelIsExpanded = expanded;
    } else {
      draftState.toolsPanelIsExpanded = expanded;
    }
    return draftState;
  },
  // The width of either side panel, or both, as a percentage of the
  // window's - one that isn't given stays as it is.
  setPanelWidths: (
    draftState: AdagucMapsState,
    action: { payload: { layers?: number; tools?: number } },
  ): AdagucMapsState => {
    const { layers, tools } = action.payload;
    if (layers !== undefined) {
      draftState.layerPanelWidth = layers;
    }
    if (tools !== undefined) {
      draftState.toolsPanelWidth = tools;
    }
    return draftState;
  },
  // The tool panel's tab, and with it - when given - the Queries tab's
  // subtab.
  setToolTab: (
    draftState: AdagucMapsState,
    action: { payload: { tab: AdagucToolTab; subTab?: AdagucQuerySubTab } },
  ): AdagucMapsState => {
    const { tab, subTab } = action.payload;
    draftState.toolTab = tab;
    if (subTab) {
      draftState.querySubTab = subTab;
    }
    return draftState;
  },
  setQuerySubTab: (
    draftState: AdagucMapsState,
    action: { payload: { subTab: AdagucQuerySubTab } },
  ): AdagucMapsState => {
    draftState.querySubTab = action.payload.subTab;
    return draftState;
  },
  setRiskProfileColors: (
    draftState: AdagucMapsState,
    action: { payload: { schemeId: string } },
  ): AdagucMapsState => {
    draftState.riskProfileColors = action.payload.schemeId;
    return draftState;
  },
  // Switches on exactly these base maps/overlays (by id), and every other
  // one off - e.g. as restored from a permalink.
  setEnabledBaseLayers: (
    draftState: AdagucMapsState,
    action: { payload: { ids: string[] } },
  ): AdagucMapsState => {
    const { ids } = action.payload;
    draftState.baseLayers.forEach((draftBaseLayer) => {
      draftBaseLayer.enabled = ids.includes(draftBaseLayer.id);
    });
    return draftState;
  },
  setLayerOrderByIds: (
    draftState: AdagucMapsState,
    action: { payload: { mapId: string; layerListIds: string[] } },
  ): void => {
    const { mapId, layerListIds } = action.payload;
    const map = draftState.maps[mapId];
    if (!map?.layers) {
      return;
    }
    // An id that isn't (or is no longer) on the map is skipped rather than
    // leaving an undefined hole in the layer list.
    const newLayerListOrder = layerListIds.flatMap((idToFind) => {
      const layer = map.layers.find((l) => l.id === idToFind);
      return layer ? [layer] : [];
    });
    map.layers = newLayerListOrder;
  },
  // Play/Stop for one layer's animation (a layer card's own button), or -
  // with scope 'all' - for every layer at once (the TIME panel's button).
  // Either way the animation steps through that layer's own time values.
  // Pressing it on a layer that's already animating stops the animation;
  // on any other layer, it starts animating that one instead.
  layerToggleAnimation: (
    draftState: AdagucMapsState,
    action: {
      payload: { mapId: string; layerIndex: number; scope?: 'all' | 'group' };
    },
  ): void => {
    const { mapId, layerIndex, scope = 'group' } = action.payload;
    const map = draftState.maps[mapId];
    const layer = map?.layers[layerIndex];
    if (!map || !layer) {
      return;
    }
    const stops =
      scope === 'all' ? map.isAnimating : isLayerInAnimation(map, layer.id);
    if (stops) {
      map.isAnimating = false;
      map.animation = undefined;
      return;
    }
    map.isAnimating = true;
    map.animation = { layerId: layer.id, scope };
  },
  removeLayer: (
    draftState: AdagucMapsState,
    action: { payload: { mapId: string; layerIndex: number } },
  ): void => {
    const { mapId, layerIndex } = action.payload;
    if (!draftState.maps[mapId]?.layers) {
      return;
    }

    const map = draftState.maps[mapId];
    // An animation driven by this layer's time values has nothing left to
    // step through.
    if (map.animation?.layerId === map.layers[layerIndex]?.id) {
      map.isAnimating = false;
      map.animation = undefined;
    }
    map.layers.splice(layerIndex, 1);
  },
  removeAllLayers: (
    draftState: AdagucMapsState,
    action: { payload: { mapId: string } },
  ): void => {
    const { mapId } = action.payload;
    if (!draftState.maps[mapId]?.layers) {
      return;
    }
    const map = draftState.maps[mapId];
    map.layers.length = 0;
    // Nothing left to step through (see removeLayer).
    map.isAnimating = false;
    map.animation = undefined;
  },
  changeLayerStyle: (
    draftState: AdagucMapsState,
    action: {
      payload: { mapId: string; layerIndex: number; styleName: string };
    },
  ): AdagucMapsState => {
    const { mapId, layerIndex, styleName } = action.payload;
    const draftLayer = getReduxLayer(draftState, mapId, layerIndex);
    if (!draftLayer) {
      return draftState;
    }
    const styleList = getStyleListForReduxLayer(draftState, draftLayer);
    const exists = styleList.find((style) => style.name === styleName);
    const newStyleName = styleList.length > 0 ? styleList[0].name : 'default';
    draftLayer.style = exists ? styleName : newStyleName;

    return draftState;
  },
  layerChangeOpacity: (
    draftState: AdagucMapsState,
    action: {
      payload: { mapId: string; layerIndex: number; opacity: number };
    },
  ): AdagucMapsState => {
    const { mapId, layerIndex, opacity } = action.payload;
    const draftLayer = getReduxLayer(draftState, mapId, layerIndex);
    if (draftLayer) {
      draftLayer.opacity = opacity;
    }
    return draftState;
  },
  layerChangeEnabled: (
    draftState: AdagucMapsState,
    action: {
      payload: { mapId: string; layerIndex: number; enabled: boolean };
    },
  ): AdagucMapsState => {
    const { mapId, layerIndex, enabled } = action.payload;
    const draftLayer = getReduxLayer(draftState, mapId, layerIndex);
    if (draftLayer) {
      draftLayer.enabled = enabled;
    }
    return draftState;
  },
  changeLayerName: (
    draftState: AdagucMapsState,
    action: {
      payload: { mapId: string; layerIndex: number; layerName: string };
    },
  ): void => {
    const { mapId, layerIndex, layerName } = action.payload;
    const draftLayer = getReduxLayer(draftState, mapId, layerIndex);
    if (!draftLayer) {
      return;
    }
    const service = getServiceByServiceUrl(draftState, draftLayer.serviceUrl);
    const newLayer = service?.layers.find((l) => l.name === layerName);
    if (!newLayer?.name) {
      // eslint-disable-next-line no-console
      console.error(`Layer ${layerName} not found in ${draftLayer.serviceUrl}`);
      return;
    }
    draftLayer.name = newLayer.name;
    const newStyle = draftLayer.style || newLayer.styles?.[0]?.name || '';
    reducers.changeLayerStyle(draftState, {
      payload: { mapId, layerIndex, styleName: newStyle },
    });
  },
  changeLayerDimension: (
    draftState: AdagucMapsState,
    action: {
      payload: {
        mapId: string;
        layerIndex: number;
        dimensionName: string;
        dimensionValue: string;
        // Set when auto-update itself moves the layer to its default time.
        fromAutoUpdate?: boolean;
        // Set when the time moves into a newly chosen model run's steps
        // (see useReferenceTimeSteps), rather than being picked by hand.
        fromReferenceTime?: boolean;
      };
    },
  ): void => {
    const {
      mapId,
      layerIndex,
      dimensionName,
      dimensionValue,
      fromAutoUpdate,
      fromReferenceTime,
    } = action.payload;
    const draftLayer = getReduxLayer(draftState, mapId, layerIndex);
    if (!draftLayer) {
      return;
    }
    // Picking a value by hand stops the animation that layer is part of -
    // an animation of other layers carries on.
    const map = draftState.maps[mapId];
    if (isLayerInAnimation(map, draftLayer.id)) {
      map.isAnimating = false;
      map.animation = undefined;
    }
    // And a time picked by hand (here, or through a linked layer below)
    // ends auto-update, rather than it jumping back to the default time.
    const stopsAutoUpdate =
      dimensionName === 'time' && !fromAutoUpdate && !fromReferenceTime;
    if (stopsAutoUpdate) {
      draftLayer.autoUpdate = undefined;
    }

    setDimensionForReduxLayer(draftLayer, dimensionName, dimensionValue);

    // Linked dimensions (the checkbox in front of each slider, see
    // setLayerDimensionLinked) form one sync group: a change to a linked
    // one goes to every other linked one. An unlinked dimension is outside
    // that group in both directions - changing it moves nothing else.
    const changedDimension = draftLayer.dimensions.find(
      (dim) => dim.name === dimensionName,
    );
    if (!changedDimension?.linked) {
      return;
    }
    draftState.maps[mapId].layers.forEach((otherLayer) => {
      if (otherLayer.id === draftLayer.id) {
        return;
      }
      const otherDim = otherLayer.dimensions.find(
        (dim) => dim.name === dimensionName,
      );
      if (otherDim?.linked) {
        setDimensionForReduxLayer(otherLayer, dimensionName, dimensionValue);
        if (stopsAutoUpdate) {
          // eslint-disable-next-line no-param-reassign
          otherLayer.autoUpdate = undefined;
        }
      }
    });
  },
  setLayerRiskProfilesNested: (
    draftState: AdagucMapsState,
    action: {
      payload: { mapId: string; layerIndex: number; nested: boolean };
    },
  ): void => {
    const { mapId, layerIndex, nested } = action.payload;
    const draftLayer = getReduxLayer(draftState, mapId, layerIndex);
    if (draftLayer) {
      draftLayer.riskProfilesNested = nested;
    }
  },
  // Sets the values a layer's colours run between, or - without a range -
  // goes back to its style's own. See AdagucLayer.colorScaleRange.
  setLayerColorScaleRange: (
    draftState: AdagucMapsState,
    action: {
      payload: { mapId: string; layerIndex: number; range?: ColorScaleRange };
    },
  ): void => {
    const { mapId, layerIndex, range } = action.payload;
    const draftLayer = getReduxLayer(draftState, mapId, layerIndex);
    if (!draftLayer) {
      return;
    }
    if (range) {
      draftLayer.colorScaleRange = { min: range.min, max: range.max };
    } else {
      delete draftLayer.colorScaleRange;
    }
  },
  // Keeps what is written in a layer's Style subtab, or - without a draft -
  // forgets it. See AdagucLayer.styleSheetDraft.
  setLayerStyleSheetDraft: (
    draftState: AdagucMapsState,
    action: {
      payload: { mapId: string; layerIndex: number; draft?: string };
    },
  ): void => {
    const { mapId, layerIndex, draft } = action.payload;
    const draftLayer = getReduxLayer(draftState, mapId, layerIndex);
    if (!draftLayer) {
      return;
    }
    if (draft === undefined) {
      delete draftLayer.styleSheetDraft;
    } else {
      draftLayer.styleSheetDraft = draft;
    }
  },
  // Sets the STYLESHEET a layer is drawn with, or - without one - goes back
  // to its style. Either way, what was written for it is then what it has.
  // See AdagucLayer.styleSheet.
  setLayerStyleSheet: (
    draftState: AdagucMapsState,
    action: {
      payload: {
        mapId: string;
        layerIndex: number;
        styleSheet?: LayerStyleSheet;
      };
    },
  ): void => {
    const { mapId, layerIndex, styleSheet } = action.payload;
    const draftLayer = getReduxLayer(draftState, mapId, layerIndex);
    if (!draftLayer) {
      return;
    }
    if (styleSheet) {
      draftLayer.styleSheet = {
        xml: styleSheet.xml,
        encoded: styleSheet.encoded,
      };
    } else {
      delete draftLayer.styleSheet;
    }
    delete draftLayer.styleSheetDraft;
  },
  // Records which model run the layer's time steps were set to - see
  // AdagucLayer.timeStepsFor.
  setLayerTimeStepsFor: (
    draftState: AdagucMapsState,
    action: {
      payload: { mapId: string; layerIndex: number; referenceTime: string };
    },
  ): void => {
    const { mapId, layerIndex, referenceTime } = action.payload;
    const draftLayer = getReduxLayer(draftState, mapId, layerIndex);
    if (draftLayer) {
      draftLayer.timeStepsFor = referenceTime;
    }
  },
  setLayerAutoUpdate: (
    draftState: AdagucMapsState,
    action: {
      payload: { mapId: string; layerIndex: number; autoUpdate: boolean };
    },
  ): void => {
    const { mapId, layerIndex, autoUpdate } = action.payload;
    const draftLayer = getReduxLayer(draftState, mapId, layerIndex);
    if (draftLayer) {
      draftLayer.autoUpdate = autoUpdate || undefined;
    }
  },
  // Toggles whether a layer's dimension is "linked": changing it on any
  // other linked layer then also updates this one, and vice versa - see
  // changeLayerDimension's propagation.
  setLayerDimensionLinked: (
    draftState: AdagucMapsState,
    action: {
      payload: {
        mapId: string;
        layerIndex: number;
        dimensionName: string;
        linked: boolean;
      };
    },
  ): void => {
    const { mapId, layerIndex, dimensionName, linked } = action.payload;
    const draftLayer = getReduxLayer(draftState, mapId, layerIndex);
    if (!draftLayer) {
      return;
    }
    const dim = draftLayer.dimensions.find((d) => d.name === dimensionName);
    if (dim) {
      dim.linked = linked;
    }
  },
  // Mirrors the layer's own time-animation step back into redux, so the
  // sidebar's time slider (which reads the layer's redux-tracked
  // dimensions) follows along. Deliberately doesn't touch isAnimating or
  // link other layers like changeLayerDimension does: this fires on every
  // animation tick, and either of those would fight the animation itself.
  syncAnimatedLayerDimension: (
    draftState: AdagucMapsState,
    action: {
      payload: {
        mapId: string;
        layerIndex: number;
        dimensionName: string;
        dimensionValue: string;
      };
    },
  ): void => {
    const { mapId, layerIndex, dimensionName, dimensionValue } = action.payload;
    const draftLayer = getReduxLayer(draftState, mapId, layerIndex);
    if (!draftLayer) {
      return;
    }
    setDimensionForReduxLayer(draftLayer, dimensionName, dimensionValue);
  },
  fullFillfetchWMSService: (
    draftState: AdagucMapsState,
    action: { payload: AdagucService },
  ): void => {
    const { payload } = action;
    const { id, layers, serviceUrl } = payload;
    draftState.services[id] = {
      id,
      layers,
      serviceUrl,
    };
  },
  fullFillAddLayer: (
    draftState: AdagucMapsState,
    action: { payload: AddLayerInterfaceFulFilled },
  ): void => {
    reducers.registerMap(draftState, action);
    const {
      serviceUrl,
      name,
      mapId,
      id,
      dimensions,
      enabled,
      styleName,
      opacity,
      hasError,
    } = action.payload;
    const service = getServiceByServiceUrl(draftState, serviceUrl);
    const layers = service ? service.layers : [];
    const layer = layers.find((layeri) => layeri.name === name);
    // Add the layer even when it isn't (yet) in the available-layers list:
    // some services don't enumerate their layers via GetCapabilities even
    // though the layer itself works fine, and a layer the service
    // genuinely doesn't have should still show up in the layer list
    // rather than vanish silently, so the user can see what was requested.
    draftState.maps[mapId].layers.unshift({
      name,
      enabled: enabled ?? true,
      serviceUrl,
      id,
      style: styleName || layer?.styles?.[0]?.name || '',
      dimensions,
      opacity: opacity ?? 1,
      isReady: false,
      hasError,
    });
  },
  // Called once a layer's WMS capabilities have been parsed (via
  // OpenLayersLayer's onInitializeLayer), to keep redux's dimensions/style
  // in sync with what the layer actually supports.
  //
  // Flipping isReady is what actually matters here: the layer panel reads
  // its title and dimension list from the live WMLayer registry, not from
  // redux, so it only notices that data exists once it re-renders for some
  // other reason. The selectors it subscribes through do a deep-equality
  // result check, so merely re-dispatching dimensions/style that already
  // match (the common case, since the add-layer thunk already parses the
  // layer once before this fires) would never be seen as a change. isReady
  // going false -> true always is one, which is what forces that re-render.
  initializeLayer: (
    draftState: AdagucMapsState,
    action: {
      payload: {
        mapId: string;
        layerId: string;
        style?: string;
        dimensions?: AdagucLayer['dimensions'];
        // For each of the layer's dimensions, the other layers on the map
        // whose same dimension has values in common with it (see
        // findOverlappingDimensions) - those it's linked with by default.
        overlappingDimensions?: Record<string, string[]>;
      };
    },
  ): AdagucMapsState => {
    const { mapId, layerId, style, dimensions, overlappingDimensions } =
      action.payload;
    const draftLayer = draftState.maps[mapId]?.layers.find(
      (l) => l.id === layerId,
    );
    if (!draftLayer) {
      return draftState;
    }
    const isFirstInitialization = !draftLayer.isReady;
    draftLayer.isReady = true;
    if (dimensions?.length) {
      // `linked` is the user's own choice (the link checkbox in front of
      // each slider), which the layer itself knows nothing about - keep it.
      // This also runs again whenever a map layer is remounted, e.g. when
      // an animation starts.
      draftLayer.dimensions = dimensions.map((dimension) => {
        const linked = draftLayer.dimensions.find(
          (existing) => existing.name === dimension.name,
        )?.linked;
        return linked === undefined ? dimension : { ...dimension, linked };
      });
    }
    if (style) {
      draftLayer.style = style;
    }
    // Only when the layer is first added - this runs again whenever its
    // map layer is remounted (e.g. when an animation starts), by when the
    // user may have unlinked what was linked here.
    if (isFirstInitialization && overlappingDimensions) {
      linkOverlappingDimensions(
        draftState.maps[mapId].layers,
        draftLayer,
        overlappingDimensions,
      );
    }
    return draftState;
  },
};
