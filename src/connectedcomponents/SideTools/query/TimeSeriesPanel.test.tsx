import * as React from 'react';
import { fireEvent, render, screen, within } from '@testing-library/react';
import { Provider } from 'react-redux';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { getWMLayerById } from '@opengeoweb/webmap';
import { actions, createAppStore } from '../../../store/store';
import { AdagucLayer } from '../../../store/types';
import { emptyMap } from '../../../testUtils/renderWithStore';
import TimeSeriesPanel from './TimeSeriesPanel';

vi.mock('@opengeoweb/webmap', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@opengeoweb/webmap')>()),
  getWMLayerById: vi.fn(),
}));
// The request itself is covered by getTimeSeriesUrl.test.ts: here it only
// carries the layer.
vi.mock('../../../utils/getTimeSeriesUrl', async (importOriginal) => ({
  ...(await importOriginal<typeof import('../../../utils/getTimeSeriesUrl')>()),
  getTimeDimensionRange: () => undefined,
  getTimeSeriesUrl: (layer: AdagucLayer) =>
    `https://example.com/wms?series=${layer.id}`,
}));
// Without the wait, which only matters while the request keeps changing.
vi.mock('../../../utils/useDebouncedValue', () => ({
  useDebouncedValue: <T,>(value: T) => value,
}));

// recharts needs real layout to draw - these stand-ins show what the panel
// gives it, and let a test click a time (the one in mockClickedTime).
let mockClickedTime: string | undefined;
vi.mock('recharts', async () => {
  const ReactLib = await import('react');
  const chart =
    (kind: string) =>
    ({
      children,
      onClick,
    }: {
      children: React.ReactNode;
      onClick: (state: { activeLabel?: string }) => void;
    }) =>
      ReactLib.createElement(
        'div',
        {
          'data-testid': 'series-chart',
          'data-kind': kind,
          onClick: () => onClick({ activeLabel: mockClickedTime }),
        },
        children,
      );
  const series =
    (kind: string) =>
    ({
      dataKey,
      name,
      stroke,
      fill,
      strokeOpacity,
      fillOpacity,
    }: {
      dataKey: string;
      name: string;
      stroke?: string;
      fill?: string;
      strokeOpacity?: number;
      fillOpacity?: number;
    }) =>
      ReactLib.createElement('div', {
        'data-testid': 'series',
        'data-kind': kind,
        'data-key': dataKey,
        'data-name': name,
        'data-color': stroke ?? fill,
        'data-opacity': strokeOpacity ?? fillOpacity,
      });
  return {
    ResponsiveContainer: ({ children }: { children: React.ReactNode }) =>
      children,
    LineChart: chart('lines'),
    BarChart: chart('bars'),
    Line: series('line'),
    Bar: series('bar'),
    Tooltip: () => null,
    YAxis: () => null,
    XAxis: () => null,
    CartesianGrid: () => null,
  };
});

const mapId = 'map1';
const T1 = '2026-12-10T01:00:00Z';
const T2 = '2026-12-10T02:00:00Z';
const layer = (id: string): AdagucLayer => ({
  id,
  name: id,
  serviceUrl: 'https://example.com/wms?',
  style: '',
  enabled: true,
  opacity: 1,
  dimensions: [{ name: 'time', currentValue: T2 }],
});

// What the server answers, per layer id.
const answers: Record<string, object> = {
  // One series per ensemble member, at T1 and T2.
  ensemble: {
    standard_name: 'air_temperature',
    units: 'K',
    dims: ['member', 'time'],
    data: {
      '1': { [T1]: '280.5', [T2]: '281' },
      '2': { [T1]: '279', [T2]: '283.25' },
    },
  },
  // A single series.
  rain: {
    standard_name: 'precipitation_amount',
    units: 'mm',
    dims: 'time',
    data: { [T1]: '0.5', [T2]: '2' },
  },
};

const renderPanel = (layers: AdagucLayer[]) => {
  const store = createAppStore({
    viewer: {
      services: {},
      baseLayers: [],
      maps: {
        [mapId]: emptyMap({
          mapPinLocation: {
            lat: 52,
            lon: 5.4,
            projectionX: 600000,
            projectionY: 6800000,
            resolution: 1000,
            srs: 'EPSG:3857',
          },
          layers,
        }),
      },
    },
  });
  render(
    <Provider store={store}>
      <QueryClientProvider client={new QueryClient()}>
        <TimeSeriesPanel mapId={mapId} isShown />
      </QueryClientProvider>
    </Provider>,
  );
  return store;
};

const seriesShown = (): Array<Record<string, string | null>> =>
  screen.getAllByTestId('series').map((series) => ({
    kind: series.getAttribute('data-kind'),
    name: series.getAttribute('data-name'),
    opacity: series.getAttribute('data-opacity'),
  }));

