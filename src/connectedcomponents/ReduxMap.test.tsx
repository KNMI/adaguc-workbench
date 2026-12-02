import * as React from 'react';
import { act, screen } from '@testing-library/react';
import { actions } from '../store/store';
import { renderWithStore } from '../testUtils/renderWithStore';
import ReduxMap from './ReduxMap';

// Only the top bar's visibility is under test: everything else in the
// screen is stubbed.
vi.mock('./AdagucAppBar', () => ({
  default: () => <div data-testid="app-bar" />,
}));
vi.mock('./AdagucMosaic', () => ({ AdagucMosaic: () => null }));
vi.mock('./ReduxMapViewComponent', () => ({
  ReduxMapViewComponent: () => null,
}));
vi.mock('./LayerPanel', () => ({ default: () => null }));
vi.mock('./SideTools/SideToolPanel', () => ({ default: () => null }));
vi.mock('./LayerAddedSnackbar', () => ({ default: () => null }));
vi.mock('./handleWindowLocationQueryString', () => ({
  handleWindowLocationQueryString: vi.fn(),
}));
vi.mock('./handleAddLayerHashTag', () => ({ handleAddLayerHash: vi.fn() }));

describe('ReduxMap', () => {
  it('hides the top bar while both side panels are collapsed, and shows it again once either expands', () => {
    const { store } = renderWithStore(<ReduxMap />);
    const bar = () => screen.getByTestId('app-bar');
    expect(bar()).toBeVisible();

    act(() => {
      store.dispatch(
        actions.setPanelExpanded({ panel: 'layers', expanded: false }),
      );
    });
    expect(bar()).toBeVisible();

    act(() => {
      store.dispatch(
        actions.setPanelExpanded({ panel: 'tools', expanded: false }),
      );
    });
    expect(bar()).not.toBeVisible();

    act(() => {
      store.dispatch(
        actions.setPanelExpanded({ panel: 'layers', expanded: true }),
      );
    });
    expect(bar()).toBeVisible();
  });
});
