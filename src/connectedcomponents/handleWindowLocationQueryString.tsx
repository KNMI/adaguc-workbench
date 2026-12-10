import { fromLonLat, get as getOlProjection } from 'ol/proj';
import { MapLocation } from '@opengeoweb/webmap-react';
import { getWMLayer } from '../utils/getWMLayer';
import {
  PermalinkLayer,
  parseBbox,
  parsePermalinkLayers,
} from '../utils/permalinkView';
import { AppThunkDispatch, actions } from '../store/store';
import { thunks } from '../store/thunks';
import {
  AdagucBaseLayer,
  AdagucMap,
  AdagucQuerySubTab,
  AdagucToolTab,
} from '../store/types';
import { DEFAULT_BASE_LAYERS } from '../utils/baseLayerPresets';
import { findRiskProfileColorScheme } from '../utils/riskProfileColorChoice';
import {
  formatAnimation,
  formatAutoUpdate,
  formatBaseLayers,
  formatCollapsedPanels,
  formatLayerDimensions,
  formatPanelWidths,
  formatPin,
  formatRiskNested,
  formatTool,
  PanelsExpanded,
  parseAnimation,
  parseAutoUpdate,
  parseBaseLayers,
  parseCollapsedPanels,
  parseLayerDimensions,
  parsePanelWidths,
  parsePin,
  parseRiskNested,
  parseTool,
  PermalinkPin,
} from './permalinkLayerState';

// What the tool panel shows, for a permalink to carry (see makePermaLink).
export interface PermalinkTools {
  tab: AdagucToolTab;
  subTab: AdagucQuerySubTab;
  // The RiskProfiles charts' colour scheme, by its id.
  riskProfileColors?: string;
}

// A permalink's pin as the point clicked on the map it stands for: also
// where that is in the projection it was clicked in, which the requests
// for a point are made with. Undefined for a projection this viewer
// doesn't know, or one the point isn't in.
const toMapLocation = (pin: PermalinkPin): MapLocation | undefined => {
  try {
    if (!getOlProjection(pin.srs)) {
      return undefined;
    }
    const [projectionX, projectionY] = fromLonLat([pin.lon, pin.lat], pin.srs);
    if (!Number.isFinite(projectionX) || !Number.isFinite(projectionY)) {
      return undefined;
    }
    return {
      lon: pin.lon,
      lat: pin.lat,
      srs: pin.srs,
      resolution: pin.resolution,
      projectionX,
      projectionY,
    };
  } catch {
    return undefined;
  }
};

const URLEncode = (value: string): string => encodeURIComponent(value);

