import { getWMLayer } from './getWMLayer';

// What opengeoweb's TimeawareImageSource keeps of the GetMap request it
// last made (webmap-react 21.3.0) - not public API, so every part may be
// missing; it only remembers the parameters, and rebuilds the URL from them
// the same way it did for the request.
interface ImageWrapper {
  _extentToLoad?: number[];
  _resolutionToLoad?: number;
  _pixelRatioToLoad?: number;
  projection?: unknown;
  _getMapUrl?: string;
  _paramsToLoad?: unknown;
  _layerName?: string;
  _styleName?: string;
  _dimPropsToLoad?: unknown;
  getWMSGetMapRequestURLs?: (
    extent: number[],
    resolution: number | undefined,
    pixelRatio: number | undefined,
    projection: unknown,
    getMapUrl: string,
    params: unknown,
    layerName: string | undefined,
    styleName: string | undefined,
    dimProps: unknown,
  ) => { src?: string }[];
}

// The URL of the layer's last GetMap request - undefined when it made none
// yet, or opengeoweb no longer keeps it this way. A map wrapping around the
// date line asks for more than one image; this is the first.
export const getLastGetMapUrl = (layerId: string): string | undefined => {
  const source = getWMLayer(layerId)?.olSource as {
    _imWrapperForOlSource?: ImageWrapper;
  } | null;
  const wrapper = source?._imWrapperForOlSource;
  if (
    !wrapper?.getWMSGetMapRequestURLs ||
    !wrapper._getMapUrl ||
    !wrapper._extentToLoad?.length
  ) {
    return undefined;
  }
  try {
    return wrapper.getWMSGetMapRequestURLs(
      wrapper._extentToLoad,
      wrapper._resolutionToLoad,
      wrapper._pixelRatioToLoad,
      wrapper.projection,
      wrapper._getMapUrl,
      wrapper._paramsToLoad,
      wrapper._layerName,
      wrapper._styleName,
      wrapper._dimPropsToLoad,
    )[0]?.src;
  } catch {
    return undefined;
  }
};