describe('TimeSeriesPanel', () => {
  beforeEach(() => {
    mockClickedTime = undefined;
    vi.mocked(getWMLayerById).mockImplementation(
      () =>
        ({
          getDimension: () => ({
            getClosestValue: (value: string) => value,
          }),
        }) as unknown as ReturnType<typeof getWMLayerById>,
    );
    vi.stubGlobal(
      'fetch',
      vi.fn((url: string) => {
        const id = new URL(url).searchParams.get('series') ?? '';
        return Promise.resolve({
          ok: true,
          text: () => Promise.resolve(JSON.stringify([answers[id]])),
        });
      }),
    );
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("draws a line per series, and lists them below the chart with their value at the layer's time", async () => {
    const store = renderPanel([layer('ensemble')]);

    expect(await screen.findByTestId('series-chart')).toHaveAttribute(
      'data-kind',
      'lines',
    );
    expect(seriesShown()).toEqual([
      { kind: 'line', name: 'member 1', opacity: '1' },
      { kind: 'line', name: 'member 2', opacity: '1' },
    ]);
    const legend = within(screen.getByRole('list', { name: 'Series' }));
    expect(
      legend.getAllByRole('listitem').map((item) => item.textContent),
    ).toEqual(['member 1 281 K', 'member 2 283.25 K']);

    // The values follow the layer's time.
    React.act(() => {
      store.dispatch(
        actions.changeLayerDimension({
          mapId,
          layerIndex: 0,
          dimensionName: 'time',
          dimensionValue: T1,
        }),
      );
    });
    expect(
      legend.getAllByRole('listitem').map((item) => item.textContent),
    ).toEqual(['member 1 280.5 K', 'member 2 279 K']);
  });

  it('lists a single series too, under its standard name', async () => {
    renderPanel([layer('rain')]);

    await screen.findByTestId('series-chart');
    const legend = within(screen.getByRole('list', { name: 'Series' }));
    expect(
      legend.getAllByRole('listitem').map((item) => item.textContent),
    ).toEqual(['precipitation_amount 2 mm']);
  });

  it('draws bars instead of lines when its checkbox is ticked', async () => {
    renderPanel([layer('ensemble')]);
    await screen.findByTestId('series-chart');

    fireEvent.click(screen.getByRole('checkbox', { name: 'Show as bars' }));

    expect(screen.getByTestId('series-chart')).toHaveAttribute(
      'data-kind',
      'bars',
    );
    expect(seriesShown()).toEqual([
      { kind: 'bar', name: 'member 1', opacity: '1' },
      { kind: 'bar', name: 'member 2', opacity: '1' },
    ]);
    // The legend stays as it is.
    expect(
      within(screen.getByRole('list', { name: 'Series' })).getAllByRole(
        'listitem',
      ),
    ).toHaveLength(2);
  });

  it('colours the series in the scheme picked from the dropdown, among the other settings', async () => {
    window.localStorage.clear();
    renderPanel([layer('ensemble')]);
    await screen.findByTestId('series-chart');
    const colors = (): Array<string | null> =>
      screen
        .getAllByTestId('series')
        .map((series) => series.getAttribute('data-color'));

    // Colour-blind safe to begin with.
    expect(colors()).toEqual(['#3488de', '#9f2b06']);

    // In one frame with the period and the checkboxes.
    const settings = screen.getByRole('group', { name: 'Settings' });
    expect(screen.queryByText('Settings')).not.toBeInTheDocument();
    expect(within(settings).getByLabelText('Start')).toBeInTheDocument();
    expect(
      within(settings).getByRole('checkbox', { name: 'Show as bars' }),
    ).toBeInTheDocument();
    fireEvent.mouseDown(
      within(settings).getByRole('combobox', { name: 'Colours' }),
    );
    // Named after its colours for the two members.
    fireEvent.click(
      screen.getByRole('option', { name: 'Yellow, dark purple' }),
    );

    // A scale over the two members.
    expect(colors()).toEqual(['#fde725', '#440154']);
    window.localStorage.clear();
  });

  it('previews a colour scheme with as many colours as the chart has series - just the one for a single series', async () => {
    window.localStorage.clear();
    const previewOf = (schemeId: string): string[] =>
      Array.from(screen.getByTestId(`colour-preview-${schemeId}`).children).map(
        (swatch) => (swatch as HTMLElement).style.backgroundColor,
      );

    // Nothing to go by yet: five of them.
    renderPanel([layer('rain')]);
    expect(previewOf('colour-blind-safe')).toHaveLength(5);

    await screen.findByTestId('series-chart');
    expect(previewOf('colour-blind-safe')).toEqual(['rgb(52, 136, 222)']);
    expect(screen.getByTestId('series')).toHaveAttribute(
      'data-color',
      '#3488de',
    );

    // In the list of schemes too - each of them simply named after that
    // one colour, its own name there on hovering it.
    fireEvent.mouseDown(screen.getByRole('combobox', { name: 'Colours' }));
    expect(
      screen.getAllByRole('option').map((option) => option.textContent),
    ).toEqual(['Blue', 'Blue', 'Teal', 'Blue', 'Red-orange', 'Amber', 'Amber']);
    expect(
      screen.getByRole('option', { name: 'Teal' }).firstElementChild,
    ).toHaveAttribute('title', 'Viridis scale');
    const option = within(screen.getByRole('option', { name: 'Teal' }));
    expect(option.getByTestId('colour-preview-viridis').children).toHaveLength(
      1,
    );
  });

  it('picks out the series hovered or pinned in the legend, dimming the others', async () => {
    renderPanel([layer('ensemble')]);
    await screen.findByTestId('series-chart');
    const opacities = (): Array<string | null> =>
      seriesShown().map(({ opacity }) => opacity);
    const entry = (name: RegExp): HTMLElement =>
      screen.getByRole('button', { name });

    fireEvent.mouseEnter(entry(/member 2/));
    expect(opacities()).toEqual(['0.15', '1']);
    fireEvent.mouseLeave(entry(/member 2/));
    expect(opacities()).toEqual(['1', '1']);

    // Pinned by a click, until clicked again.
    fireEvent.click(entry(/member 1/));
    expect(opacities()).toEqual(['1', '0.15']);
    fireEvent.click(entry(/member 1/));
    expect(opacities()).toEqual(['1', '1']);
  });

  it('sets the layer to a time clicked on the chart', async () => {
    mockClickedTime = T1;
    const store = renderPanel([layer('ensemble')]);

    fireEvent.click(await screen.findByTestId('series-chart'));

    expect(store.getState().viewer.maps[mapId].layers[0].dimensions).toEqual([
      { name: 'time', currentValue: T1 },
    ]);
  });
});
