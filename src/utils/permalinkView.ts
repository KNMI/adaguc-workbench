import { Bbox } from '@opengeoweb/webmap';

// Reading the map a permalink (see makePermaLink) describes - shared by
// opening the app from one, opening one from the "Add data" dialog, and
// previewing one there.

// Parses the "left,bottom,right,top" string makePermaLink produces, into a
// plain Bbox object. Deliberately not a WMBBOX instance: its bound methods
// make it a class instance rather than a plain object, which Redux (and
// the Redux DevTools extension, which structured-clones every dispatched
// action) can't serialize - that clone failure stops the dispatch dead, so
// none of the code after it (adding the layers from the same URL) runs.
export const parseBbox = (value: string | null): Bbox | undefined => {
  const parts = (value ?? '').split(',').map(Number);
  if (parts.length !== 4 || parts.some((part) => Number.isNaN(part))) {
    return undefined;
  }
  const [left, bottom, right, top] = parts;
  return { left, bottom, right, top };
};

export interface PermalinkLayer {
  name: string;
  service: string;
  enabled: boolean;
  style: string;
  opacity: number;
  format: string;
  // Its position in the `layer` parameter, which the layerdims, animate
  // and autoupdate parameters refer to it by.
  urlIndex: number;
}

// The `layer` parameter's entries, topmost first:
// <name>$<format>$<enabled>$<style>$<opacity>$<index into `service`>.
// A malformed entry is skipped rather than passed on as null, which used
// to stop any of the others from being added.
export const parsePermalinkLayers = (
  params: URLSearchParams,
): PermalinkLayer[] => {
  const services = params.get('service')?.split(',');
  const layers = params.get('layer')?.split(',');
  if (!services || !layers) {
    return [];
  }
  return layers.flatMap((layer, urlIndex) => {
    const layerProps = layer.split('$');
    if (layerProps.length !== 6) {
      return [];
    }
    const serviceIndex = parseInt(layerProps[5], 10);
    if (!(serviceIndex >= 0 && serviceIndex < services.length)) {
      return [];
    }
    const parsedOpacity = parseFloat(layerProps[4]);
    return [
      {
        name: layerProps[0],
        format: layerProps[1],
        enabled: layerProps[2] !== 'false',
        style: layerProps[3],
        // A missing/garbled value falls back to fully opaque, but a real
        // 0 stays 0.
        opacity: Number.isFinite(parsedOpacity) ? parsedOpacity : 1,
        service: services[serviceIndex],
        urlIndex,
      },
    ];
  });
};

// Whether a url is a permalink to this app (whichever deployment), rather
// than a WMS or AutoWMS service: its layers are `$`-separated entries no
// service url has.
export const isPermalink = (url: string): boolean => {
  try {
    const params = new URL(url).searchParams;
    return params.has('service') && parsePermalinkLayers(params).length > 0;
  } catch {
    return false;
  }
};
