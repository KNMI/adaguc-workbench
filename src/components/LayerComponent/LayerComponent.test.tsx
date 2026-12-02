import type { MockedFunction } from 'vitest';
import * as React from 'react';
import {
  act,
  fireEvent,
  render,
  screen,
  waitFor,
} from '@testing-library/react';
import { getWMLayerById } from '@opengeoweb/webmap';
import type { WMLayer } from '@opengeoweb/webmap';
import { openLayersGetMapImageStore } from '@opengeoweb/webmap-react';
import { LayerComponent } from './LayerComponent';
import { AdagucLayer } from '../../store/types';

vi.mock('@opengeoweb/webmap', () => ({
  getWMLayerById: vi.fn(),
}));

const mockGetLastGetMapUrl = vi.fn<() => string | undefined>();
vi.mock('../../utils/getLastGetMapUrl', () => ({
  getLastGetMapUrl: () => mockGetLastGetMapUrl(),
}));

// A minimal working stand-in for WMImageStore's own event registry (see
// addImageEventCallback/removeEventCallback), so tests can fire a load
// event the same way a real completed GetMap request would, rather than
// just asserting against a vi.fn() mock.
vi.mock('@opengeoweb/webmap-react', () => {
  const callbacks: { id: string; callback: (...args: unknown[]) => void }[] =
    [];
  return {
    openLayersGetMapImageStore: {
      loadDuration: { getLoadDurationForId: vi.fn(() => undefined) },
      imagesbysrc: new Map(),
      addImageEventCallback: vi.fn((callback, id) => {
        callbacks.push({ id, callback });
      }),
      removeEventCallback: vi.fn((id) => {
        const index = callbacks.findIndex((entry) => entry.id === id);
        if (index !== -1) {
          callbacks.splice(index, 1);
        }
      }),
      testOnlyFireImageEvent: (image: unknown) => {
        callbacks.forEach((entry) => entry.callback(image));
      },
    },
  };
});

// Simulates a GetMap image request completing (successfully or not) for
// whichever layer(s) have an image-store listener registered - see
// addImageEventCallback above. The real store's own callback type can't
// be named here (WMImage/WMImageEventType aren't exported from
// @opengeoweb/webmap), so this is the one place that works around that,
// rather than scattering `any` through every test that needs it.
const fireImageEvent = (image: {
  getSrc: () => string;
  hasError: () => boolean;
}): void => {
  (
    openLayersGetMapImageStore as unknown as {
      testOnlyFireImageEvent: (image: unknown) => void;
    }
  ).testOnlyFireImageEvent(image);
};

vi.mock('./WMSLayerSelector', () => ({
  default: () => null,
}));
vi.mock('../WMSComponents/WMSStyleSelector', () => ({
  default: () => null,
}));

// opengeoweb types this as always returning a WMLayer, but it returns
// undefined for an unknown id - which these tests stub too.
const mockGetWMLayerById = vi.mocked(getWMLayerById) as MockedFunction<
  (layerId: string) => WMLayer | undefined
>;
const mockGetLoadDurationForId = vi.mocked(
  // eslint-disable-next-line @typescript-eslint/unbound-method
  openLayersGetMapImageStore.loadDuration.getLoadDurationForId,
);

const baseLayer: AdagucLayer = {
  id: 'layer-1',
  name: 'air_pressure_msl',
  serviceUrl: 'http://localhost:8080/adagucserver',
  style: 'default',
  dimensions: [],
  enabled: true,
  opacity: 1,
};

const requiredProps = {
  serviceUrl: baseLayer.serviceUrl,
  layerIndex: 0,
  selectedStyleName: 'default',
  styles: [],
  isAnimating: false,
  onSelectLayer: vi.fn(),
  openLayerDetails: vi.fn(),
  onSelectStyle: vi.fn(),
  onChangeLayerEnabled: vi.fn(),
  onChangeOpacity: vi.fn(),
  onDuplicate: vi.fn(),
  getDimensionValue: vi.fn(),
  setDimensionValue: vi.fn(),
  getDimensionLinked: vi.fn(),
  setDimensionLinked: vi.fn(),
  removeLayer: vi.fn(),
  layerToggleAnimation: vi.fn(),
  zoomToLayer: vi.fn(),
  onMoveUp: vi.fn(),
  onMoveDown: vi.fn(),
  canMoveUp: true,
  canMoveDown: true,
  onRefreshLayer: vi.fn().mockResolvedValue(undefined),
  autoUpdate: false,
  onToggleAutoUpdate: vi.fn(),
};