const addLayers = async (
  layerList: PermalinkLayer[],
  mapId: string,
  dispatch: AppThunkDispatch,
) => {
  // eslint-disable-next-line @typescript-eslint/no-misused-promises, no-async-promise-executor
  return new Promise<void>(async (resolve) => {
    for (const layer of layerList.reverse()) {
      await dispatch(
        thunks.addLayer({
          mapId,
          serviceUrl: layer.service,
          name: layer.name,
          enabled: layer.enabled,
          opacity: layer.opacity,
          styleName: layer.style,
        }),
      )
        .unwrap()
        .catch((e) => {
          // eslint-disable-next-line no-console
          console.warn(e);
        });
    }

    resolve();
  });
};
// Sets the map up as a permalink's query string (see makePermaLink)
// describes it. With replaceLayers, the layers it names take the place of
// those on the map; otherwise they're added to them (opening the app,
// whose map starts out empty).
export const applyPermalink = (
  mapId: string,
  dispatch: AppThunkDispatch,
  search: string,
  { replaceLayers = false }: { replaceLayers?: boolean } = {},
) => {
  const lowerCaseUrlParams = new URLSearchParams(search);

  const srs = lowerCaseUrlParams.get('srs');
  const parsedBbox = parseBbox(lowerCaseUrlParams.get('bbox'));
  if (srs && parsedBbox) {
    dispatch(actions.requestSetProjection({ mapId, srs, bbox: parsedBbox }));
  }

  const baseLayerIds = parseBaseLayers(
    lowerCaseUrlParams.get('baselayers'),
    DEFAULT_BASE_LAYERS.map((baseLayer) => baseLayer.id),
  );
  if (baseLayerIds) {
    dispatch(actions.setEnabledBaseLayers({ ids: baseLayerIds }));
  }

  parseCollapsedPanels(lowerCaseUrlParams.get('collapsed')).forEach((panel) => {
    dispatch(actions.setPanelExpanded({ panel, expanded: false }));
  });

  const panelWidths = parsePanelWidths(lowerCaseUrlParams.get('panelwidths'));
  if (panelWidths.layers !== undefined || panelWidths.tools !== undefined) {
    dispatch(actions.setPanelWidths(panelWidths));
  }

  // What the tool panel shows, and the point its charts are for. Each is
  // left as it is by a link without it - an older one, or one made with
  // nothing to tell.
  const tool = parseTool(lowerCaseUrlParams.get('tool'));
  if (tool) {
    dispatch(actions.setToolTab(tool));
  }
  const pin = parsePin(lowerCaseUrlParams.get('pin'));
  const pinLocation = pin && toMapLocation(pin);
  if (pinLocation) {
    dispatch(actions.setMapPinLocation({ mapId, location: pinLocation }));
  }
  const riskProfileColors = findRiskProfileColorScheme(
    lowerCaseUrlParams.get('riskcolors'),
  );
  if (riskProfileColors) {
    dispatch(actions.setRiskProfileColors({ schemeId: riskProfileColors.id }));
  }

  const layerList = parsePermalinkLayers(lowerCaseUrlParams);

  if (layerList.length > 0) {
    if (replaceLayers) {
      dispatch(actions.removeAllLayers({ mapId }));
    }
    // Which `layer` entry each added layer came from, in map order - the
    // layerdims/animate parameters refer to layers by that entry's
    // position, which a skipped entry shifts.
    const urlIndexes = layerList.map((layer) => layer.urlIndex);
    const toLayerIndex = (urlIndex: number): number | undefined => {
      const layerIndex = urlIndexes.indexOf(urlIndex);
      return layerIndex === -1 ? undefined : layerIndex;
    };
    void addLayers([...layerList], mapId, dispatch).then(() => {
      const layerDimensions = parseLayerDimensions(
        lowerCaseUrlParams.get('layerdims'),
      );
      if (layerDimensions.length > 0) {
        // Everything unlinked first, so each value below only changes its
        // own layer - and with the permalink's choice set explicitly,
        // linking overlapping dimensions by default (see initializeLayer)
        // leaves these alone, whether it already happened or is still to.
        layerDimensions.forEach(({ layerIndex, name }) => {
          const mapLayerIndex = toLayerIndex(layerIndex);
          if (mapLayerIndex !== undefined) {
            dispatch(
              actions.setLayerDimensionLinked({
                mapId,
                layerIndex: mapLayerIndex,
                dimensionName: name,
                linked: false,
              }),
            );
          }
        });
        // Every layer's own values next...
        layerDimensions.forEach(({ layerIndex, name, value }) => {
          const mapLayerIndex = toLayerIndex(layerIndex);
          if (mapLayerIndex !== undefined) {
            dispatch(
              actions.changeLayerDimension({
                mapId,
                layerIndex: mapLayerIndex,
                dimensionName: name,
                dimensionValue: value,
              }),
            );
          }
        });
        // ...then linking those that were.
        layerDimensions
          .filter(({ linked }) => linked)
          .forEach(({ layerIndex, name }) => {
            const mapLayerIndex = toLayerIndex(layerIndex);
            if (mapLayerIndex !== undefined) {
              dispatch(
                actions.setLayerDimensionLinked({
                  mapId,
                  layerIndex: mapLayerIndex,
                  dimensionName: name,
                  linked: true,
                }),
              );
            }
          });
      } else {
        // An older permalink, without layerdims: its `dims` values, for the
        // first layer.
        const dims = lowerCaseUrlParams.get('dims')?.split(',');
        if (dims && dims.length > 0 && layerList.length > 0) {
          dims.forEach((dim) => {
            const time = dim.split('$');
            if (time && time.length === 2) {
              const dimensionName = time[0];
              const dimensionValue = time[1];
              dispatch(
                actions.changeLayerDimension({
                  mapId,
                  layerIndex: 0,
                  dimensionName,
                  dimensionValue,
                }),
              );
            }
          });
        }
      }

      const animation = parseAnimation(lowerCaseUrlParams.get('animate'));
      const animatedLayerIndex = animation
        ? toLayerIndex(animation.layerIndex)
        : undefined;
      if (animation && animatedLayerIndex !== undefined) {
        dispatch(
          actions.layerToggleAnimation({
            mapId,
            layerIndex: animatedLayerIndex,
            scope: animation.scope,
          }),
        );
      }

      parseRiskNested(lowerCaseUrlParams.get('risknested')).forEach(
        ({ layerIndex, nested }) => {
          const mapLayerIndex = toLayerIndex(layerIndex);
          if (mapLayerIndex !== undefined) {
            dispatch(
              actions.setLayerRiskProfilesNested({
                mapId,
                layerIndex: mapLayerIndex,
                nested,
              }),
            );
          }
        },
      );

      // Last: any time set above would otherwise switch it off again.
      parseAutoUpdate(lowerCaseUrlParams.get('autoupdate')).forEach(
        (urlIndex) => {
          const mapLayerIndex = toLayerIndex(urlIndex);
          if (mapLayerIndex !== undefined) {
            dispatch(
              actions.setLayerAutoUpdate({
                mapId,
                layerIndex: mapLayerIndex,
                autoUpdate: true,
              }),
            );
          }
        },
      );
    });
  }
};

