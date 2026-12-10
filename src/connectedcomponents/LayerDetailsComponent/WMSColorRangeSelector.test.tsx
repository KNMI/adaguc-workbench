import * as React from 'react';
import { fireEvent, screen } from '@testing-library/react';
import { AdagucLayer } from '../../store/types';
import { emptyMap, renderWithStore } from '../../testUtils/renderWithStore';
import { ColorScaleRange } from '../../utils/colorScaleRange';
import WMSColorRangeSelector from './WMSColorRangeSelector';

const mapId = 'map1';
const layer = (colorScaleRange?: ColorScaleRange): AdagucLayer => ({
  id: 'layer-1',
  name: 'air_temperature',
  serviceUrl: 'https://example.com/wms?',
  style: 'default',
  dimensions: [],
  enabled: true,
  opacity: 1,
  colorScaleRange,
});

const renderSelector = (colorScaleRange?: ColorScaleRange) => {
  const { store } = renderWithStore(
    <WMSColorRangeSelector mapId={mapId} layerId="layer-1" />,
    { [mapId]: emptyMap({ layers: [layer(colorScaleRange)] }) },
  );
  return {
    rangeInStore: (): ColorScaleRange | undefined =>
      store.getState().viewer.maps[mapId].layers[0].colorScaleRange,
  };
};

describe('WMSColorRangeSelector', () => {
  it('starts from the color scale range the layer already has', () => {
    renderSelector({ min: -5, max: 40 });

    expect(screen.getByLabelText('Min value')).toHaveValue('-5');
    expect(screen.getByLabelText('Max value')).toHaveValue('40');
  });

  it('starts from 0 to 1 when the layer has no color scale range of its own', () => {
    renderSelector();

    expect(screen.getByLabelText('Min value')).toHaveValue('0');
    expect(screen.getByLabelText('Max value')).toHaveValue('1');
  });

  it('gives the layer an edited range when Enter is pressed', () => {
    const { rangeInStore } = renderSelector();

    const min = screen.getByLabelText('Min value');
    fireEvent.change(min, { target: { value: '0.2500' } });
    fireEvent.keyUp(min, { code: 'Enter' });

    expect(rangeInStore()).toEqual({ min: 0.25, max: 1 });
    // As the number it was read as.
    expect(min).toHaveValue('0.25');
  });

  it('gives the layer the range when Apply is clicked, however small its numbers', () => {
    const { rangeInStore } = renderSelector();

    fireEvent.change(screen.getByLabelText('Min value'), {
      target: { value: '0.0001' },
    });
    fireEvent.change(screen.getByLabelText('Max value'), {
      target: { value: '0.0005' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Apply' }));

    expect(rangeInStore()).toEqual({ min: 0.0001, max: 0.0005 });
  });

  it('leaves the layer as it is, and says so, when a field holds no number', () => {
    const { rangeInStore } = renderSelector({ min: -5, max: 40 });

    const max = screen.getByLabelText('Max value');
    fireEvent.change(max, { target: { value: 'warm' } });
    fireEvent.click(screen.getByRole('button', { name: 'Apply' }));

    expect(rangeInStore()).toEqual({ min: -5, max: 40 });
    expect(screen.getByText('Give two numbers')).toBeInTheDocument();

    // Until the field is edited again.
    fireEvent.change(max, { target: { value: '30' } });
    expect(screen.queryByText('Give two numbers')).not.toBeInTheDocument();
  });

  it("takes the layer back to its style's own range, and the fields with it, when Reset is clicked", () => {
    // Regression guard: Reset used to clear the layer's range but leave the
    // old numbers in both fields.
    const { rangeInStore } = renderSelector({ min: -5, max: 40 });

    fireEvent.click(screen.getByRole('button', { name: 'Reset' }));

    expect(rangeInStore()).toBeUndefined();
    expect(screen.getByLabelText('Min value')).toHaveValue('0');
    expect(screen.getByLabelText('Max value')).toHaveValue('1');
  });
});