describe('LayerComponent', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockGetWMLayerById.mockReturnValue(undefined);
    mockGetLoadDurationForId.mockReturnValue(undefined);
    openLayersGetMapImageStore.imagesbysrc.clear();
  });

  it('offers auto-update only for a layer with a time dimension, and shows when it is on', () => {
    const autoUpdateButton = () =>
      screen.getByRole('button', { name: 'Auto-update to the default time' });

    const { rerender } = render(
      <LayerComponent layer={baseLayer} {...requiredProps} />,
    );
    expect(autoUpdateButton()).toBeDisabled();

    mockGetWMLayerById.mockReturnValue({
      dimensions: [],
      getDimension: (name: string) => (name === 'time' ? {} : undefined),
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } as any);
    const onToggleAutoUpdate = vi.fn();
    rerender(
      <LayerComponent
        layer={{ ...baseLayer }}
        {...requiredProps}
        onToggleAutoUpdate={onToggleAutoUpdate}
      />,
    );
    expect(autoUpdateButton()).toBeEnabled();
    expect(autoUpdateButton()).toHaveAttribute('aria-pressed', 'false');
    fireEvent.click(autoUpdateButton());
    expect(onToggleAutoUpdate).toHaveBeenCalledTimes(1);

    rerender(
      <LayerComponent
        layer={{ ...baseLayer }}
        {...requiredProps}
        autoUpdate
        onToggleAutoUpdate={onToggleAutoUpdate}
      />,
    );
    expect(autoUpdateButton()).toHaveAttribute('aria-pressed', 'true');
    // No countdown known yet - no ring.
    expect(screen.queryByTestId('countdown-ring')).not.toBeInTheDocument();

    rerender(
      <LayerComponent
        layer={{ ...baseLayer }}
        {...requiredProps}
        autoUpdate
        autoUpdateCountdown={{ startedAt: Date.now(), durationMs: 60_000 }}
      />,
    );
    expect(screen.getByTestId('countdown-ring')).toBeInTheDocument();

    rerender(
      <LayerComponent
        layer={{ ...baseLayer }}
        {...requiredProps}
        autoUpdateCountdown={{ startedAt: Date.now(), durationMs: 60_000 }}
      />,
    );
    expect(screen.queryByTestId('countdown-ring')).not.toBeInTheDocument();
  });

  it('collapses to just its title, and expands again, keeping what it hid', async () => {
    mockGetWMLayerById.mockReturnValue({
      title: 'Air pressure',
      dimensions: [],
      getDimension: () => undefined,
    } as unknown as WMLayer);
    render(
      <LayerComponent
        {...requiredProps}
        serviceUrl="https://geoservices.knmi.nl/adagucserver?dataset=RADAR&"
        layer={baseLayer}
      />,
    );
    const hidden = () => [
      screen.getByText('RADAR'),
      // By label: a hidden element has no accessible name to find by role.
      screen.getByLabelText('Layer settings'),
    ];
    hidden().forEach((element) => {
      expect(element).toBeVisible();
    });

    fireEvent.click(screen.getByRole('button', { name: 'Collapse layer' }));

    await waitFor(() => {
      hidden().forEach((element) => {
        expect(element).not.toBeVisible();
      });
    });
    expect(screen.getByText('Layer Air pressure')).toBeVisible();
    expect(
      screen.getByRole('button', { name: 'Expand layer' }),
    ).toHaveAttribute('aria-expanded', 'false');

    fireEvent.click(screen.getByRole('button', { name: 'Expand layer' }));

    await waitFor(() => {
      hidden().forEach((element) => {
        expect(element).toBeVisible();
      });
    });
  });

  it('shows the error icon with a tooltip when the layer has an error', () => {
    render(
      <LayerComponent
        {...requiredProps}
        layer={{ ...baseLayer, hasError: true }}
      />,
    );

    const icon = screen.getByTestId('WarningAmberIcon');
    expect(icon).toBeInTheDocument();
    // MUI's Tooltip sets the title as an aria-label on its child rather
    // than rendering visible text until hovered/focused.
    expect(icon).toHaveAttribute('aria-label', 'Layer has an error');
  });

  it('does not show the error icon when the layer has no error', () => {
    render(
      <LayerComponent
        {...requiredProps}
        layer={{ ...baseLayer, hasError: false }}
      />,
    );

    expect(screen.queryByTestId('WarningAmberIcon')).not.toBeInTheDocument();
  });

  it('does not show the error icon when hasError is undefined', () => {
    render(<LayerComponent {...requiredProps} layer={baseLayer} />);

    expect(screen.queryByTestId('WarningAmberIcon')).not.toBeInTheDocument();
  });

  it("shows a server-unreachable warning once this layer's GetMap image fails to load, and clears it once a later one succeeds", () => {
    // Regression guard: layer.hasError only reflects a failure at
    // add-layer time - this is the separate, later case where the server
    // goes down mid-session, after the layer was already working. There's
    // no prop for that, so it's driven by the image store's own
    // load-completion events - see imageSrcBelongsToLayer.
    mockGetWMLayerById.mockReturnValue({
      getmapURL: 'http://localhost:8080/adagucserver?',
      name: 'air_pressure_msl',
      dimensions: [],
      getDimension: () => undefined,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } as any);
    render(<LayerComponent {...requiredProps} layer={baseLayer} />);

    expect(screen.queryByTestId('WarningAmberIcon')).not.toBeInTheDocument();

    act(() => {
      fireImageEvent({
        getSrc: () =>
          'http://localhost:8080/adagucserver?SERVICE=WMS&LAYERS=air_pressure_msl',
        hasError: () => true,
      });
    });

    const icon = screen.getByTestId('WarningAmberIcon');
    expect(icon).toHaveAttribute(
      'aria-label',
      "Could not load this layer's image: the server can't be reached, or answered with an error (such as no data for the chosen time)",
    );

    act(() => {
      fireImageEvent({
        getSrc: () =>
          'http://localhost:8080/adagucserver?SERVICE=WMS&LAYERS=air_pressure_msl',
        hasError: () => false,
      });
    });

    expect(screen.queryByTestId('WarningAmberIcon')).not.toBeInTheDocument();
  });

  it('clears the warning once a later request for a different view (bbox/time) of this layer succeeds, even though an older failed one is still cached', () => {
    // Regression guard: this used to poll a snapshot of the image store,
    // picking "the most recently touched" cached entry as the source of
    // truth - but the store also touches old, no-longer-relevant entries
    // while looking for an alternative image to show during loading, so
    // that touch could outrank a genuinely newer successful request and
    // the warning would never clear. Driving this off the store's own
    // load-completion events instead means whichever request actually
    // finished most recently is always what decides the result.
    mockGetWMLayerById.mockReturnValue({
      getmapURL: 'http://localhost:8080/adagucserver?',
      name: 'air_pressure_msl',
      dimensions: [],
      getDimension: () => undefined,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } as any);
    // An older bbox's request is still sitting in the cache, errored, from
    // when the server was down.
    openLayersGetMapImageStore.imagesbysrc.set(
      'http://localhost:8080/adagucserver?SERVICE=WMS&LAYERS=air_pressure_msl&BBOX=old',
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      { hasError: () => true } as any,
    );
    render(<LayerComponent {...requiredProps} layer={baseLayer} />);

    expect(screen.getByTestId('WarningAmberIcon')).toBeInTheDocument();

    // The server is back up: a request for a new bbox succeeds.
    act(() => {
      fireImageEvent({
        getSrc: () =>
          'http://localhost:8080/adagucserver?SERVICE=WMS&LAYERS=air_pressure_msl&BBOX=new',
        hasError: () => false,
      });
    });

    expect(screen.queryByTestId('WarningAmberIcon')).not.toBeInTheDocument();
  });

  it("ignores a failed image that belongs to a different layer's service", () => {
    mockGetWMLayerById.mockReturnValue({
      getmapURL: 'http://localhost:8080/adagucserver?',
      name: 'air_pressure_msl',
      dimensions: [],
      getDimension: () => undefined,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } as any);
    render(<LayerComponent {...requiredProps} layer={baseLayer} />);

    act(() => {
      fireImageEvent({
        getSrc: () =>
          'http://localhost:8080/adagucserver?SERVICE=WMS&LAYERS=some_other_layer',
        hasError: () => true,
      });
    });

    expect(screen.queryByTestId('WarningAmberIcon')).not.toBeInTheDocument();
  });

  it('shows and toggles the enabled state redux has, even when the registry WMLayer says otherwise', () => {
    // Regression guard: the icon used to read the registry WMLayer, which
    // webmap-react can replace with a fresh, always-enabled one - so a
    // layer restored as disabled from a permalink (and so not drawn on the
    // map) still showed as visible, and the first click did nothing.
    mockGetWMLayerById.mockReturnValue({
      enabled: true,
      dimensions: [],
      getDimension: () => undefined,
    } as unknown as WMLayer);
    const onChangeLayerEnabled = vi.fn();

    render(
      <LayerComponent
        {...requiredProps}
        layer={{ ...baseLayer, enabled: false }}
        onChangeLayerEnabled={onChangeLayerEnabled}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Enable layer' }));

    expect(onChangeLayerEnabled).toHaveBeenCalledWith(true);
  });

  it('calls onMoveUp/onMoveDown when their buttons are clicked', () => {
    const onMoveUp = vi.fn();
    const onMoveDown = vi.fn();
    render(
      <LayerComponent
        {...requiredProps}
        layer={baseLayer}
        onMoveUp={onMoveUp}
        onMoveDown={onMoveDown}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Move layer up' }));
    fireEvent.click(screen.getByRole('button', { name: 'Move layer down' }));

    expect(onMoveUp).toHaveBeenCalledTimes(1);
    expect(onMoveDown).toHaveBeenCalledTimes(1);
  });

  it('disables the move buttons at the top/bottom of the list', () => {
    render(
      <LayerComponent
        {...requiredProps}
        layer={baseLayer}
        canMoveUp={false}
        canMoveDown={false}
      />,
    );

    expect(
      screen.getByRole('button', { name: 'Move layer up' }),
    ).toBeDisabled();
    expect(
      screen.getByRole('button', { name: 'Move layer down' }),
    ).toBeDisabled();
  });

  it('reloads capabilities and shows the refreshed ones once done', async () => {
    const wmLayer = {
      title: 'Old title',
      dimensions: [],
      getDimension: () => undefined,
    } as unknown as WMLayer;
    mockGetWMLayerById.mockReturnValue(wmLayer);
    const onRefreshLayer = vi.fn(() => {
      // What a re-parse does: updates the registry WMLayer in place.
      wmLayer.title = 'New title';
      return Promise.resolve();
    });
    render(
      <LayerComponent
        {...requiredProps}
        layer={baseLayer}
        onRefreshLayer={onRefreshLayer}
      />,
    );
    expect(screen.getAllByText(/Old title/).length).toBeGreaterThan(0);

    fireEvent.click(
      screen.getByRole('button', { name: 'Reload layer capabilities' }),
    );

    expect(onRefreshLayer).toHaveBeenCalledTimes(1);
    await waitFor(() =>
      expect(screen.getAllByText(/New title/).length).toBeGreaterThan(0),
    );
  });

  it('shows and reports an opacity of 0 as 0, not as fully opaque', () => {
    // Regression guard: this used to read `opacity || 1`, so a layer at 0%
    // showed (and was drawn) as 100%.
    const onChangeOpacity = vi.fn();
    render(
      <LayerComponent
        {...requiredProps}
        layer={{ ...baseLayer, opacity: 0 }}
        onChangeOpacity={onChangeOpacity}
      />,
    );
    const slider = screen.getByRole('slider', { name: 'Layer opacity' });

    expect(slider).toHaveAttribute('aria-valuenow', '0');

    fireEvent.change(slider, { target: { value: '40' } });

    expect(onChangeOpacity).toHaveBeenCalledWith(0.4);
  });

  it('disables the refresh button while a refresh is in flight', async () => {
    let resolveRefresh: () => void = () => {};
    const onRefreshLayer = vi.fn(
      () =>
        new Promise<void>((resolve) => {
          resolveRefresh = resolve;
        }),
    );
    render(
      <LayerComponent
        {...requiredProps}
        layer={baseLayer}
        onRefreshLayer={onRefreshLayer}
      />,
    );

    const refreshButton = screen.getByRole('button', {
      name: 'Reload layer capabilities',
    });
    fireEvent.click(refreshButton);

    expect(refreshButton).toBeDisabled();

    resolveRefresh();
    await waitFor(() => expect(refreshButton).not.toBeDisabled());
  });

  it('shows the dataset name when the service url has a DATASET param', () => {
    render(
      <LayerComponent
        {...requiredProps}
        serviceUrl="https://geoservices.knmi.nl/adagucserver?dataset=adaguc.tests.ahn_utrechtse_heuvelrug_500m&"
        layer={baseLayer}
      />,
    );

    expect(
      screen.getByText('adaguc.tests.ahn_utrechtse_heuvelrug_500m'),
    ).toBeInTheDocument();
  });

  it('does not show a dataset line when the service url has no DATASET param', () => {
    render(
      <LayerComponent
        {...requiredProps}
        serviceUrl="https://example.com/wms?SERVICE=WMS"
        layer={baseLayer}
      />,
    );

    expect(screen.queryByText(/^Dataset:/)).not.toBeInTheDocument();
  });

  it('shows a copy-pastable GetCapabilities url built from the service url', () => {
    render(
      <LayerComponent
        {...requiredProps}
        serviceUrl="https://geoservices.knmi.nl/adagucserver?dataset=adaguc.tests.ahn_utrechtse_heuvelrug_500m&"
        layer={baseLayer}
      />,
    );

    expect(
      screen.getByText(
        'https://geoservices.knmi.nl/adagucserver?dataset=adaguc.tests.ahn_utrechtse_heuvelrug_500m&SERVICE=WMS&REQUEST=GetCapabilities',
      ),
    ).toBeInTheDocument();
  });

  it('falls back to a sane separator when the service url has no trailing ? or &', () => {
    render(
      <LayerComponent
        {...requiredProps}
        serviceUrl="https://example.com/wms"
        layer={baseLayer}
      />,
    );

    expect(
      screen.getByText(
        'https://example.com/wms?SERVICE=WMS&REQUEST=GetCapabilities',
      ),
    ).toBeInTheDocument();
  });

  it('shows a copy button for the layer title right before it, in the card header', async () => {
    mockGetWMLayerById.mockReturnValue({
      title: 'Air pressure at mean sea level',
      dimensions: [],
      getDimension: () => undefined,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } as any);

    render(<LayerComponent {...requiredProps} layer={baseLayer} />);

    expect(
      screen.getByText('Layer Air pressure at mean sea level'),
    ).toBeInTheDocument();

    const copyButtons = screen.getAllByRole('button', { name: 'copy' });
    fireEvent.mouseOver(copyButtons[0]);

    expect(await screen.findByRole('tooltip')).toHaveTextContent(
      'Copy layer title (Air pressure at mean sea level)',
    );
  });

  it('shows a copy button for the layer name right before the layer dropdown, with a tooltip advertising it', async () => {
    render(<LayerComponent {...requiredProps} layer={baseLayer} />);

    // copyButtons[0] is the card header's own layer title copy button;
    // [1] is the GetCapabilities url's, still shown in the header
    // subtitle; [2] is the layer name's, now sitting right before the
    // (here mocked-out) layer dropdown instead of down in that subtitle;
    // [3] is the new style name one, before the style dropdown.
    const copyButtons = screen.getAllByRole('button', { name: 'copy' });
    expect(copyButtons).toHaveLength(4);
    fireEvent.mouseOver(copyButtons[2]);

    expect(await screen.findByRole('tooltip')).toHaveTextContent(
      'Copy layer name (air_pressure_msl)',
    );
  });

  it('adds a copy button for the style name right before the style dropdown, with a tooltip advertising the style id and layer name', async () => {
    render(
      <LayerComponent
        {...requiredProps}
        layer={baseLayer}
        selectedStyleName="style_a"
      />,
    );

    const copyButtons = screen.getAllByRole('button', { name: 'copy' });
    expect(copyButtons).toHaveLength(4);
    fireEvent.mouseOver(copyButtons[3]);

    expect(await screen.findByRole('tooltip')).toHaveTextContent(
      'Copy style name (style_a) for layer air_pressure_msl',
    );
  });

  it('adds a copy button for each dimension value right before its slider, with a tooltip advertising it', async () => {
    const fakeTimeDimension = {
      name: 'time',
      units: '',
      linked: false,
      getIndexForValue: vi.fn(() => 0),
      getValueForIndex: vi.fn(() => '2024-01-01T00:00:00Z'),
      size: vi.fn(() => 5),
    };
    mockGetWMLayerById.mockReturnValue({
      dimensions: [{ name: 'time', currentValue: '2024-01-01T00:00:00Z' }],
      getDimension: (name: string) =>
        name === 'time' ? fakeTimeDimension : undefined,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } as any);

    render(
      <LayerComponent
        {...requiredProps}
        layer={baseLayer}
        getDimensionValue={vi.fn(() => '2024-01-01T00:00:00Z')}
      />,
    );

    // [0] layer title (card header), [1] GetCapabilities url, [2] layer
    // name, [3] style name, [4] the new dimension value one, right before
    // its (real, unmocked) slider.
    const copyButtons = screen.getAllByRole('button', { name: 'copy' });
    expect(copyButtons).toHaveLength(5);
    fireEvent.mouseOver(copyButtons[4]);

    expect(await screen.findByRole('tooltip')).toHaveTextContent(
      'Copy time value (2024-01-01T00:00:00Z) for layer air_pressure_msl',
    );
  });

  it('sets up only the time slider anew for another model run, so a drag of the reference_time slider carries on', () => {
    const dimension = (name: string) => ({
      name,
      units: 'ISO8601',
      getIndexForValue: vi.fn(() => 0),
      getValueForIndex: vi.fn(() => '2024-01-01T00:00:00Z'),
      size: vi.fn(() => 5),
    });
    const time = dimension('time');
    const referenceTime = dimension('reference_time');
    mockGetWMLayerById.mockReturnValue({
      dimensions: [time, referenceTime],
      getDimension: (name: string) =>
        name === 'time'
          ? time
          : name === 'reference_time'
            ? referenceTime
            : undefined,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } as any);
    const renderFor = (timeStepsFor: string) => (
      <LayerComponent
        {...requiredProps}
        layer={{ ...baseLayer, timeStepsFor }}
        getDimensionValue={vi.fn(() => '2024-01-01T00:00:00Z')}
      />
    );

    const { rerender } = render(renderFor('2024-01-01T00:00:00Z'));
    const [timeSlider, referenceTimeSlider] = screen.getAllByRole('slider');

    // The run changes (as it does while the reference_time slider is
    // dragged).
    rerender(renderFor('2024-01-01T06:00:00Z'));
    const [newTimeSlider, newReferenceTimeSlider] =
      screen.getAllByRole('slider');

    expect(newReferenceTimeSlider).toBe(referenceTimeSlider);
    expect(newTimeSlider).not.toBe(timeSlider);
  });

  it("reflects the dimension's linked state and reports toggling it, for the global time slider sync group", () => {
    const fakeTimeDimension = {
      name: 'time',
      units: '',
      getIndexForValue: vi.fn(() => 0),
      getValueForIndex: vi.fn(() => '2024-01-01T00:00:00Z'),
      size: vi.fn(() => 5),
    };
    mockGetWMLayerById.mockReturnValue({
      dimensions: [{ name: 'time', currentValue: '2024-01-01T00:00:00Z' }],
      getDimension: (name: string) =>
        name === 'time' ? fakeTimeDimension : undefined,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } as any);
    const setDimensionLinked = vi.fn();

    render(
      <LayerComponent
        {...requiredProps}
        layer={baseLayer}
        getDimensionValue={vi.fn(() => '2024-01-01T00:00:00Z')}
        getDimensionLinked={vi.fn(() => false)}
        setDimensionLinked={setDimensionLinked}
      />,
    );

    const linkCheckbox = screen.getByRole('checkbox');
    expect(linkCheckbox).not.toBeChecked();

    fireEvent.click(linkCheckbox);

    expect(setDimensionLinked).toHaveBeenCalledWith('time', true);
  });

  it('shows a placeholder for the last GetMap duration until one has completed', () => {
    render(<LayerComponent {...requiredProps} layer={baseLayer} />);

    expect(screen.getByText('--- ms')).toBeInTheDocument();
  });

  it('shows the last GetMap request duration once a GetMap has completed, and keeps it up to date', () => {
    vi.useFakeTimers();
    try {
      mockGetLoadDurationForId.mockReturnValue(undefined);
      render(<LayerComponent {...requiredProps} layer={baseLayer} />);

      mockGetLoadDurationForId.mockReturnValue(142);
      act(() => {
        vi.advanceTimersByTime(500);
      });
      expect(screen.getByText('142 ms')).toBeInTheDocument();

      // A later GetMap request for the same layer replaces the shown
      // duration, without needing the layer to be remounted.
      mockGetLoadDurationForId.mockReturnValue(87);
      act(() => {
        vi.advanceTimersByTime(500);
      });
      expect(screen.getByText('87 ms')).toBeInTheDocument();
    } finally {
      vi.useRealTimers();
    }
  });

  it("copies the layer's last GetMap request when its duration is clicked", async () => {
    const writeText = vi.fn(() => Promise.resolve());
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    });
    mockGetLastGetMapUrl.mockReturnValue(
      'https://example.com/wms?REQUEST=GetMap&LAYERS=radar',
    );
    render(<LayerComponent {...requiredProps} layer={baseLayer} />);

    fireEvent.click(
      screen.getByRole('button', {
        name: "Copy this layer's last GetMap request",
      }),
    );

    expect(writeText).toHaveBeenCalledWith(
      'https://example.com/wms?REQUEST=GetMap&LAYERS=radar',
    );
    expect(
      await screen.findByText('Copied GetMap request \u2705'),
    ).toBeInTheDocument();
  });

  it('says when the last GetMap request failed, and copies that request itself, until one succeeds again', async () => {
    const writeText = vi.fn(() => Promise.resolve());
    Object.defineProperty(navigator, 'clipboard', {
      value: { writeText },
      configurable: true,
    });
    mockGetLastGetMapUrl.mockReturnValue(
      'http://localhost:8080/adagucserver?REQUEST=GetMap&rebuilt',
    );
    mockGetLoadDurationForId.mockReturnValue(120);
    mockGetWMLayerById.mockReturnValue({
      getmapURL: 'http://localhost:8080/adagucserver?',
      name: 'air_pressure_msl',
      dimensions: [],
      getDimension: () => undefined,
    } as unknown as WMLayer);
    render(<LayerComponent {...requiredProps} layer={baseLayer} />);
    const failedUrl =
      'http://localhost:8080/adagucserver?SERVICE=WMS&LAYERS=air_pressure_msl&TIME=2026-12-02T16:00:00Z';
    const button = () =>
      screen.getByRole('button', {
        name: "Copy this layer's last GetMap request",
      });

    act(() => {
      fireImageEvent({ getSrc: () => failedUrl, hasError: () => true });
    });

    expect(button()).toHaveTextContent('failed');
    fireEvent.click(button());
    expect(writeText).toHaveBeenCalledWith(failedUrl);
    expect(
      await screen.findByText('Copied the failed GetMap request \u2705'),
    ).toBeInTheDocument();

    act(() => {
      fireImageEvent({ getSrc: () => failedUrl, hasError: () => false });
    });
    await waitFor(() => {
      expect(button()).toHaveTextContent('120 ms');
    });
    fireEvent.click(button());
    expect(writeText).toHaveBeenLastCalledWith(
      'http://localhost:8080/adagucserver?REQUEST=GetMap&rebuilt',
    );
  });

  it('jumps the time to the step nearest now, for a layer with a time dimension', () => {
    const getClosestValue = vi.fn(() => '2026-12-02T16:00:00Z');
    mockGetWMLayerById.mockReturnValue({
      dimensions: [],
      getDimension: (name: string) =>
        name === 'time' ? { getClosestValue } : undefined,
    } as unknown as WMLayer);
    const setDimensionValue = vi.fn();
    render(
      <LayerComponent
        {...requiredProps}
        layer={baseLayer}
        setDimensionValue={setDimensionValue}
      />,
    );
    const before = Date.now();

    fireEvent.click(screen.getByRole('button', { name: 'Jump to now' }));

    const [[now, evenWhenOutsideRange]] = getClosestValue.mock
      .calls as unknown as [string, boolean][];
    expect(Date.parse(now)).toBeGreaterThanOrEqual(before);
    expect(Date.parse(now)).toBeLessThanOrEqual(Date.now());
    expect(evenWhenOutsideRange).toBe(true);
    expect(setDimensionValue).toHaveBeenCalledWith(
      'time',
      '2026-12-02T16:00:00Z',
    );
  });

  it('cannot jump to now without a time dimension', () => {
    mockGetWMLayerById.mockReturnValue({
      dimensions: [],
      getDimension: () => undefined,
    } as unknown as WMLayer);
    render(<LayerComponent {...requiredProps} layer={baseLayer} />);

    expect(screen.getByRole('button', { name: 'Jump to now' })).toBeDisabled();
  });

  it('fills a pie around the Stop button as the animation goes through its loop', () => {
    mockGetWMLayerById.mockReturnValue(undefined);
    const { rerender } = render(
      <LayerComponent
        {...requiredProps}
        layer={baseLayer}
        isAnimating
        animationProgress={0.25}
      />,
    );
    const stop = screen.getByRole('button', { name: 'Stop layer animation' });
    const wedge = () =>
      stop.querySelector('[data-testid="progress-ring"]') as SVGElement;
    const offset = (): number =>
      Number(wedge().getAttribute('stroke-dashoffset'));
    const quarterLeft = offset();

    rerender(
      <LayerComponent
        {...requiredProps}
        layer={baseLayer}
        isAnimating
        animationProgress={1}
      />,
    );
    expect(offset()).toBe(0);
    expect(quarterLeft).toBeGreaterThan(0);

    rerender(
      <LayerComponent
        {...requiredProps}
        layer={baseLayer}
        isAnimating={false}
      />,
    );
    expect(screen.queryByTestId('progress-ring')).not.toBeInTheDocument();
  });

  it('has the auto-update button right in front of Play', () => {
    mockGetWMLayerById.mockReturnValue(undefined);
    render(<LayerComponent {...requiredProps} layer={baseLayer} />);

    const buttons = screen
      .getAllByRole('button')
      .map((button) => button.getAttribute('aria-label'));
    expect(buttons[buttons.indexOf('Play layer animation') - 1]).toBe(
      'Auto-update to the default time',
    );
  });

  it('says so when the layer made no GetMap request yet', async () => {
    mockGetLastGetMapUrl.mockReturnValue(undefined);
    render(<LayerComponent {...requiredProps} layer={baseLayer} />);

    fireEvent.click(
      screen.getByRole('button', {
        name: "Copy this layer's last GetMap request",
      }),
    );

    expect(
      await screen.findByText('No GetMap request made yet'),
    ).toBeInTheDocument();
  });
});