export const handleWindowLocationQueryString = (
  mapId: string,
  dispatch: AppThunkDispatch,
) => {
  applyPermalink(mapId, dispatch, window.location.search);
};

export const makePermaLink = (
  map: AdagucMap,
  // The Baselayers tab's base maps/overlays - left out of the link when not
  // given.
  baseLayers?: AdagucBaseLayer[],
  // Which side panels are open - only collapsed ones go into the link.
  panels?: PanelsExpanded,
  // What the tool panel shows - left out of the link when not given.
  tools?: PermalinkTools,
): string => {
  if (!map) return '';
  // origin alone drops the path the app is actually served under - fine on
  // a site served from the domain root, but this app is also deployed as a
  // GitHub Pages *project* site (e.g. https://knmi.github.io/adaguc-data-
  // explorer/), where that path is the difference between a working
  // permalink and one that 404s at the bare domain root.
  const currentOrigin = window.location.origin + window.location.pathname;
  const { srs, bbox } = map.view;
  const projectionLink = `srs=${URLEncode(srs)}&bbox=${bbox.left},${bbox.bottom},${bbox.right},${bbox.top}`;
  const { layers } = map;
  const serviceMap = new Set<string>();
  layers.forEach((layer) => {
    serviceMap.add(layer.serviceUrl);
  });
  const serviceLink = `service=${URLEncode(Array.from(serviceMap).join(','))}`;
  const layersLink = layers
    .map((layer) => {
      const layerName = layer.name;
      const wmLayer = getWMLayer(layer.id);
      const layerFormat = wmLayer?.format || '';
      const layerEnabled = layer.enabled ? 'true' : 'false';
      const layerStyle = layer.style;
      const layerOpacity = layer.opacity;
      const layerServiceIndex = Array.from(serviceMap).findIndex(
        (item) => item === layer.serviceUrl,
      );
      return `${URLEncode(layerName)}$${URLEncode(layerFormat)}$${layerEnabled}$${URLEncode(layerStyle)}$${layerOpacity}$${layerServiceIndex}`;
    })
    .join(',');

  // Still written for older versions of the app, which apply `dims` to
  // the first layer only - so it holds the first layer's own values.
  const dimsLink = (layers[0]?.dimensions ?? [])
    .filter((dim) => dim.currentValue !== undefined)
    .map((dim) => `${dim.name}$${dim.currentValue}`)
    .join(',');
  // Every layer's own values and link checkboxes, and a running animation
  // (see permalinkLayerState.ts) - what this version restores instead.
  const layerDimensions = formatLayerDimensions(layers);
  const animation = formatAnimation(map);
  const autoUpdate = formatAutoUpdate(layers);
  const tool = tools && formatTool(tools.tab, tools.subTab);
  const pin = formatPin(map.mapPinLocation);
  const isShowingRiskProfiles =
    tools?.tab === 'Query' && tools.subTab === 'RiskProfiles';
  const riskNested = formatRiskNested(layers);
  const panelWidths = formatPanelWidths(panels?.widths);
  const layerStateLink =
    (layerDimensions ? `&layerdims=${URLEncode(layerDimensions)}` : '') +
    (animation ? `&animate=${URLEncode(animation)}` : '') +
    (autoUpdate ? `&autoupdate=${URLEncode(autoUpdate)}` : '') +
    (baseLayers
      ? `&baselayers=${URLEncode(formatBaseLayers(baseLayers))}`
      : '') +
    (panels && formatCollapsedPanels(panels)
      ? `&collapsed=${URLEncode(formatCollapsedPanels(panels))}`
      : '') +
    (panelWidths ? `&panelwidths=${URLEncode(panelWidths)}` : '') +
    (tool ? `&tool=${URLEncode(tool)}` : '') +
    (pin ? `&pin=${URLEncode(pin)}` : '') +
    (isShowingRiskProfiles && tools.riskProfileColors
      ? `&riskcolors=${URLEncode(tools.riskProfileColors)}`
      : '') +
    (riskNested ? `&risknested=${URLEncode(riskNested)}` : '');
  return `${currentOrigin}?${projectionLink}&${serviceLink}&layer=${layersLink}&selected=0&dims=${dimsLink}${layerStateLink}`;
};
