import React from 'react';
import { Button, TextField } from '@mui/material';
import { awbColors } from '../../application/appTheme';
import { actions, useAppDispatch, useAppSelector } from '../../store/store';
import { selectors } from '../../store/selectors';
import { ViewerState } from '../../store/types';
import {
  ColorScaleRange,
  parseColorScaleRange,
} from '../../utils/colorScaleRange';

interface WMSColorRangeSelectorProps {
  mapId: string;
  layerId: string;
}

// What the fields show for a layer without a range of its own.
const DEFAULT_RANGE: ColorScaleRange = { min: 0, max: 1 };

// A layer's "Color range" tab: the values its colours run between. Applied,
// the range is the layer's own (see AdagucLayer.colorScaleRange) and goes
// along with its map and legend requests; reset, the layer is back to the
// range of its style.
const WMSColorRangeSelector = ({
  mapId,
  layerId,
}: WMSColorRangeSelectorProps): React.ReactElement => {
  const dispatch = useAppDispatch();
  const layerIndex = useAppSelector((state: ViewerState): number =>
    selectors.getMapLayers(state, mapId).findIndex(({ id }) => id === layerId),
  );
  const range = useAppSelector(
    (state: ViewerState): ColorScaleRange | undefined =>
      selectors.getMapLayers(state, mapId).find(({ id }) => id === layerId)
        ?.colorScaleRange,
  );
  const [minValue, setMinValue] = React.useState(
    String((range ?? DEFAULT_RANGE).min),
  );
  const [maxValue, setMaxValue] = React.useState(
    String((range ?? DEFAULT_RANGE).max),
  );
  // Whether the fields held something else than two numbers when last
  // applied - until they're edited again.
  const [isInvalid, setIsInvalid] = React.useState(false);

  const updateColorRange = (): void => {
    const typedRange = parseColorScaleRange(minValue, maxValue);
    setIsInvalid(!typedRange);
    if (!typedRange || layerIndex === -1) {
      return;
    }
    // As the numbers they were read as.
    setMinValue(String(typedRange.min));
    setMaxValue(String(typedRange.max));
    dispatch(
      actions.setLayerColorScaleRange({ mapId, layerIndex, range: typedRange }),
    );
  };

  const resetColorRange = (): void => {
    setIsInvalid(false);
    // Show what the layer now requests again, instead of the range that
    // was just removed.
    setMinValue(String(DEFAULT_RANGE.min));
    setMaxValue(String(DEFAULT_RANGE.max));
    if (layerIndex !== -1) {
      dispatch(actions.setLayerColorScaleRange({ mapId, layerIndex }));
    }
  };

  const applyOnEnter = (event: React.KeyboardEvent): void => {
    if (event.code === 'Enter') {
      updateColorRange();
    }
  };

  return (
    <div style={{ padding: '10px', background: awbColors.surface }}>
      <TextField
        label="Min value"
        value={minValue}
        variant="outlined"
        error={isInvalid}
        onChange={(e) => {
          setMinValue(e.target.value);
          setIsInvalid(false);
        }}
        onKeyUp={applyOnEnter}
      />
      <br />
      <br />
      <TextField
        label="Max value"
        value={maxValue}
        variant="outlined"
        error={isInvalid}
        helperText={isInvalid ? 'Give two numbers' : undefined}
        onChange={(e) => {
          setMaxValue(e.target.value);
          setIsInvalid(false);
        }}
        onKeyUp={applyOnEnter}
      />
      <br />
      <br />
      <Button variant="outlined" onClick={resetColorRange}>
        Reset
      </Button>
      <Button variant="outlined" onClick={updateColorRange}>
        Apply
      </Button>
    </div>
  );
};

export default WMSColorRangeSelector;
