import * as React from 'react';
import { act, fireEvent, screen } from '@testing-library/react';
import { actions } from '../store/store';
import { renderWithStore } from '../testUtils/renderWithStore';
import MapActions from './MapActions';

vi.mock('./AdagucAddDataDialog', () => ({
  default: ({ isDialogOpen }: { isDialogOpen: boolean }) =>
    isDialogOpen ? <div data-testid="add-data-dialog" /> : null,
}));
vi.mock('./AdagucCreatePermalinkDialog', () => ({
  default: ({ isDialogOpen }: { isDialogOpen: boolean }) =>
    isDialogOpen ? <div data-testid="permalink-dialog" /> : null,
}));
vi.mock('./AdagucAboutDialog', () => ({
  default: ({ isDialogOpen }: { isDialogOpen: boolean }) =>
    isDialogOpen ? <div data-testid="about-dialog" /> : null,
}));

const collapseBothPanels = (
  store: ReturnType<typeof renderWithStore>['store'],
): void => {
  act(() => {
    store.dispatch(
      actions.setPanelExpanded({ panel: 'layers', expanded: false }),
    );
    store.dispatch(
      actions.setPanelExpanded({ panel: 'tools', expanded: false }),
    );
  });
};

describe('MapActions', () => {
  it('only shows while the top bar is hidden: both side panels collapsed', () => {
    const { store } = renderWithStore(<MapActions />);
    const toolbar = () =>
      screen.queryByRole('toolbar', { name: 'Map actions' });
    expect(toolbar()).not.toBeInTheDocument();

    act(() => {
      store.dispatch(
        actions.setPanelExpanded({ panel: 'layers', expanded: false }),
      );
    });
    expect(toolbar()).not.toBeInTheDocument();

    act(() => {
      store.dispatch(
        actions.setPanelExpanded({ panel: 'tools', expanded: false }),
      );
    });
    expect(toolbar()).toBeInTheDocument();

    act(() => {
      store.dispatch(
        actions.setPanelExpanded({ panel: 'tools', expanded: true }),
      );
    });
    expect(toolbar()).not.toBeInTheDocument();
  });

  it.each([
    ['Add data', 'add-data-dialog'],
    ['Share permalink', 'permalink-dialog'],
    ['About Adaguc Workbench', 'about-dialog'],
  ])('opens %s from its button', (name, dialog) => {
    const { store } = renderWithStore(<MapActions />);
    collapseBothPanels(store);
    expect(screen.queryByTestId(dialog)).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name }));

    expect(screen.getByTestId(dialog)).toBeInTheDocument();
  });
});
