import * as React from 'react';
import { unByKey } from 'ol/Observable';
import { MapContext } from '@opengeoweb/webmap-react';

// The projection the map shows, e.g. 'EPSG:3857' - following the map into
// another one, for which it is given a new view. Undefined without a map.
export const useMapProjectionCode = (): string | undefined => {
  const { map } = React.useContext(MapContext);
  const subscribe = React.useCallback(
    (onChange: () => void) => {
      if (!map) {
        return (): void => {};
      }
      const listenerKey = map.on('change:view', onChange);
      return (): void => {
        unByKey(listenerKey);
      };
    },
    [map],
  );
  return React.useSyncExternalStore(subscribe, () =>
    map?.getView().getProjection().getCode(),
  );
};
