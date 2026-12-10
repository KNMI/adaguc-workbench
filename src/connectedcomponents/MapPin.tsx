import * as React from 'react';
import { OpenLayersGetFeatureInfo } from '@opengeoweb/webmap-react';
import { useMapProjectionCode } from './useMapProjectionCode';

type MapPinProps = React.ComponentProps<typeof OpenLayersGetFeatureInfo>;

// The pin on the map, and the clicks that place it: webmap-react's own,
// made anew whenever the map changes projection.
//
// It works out where the pin goes in the projection the map has at the
// moment the pin is set, and leaves it there when the map then changes to
// another one - as it does right after a permalink has brought both a pin
// and a projection, and whenever the projection is changed with a pin on
// the map. The pin then sat somewhere else entirely.
const MapPin = (props: MapPinProps): React.ReactElement => {
  const srs = useMapProjectionCode();
  return <OpenLayersGetFeatureInfo key={srs} {...props} />;
};

export default MapPin;
