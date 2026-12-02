import * as React from 'react';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import LayerPanel, { LayerPanelProps } from './LayerPanel';
import { emptyMap, renderWithStore } from '../testUtils/renderWithStore';
import { AdagucLayer } from '../store/types';

// The list and the dialog have their own tests.
vi.mock('./SortableLayerList', () => ({
  SortableLayerList: () => <div data-testid="layer-list" />,
}));
vi.mock('./AdagucAddDataDialog', () => ({
  default: ({ isDialogOpen }: { isDialogOpen: boolean }) =>
    isDialogOpen ? <div data-testid="add-data-dialog" /> : null,
}));

const layer = (id: string): AdagucLayer =>
  ({ id, name: id, serviceUrl: 'https://a.nl/wms?' }) as AdagucLayer;

const render = (
  props: Partial<LayerPanelProps> = {},
  layers: AdagucLayer[] = [],
): ReturnType<typeof renderWithStore> =>
  renderWithStore(
    <LayerPanel
      mapId="map1"
      isExpanded
      onToggleExpanded={vi.fn()}
      {...props}
    />,
    { map1: emptyMap({ layers }) },
  );

describe('LayerPanel', () => {
  it('shows the layer list, with a button to collapse the panel', () => {
    const onToggleExpanded = vi.fn();
    render({ onToggleExpanded });

    expect(screen.getByTestId('layer-list')).toBeVisible();
    expect(screen.getByText('Layers')).toBeInTheDocument();

    fireEvent.click(
      screen.getByRole('button', { name: 'Collapse layer panel' }),
    );

    expect(onToggleExpanded).toHaveBeenCalledWith(false);
  });

  it('hides the layer list (keeping it mounted) when collapsed, with a button to expand it again', () => {
    const onToggleExpanded = vi.fn();
    render({ isExpanded: false, onToggleExpanded });

    expect(screen.getByTestId('layer-list')).not.toBeVisible();
    expect(screen.queryByText('Layers')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Expand layer panel' }));

    expect(onToggleExpanded).toHaveBeenCalledWith(true);
  });

  it('opens the add data dialog from its header', () => {
    render();

    expect(screen.queryByTestId('add-data-dialog')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Add data' }));

    expect(screen.getByTestId('add-data-dialog')).toBeInTheDocument();
  });

  it('removes every layer from its header, once that is confirmed', async () => {
    const { store } = render({}, [layer('a'), layer('b')]);

    fireEvent.click(screen.getByRole('button', { name: 'Remove all layers' }));
    expect(
      screen.getByText('All 2 layers on the map will be removed.'),
    ).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    await waitFor(() => {
      expect(
        screen.queryByRole('dialog', { name: 'Remove all layers?' }),
      ).not.toBeInTheDocument();
    });
    expect(store.getState().viewer.maps.map1.layers).toHaveLength(2);

    fireEvent.click(screen.getByRole('button', { name: 'Remove all layers' }));
    fireEvent.click(screen.getByRole('button', { name: 'Remove all' }));

    expect(store.getState().viewer.maps.map1.layers).toHaveLength(0);
  });

  it('has nothing to remove on an empty map', () => {
    render();

    expect(
      screen.getByRole('button', { name: 'Remove all layers' }),
    ).toBeDisabled();
  });

  it('shows neither while collapsed', () => {
    render({ isExpanded: false }, [layer('a')]);

    expect(
      screen.queryByRole('button', { name: 'Add data' }),
    ).not.toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: 'Remove all layers' }),
    ).not.toBeInTheDocument();
  });

  it("has its collapse button at the header's right-hand end, after the others", () => {
    render();

    const labels = screen
      .getAllByRole('button')
      .map((button) => button.getAttribute('aria-label'));
    expect(labels.slice(0, 3)).toEqual([
      'Add data',
      'Remove all layers',
      'Collapse layer panel',
    ]);
  });
});
