import * as React from 'react';
import { act, fireEvent, render, screen, within } from '@testing-library/react';
import { Provider } from 'react-redux';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { getWMLayerById } from '@opengeoweb/webmap';
import { actions, createAppStore } from '../../../store/store';
import { AdagucLayer } from '../../../store/types';
import { emptyMap } from '../../../testUtils/renderWithStore';
import RiskProfilePanel from './RiskProfilePanel';

vi.mock('@opengeoweb/webmap', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@opengeoweb/webmap')>()),
  getWMLayerById: vi.fn(),
}));
// The request itself is covered by getRiskProfileUrl.test.ts: here it only
// carries the layer, and the limit it was built for.
vi.mock('../../../utils/getRiskProfileUrl', () => ({
  hasRiskProfiles: (layer: AdagucLayer) => layer.id !== 'plain',
  getRiskProfileUrl: (layer: AdagucLayer, _pin: unknown, limit = 512) =>
    `https://example.com/wms?risk=${layer.id}&limit=${limit}`,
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
  return {
    ResponsiveContainer: ({ children }: { children: React.ReactNode }) =>
      children,
    BarChart: ({
      children,
      onClick,
      data,
    }: {
      children: React.ReactNode;
      onClick: (state: { activeLabel?: string }) => void;
      data: unknown[];
    }) =>
      ReactLib.createElement(
        'div',
        {
          'data-testid': 'risk-chart',
          'data-rows': JSON.stringify(data),
          onClick: () => onClick({ activeLabel: mockClickedTime }),
        },
        children,
      ),
    Bar: ({
      dataKey,
      name,
      stackId,
      fill,
    }: {
      dataKey: string;
      name: string;
      stackId: string;
      fill: string;
    }) =>
      ReactLib.createElement('div', {
        'data-testid': 'risk-band',
        'data-key': dataKey,
        'data-name': name,
        'data-stack': stackId,
        'data-fill': fill,
      }),
    ReferenceLine: ({ x }: { x: string }) =>
      ReactLib.createElement('div', {
        'data-testid': 'current-time',
        'data-x': x,
      }),
    // Shown as if the time in mockClickedTime were hovered.
    Tooltip: ({ content }: { content: React.ReactElement }) =>
      ReactLib.cloneElement(content, {
        active: true,
        label: mockClickedTime,
      } as object),
    YAxis: ({ unit }: { unit?: string }) =>
      ReactLib.createElement('div', {
        'data-testid': 'value-axis',
        'data-unit': unit,
      }),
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

// What the server answers, per layer id: the probabilities of each profile
// at T1 and T2.
let answers: Record<string, Record<string, [string, string]>> = {};
const respond = (profiles: Record<string, [string, string]>) => ({
  ok: true,
  text: () =>
    Promise.resolve(
      JSON.stringify([
        {
          units: '%',
          dims: ['risk_profile', 'radius', 'time'],
          data: Object.fromEntries(
            Object.entries(profiles).map(([name, [first, second]]) => [
              name,
              { '0.1': { [T1]: first, [T2]: second } },
            ]),
          ),
        },
      ]),
    ),
});

const renderPanel = (layers: AdagucLayer[], hasPin = true) => {
  const store = createAppStore({
    viewer: {
      services: {},
      baseLayers: [],
      maps: {
        [mapId]: emptyMap({
          mapPinLocation: hasPin
            ? {
                lat: 52,
                lon: 5.4,
                projectionX: 600000,
                projectionY: 6800000,
                resolution: 1000,
                srs: 'EPSG:3857',
              }
            : undefined,
          layers,
        }),
      },
    },
  });
  render(
    <Provider store={store}>
      <QueryClientProvider client={new QueryClient()}>
        <RiskProfilePanel mapId={mapId} isShown />
      </QueryClientProvider>
    </Provider>,
  );
  return store;
};

describe('RiskProfilePanel', () => {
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
    answers = {
      gusts: {
        'Wind gusts gte 100 kmh.': ['0.000000', '0.000000'],
        'Wind gusts gte 75 kmh.': ['20.000000', '60.000000'],
        'Wind gusts gte 90 kmh.': ['0.000000', '25.000000'],
      },
      modes: {
        'convection mode pulse storm': ['30.000000', '0.000000'],
        'convection mode supercell': ['10.000000', '40.000000'],
      },
      calm: {
        'Heavy thunderstorms.': ['0.000000', '0.000000'],
        'Mild thunderstorms.': ['0.000000', '0.000000'],
      },
    };
    globalThis.fetch = vi.fn((url: string) => {
      const id = /risk=(\w+)/.exec(url)?.[1] ?? '';
      return Promise.resolve(respond(answers[id]));
    }) as unknown as typeof fetch;
  });
  afterEach(() => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    delete (globalThis as any).fetch;
  });

  it("stacks a layer's nested risk profiles from the most severe up, one bar per time step, and lists them with their probability at the layer's time", async () => {
    renderPanel([layer('gusts')]);

    const chart = await screen.findByTestId('risk-chart');
    const bands = screen.getAllByTestId('risk-band');
    // Bottom to top - 100 km/h too, 0 throughout as it is.
    expect(bands.map((band) => band.getAttribute('data-name'))).toEqual([
      'Wind gusts gte 100 kmh.',
      'Wind gusts gte 90 kmh.',
      'Wind gusts gte 75 kmh.',
    ]);
    bands.forEach((band) => {
      expect(band).toHaveAttribute('data-stack', 'riskProfiles');
    });
    // The band above only adds what its own profile does: 60 - 25 at T2.
    const rows = JSON.parse(chart.getAttribute('data-rows') ?? '[]') as Array<
      Record<string, number>
    >;
    expect(
      rows.map((row) =>
        bands.map((band) => row[band.getAttribute('data-key') ?? '']),
      ),
    ).toEqual([
      [0, 0, 20],
      [0, 25, 35],
    ]);
    expect(screen.getByTestId('value-axis')).toHaveAttribute('data-unit', '%');
    expect(screen.getByTestId('current-time')).toHaveAttribute('data-x', T2);

    // The legend reads as the stack does, from the top down, and always
    // lists every profile - those with nothing in the chart fainter.
    const legend = within(screen.getByRole('list', { name: 'Risk profiles' }));
    const items = legend.getAllByRole('listitem');
    expect(items.map((item) => item.textContent)).toEqual([
      'Wind gusts gte 75 kmh. 60 %',
      'Wind gusts gte 90 kmh. 25 %',
      'Wind gusts gte 100 kmh. 0 %',
    ]);
    expect(items[0].firstElementChild).toHaveStyle({ opacity: '1' });
    expect(items[2].firstElementChild).toHaveStyle({ opacity: '0.6' });
    expect(items[2]).toHaveAttribute(
      'title',
      '0 % throughout the period shown',
    );
    expect(
      screen.getByText(/its top is that profile's own/),
    ).toBeInTheDocument();
  });

  it('adds up profiles that are not nested, each in its own colour', async () => {
    renderPanel([layer('modes')]);

    await screen.findByTestId('risk-chart');
    const bands = screen.getAllByTestId('risk-band');
    expect(bands.map((band) => band.getAttribute('data-name'))).toEqual([
      'convection mode pulse storm',
      'convection mode supercell',
    ]);
    expect(
      screen.getByRole('checkbox', { name: 'Profiles contain each other' }),
    ).not.toBeChecked();
    expect(bands[0].getAttribute('data-fill')).toBe('#3488de');
    expect(bands[1].getAttribute('data-fill')).toBe('#9f2b06');
  });

  it('stacks the other way when its checkbox says the profiles do, or do not, contain each other', async () => {
    renderPanel([layer('gusts')]);
    const heightsAtT2 = (): Record<string, number> => {
      const rows = JSON.parse(
        screen.getByTestId('risk-chart').getAttribute('data-rows') ?? '[]',
      ) as Array<Record<string, number>>;
      return Object.fromEntries(
        screen
          .getAllByTestId('risk-band')
          .map((band): [string, number] => [
            band.getAttribute('data-name') ?? '',
            rows[1][band.getAttribute('data-key') ?? ''],
          ]),
      );
    };

    // Read from the data to begin with: gusts of 90 km/h are also of 75.
    const checkbox = await screen.findByRole('checkbox', {
      name: 'Profiles contain each other',
    });
    expect(checkbox).toBeChecked();
    expect(heightsAtT2()).toEqual({
      'Wind gusts gte 100 kmh.': 0,
      'Wind gusts gte 90 kmh.': 25,
      'Wind gusts gte 75 kmh.': 35,
    });

    fireEvent.click(checkbox);

    expect(checkbox).not.toBeChecked();
    expect(heightsAtT2()).toEqual({
      'Wind gusts gte 100 kmh.': 0,
      'Wind gusts gte 90 kmh.': 25,
      'Wind gusts gte 75 kmh.': 60,
    });
    expect(
      screen.getByText("The profiles' probabilities are added up."),
    ).toBeInTheDocument();

    fireEvent.click(checkbox);
    expect(heightsAtT2()).toEqual({
      'Wind gusts gte 100 kmh.': 0,
      'Wind gusts gte 90 kmh.': 25,
      'Wind gusts gte 75 kmh.': 35,
    });
  });

  it('colours the bands in the scheme picked from the dropdown, and remembers it', async () => {
    window.localStorage.clear();
    renderPanel([layer('gusts')]);
    const fills = () =>
      screen
        .getAllByTestId('risk-band')
        .map((band) => band.getAttribute('data-fill'));

    // Colour-blind safe to begin with. Bottom to top: 100, 90 and 75 km/h -
    // coloured from the mildest on.
    await screen.findByTestId('risk-chart');
    expect(fills()).toEqual(['#51cba2', '#9f2b06', '#3488de']);

    fireEvent.mouseDown(screen.getByRole('combobox', { name: 'Colours' }));
    // Each scheme is named after the colours it gives the three profiles.
    fireEvent.click(
      screen.getByRole('option', { name: 'Yellow, teal, dark purple' }),
    );

    // A scale over the layer's three profiles: the mildest the lightest.
    expect(fills()).toEqual(['#440154', '#21918c', '#fde725']);
    // Previewed in the dropdown as the chart has them, from the mildest
    // on (in the field itself, and - while it closes - in the list).
    expect(
      Array.from(
        screen.getAllByTestId('colour-preview-viridis')[0].children,
      ).map((swatch) => (swatch as HTMLElement).style.backgroundColor),
    ).toEqual(['rgb(253, 231, 37)', 'rgb(33, 145, 140)', 'rgb(68, 1, 84)']);
    expect(window.localStorage.getItem('awb-risk-profile-colors')).toBe(
      'viridis',
    );
    window.localStorage.clear();
  });

  it("shows each profile's own probability at a hovered time, leaving out those at 0", async () => {
    mockClickedTime = T1;
    renderPanel([layer('gusts')]);

    const tooltip = await screen.findByTestId('risk-profile-tooltip');
    expect(tooltip).toHaveTextContent('Wind gusts gte 75 kmh.20 %');
    expect(tooltip).not.toHaveTextContent('Wind gusts gte 90 kmh.');
  });

  it('sets the layer to a time clicked on the chart', async () => {
    const store = renderPanel([layer('gusts')]);
    mockClickedTime = T1;

    fireEvent.click(await screen.findByTestId('risk-chart'));

    expect(store.getState().viewer.maps[mapId].layers[0].dimensions).toEqual([
      { name: 'time', currentValue: T1 },
    ]);
  });

  it('still draws the chart, empty but on its whole scale, when every profile is at 0 - with its legend and controls', async () => {
    renderPanel([layer('calm')]);

    const chart = await screen.findByTestId('risk-chart');
    // Both time steps are there, with nothing stacked on them.
    const rows = JSON.parse(chart.getAttribute('data-rows') ?? '[]') as Array<
      Record<string, number>
    >;
    const bands = screen.getAllByTestId('risk-band');
    expect(
      rows.map((row) =>
        bands.map((band) => row[band.getAttribute('data-key') ?? '']),
      ),
    ).toEqual([
      [0, 0],
      [0, 0],
    ]);
    expect(screen.getByTestId('value-axis')).toHaveAttribute('data-unit', '%');
    const legend = within(screen.getByRole('list', { name: 'Risk profiles' }));
    expect(
      legend.getAllByRole('listitem').map((item) => item.textContent),
    ).toEqual(['Heavy thunderstorms. 0 %', 'Mild thunderstorms. 0 %']);
    expect(
      screen.getByRole('combobox', { name: 'Colours' }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('checkbox', { name: 'Profiles contain each other' }),
    ).toBeInTheDocument();
  });

  it('says so for a layer without risk profiles', () => {
    renderPanel([layer('plain')]);
    expect(
      screen.getByText('This layer has no risk profiles'),
    ).toBeInTheDocument();
  });

  it('asks for a point on the map first', () => {
    renderPanel([layer('gusts')], false);
    expect(
      screen.getByText('Click on the map to select a point'),
    ).toBeInTheDocument();
    expect(globalThis.fetch).not.toHaveBeenCalled();
  });

  it('asks again within the limit a server names when it refuses the request', async () => {
    globalThis.fetch = vi.fn((url: string) =>
      Promise.resolve(
        url.includes('limit=512')
          ? {
              ok: false,
              text: () =>
                Promise.resolve(
                  '<ServiceExceptionReport><ServiceException>Requested data exceeded maxquerylimit=100;</ServiceException></ServiceExceptionReport>',
                ),
            }
          : respond(answers.gusts),
      ),
    ) as unknown as typeof fetch;

    renderPanel([layer('gusts')]);

    expect(await screen.findByTestId('risk-chart')).toBeInTheDocument();
    expect(vi.mocked(globalThis.fetch).mock.calls.map(([url]) => url)).toEqual([
      'https://example.com/wms?risk=gusts&limit=512',
      'https://example.com/wms?risk=gusts&limit=100',
    ]);
  });

  it('reports a request the server refuses for any other reason', async () => {
    globalThis.fetch = vi.fn(() =>
      Promise.resolve({
        ok: false,
        text: () =>
          Promise.resolve(
            '<ServiceExceptionReport><ServiceException>No such layer</ServiceException></ServiceExceptionReport>',
          ),
      }),
    ) as unknown as typeof fetch;

    renderPanel([layer('gusts')]);

    expect(
      await screen.findByText(/Failed to load risk profiles: .*No such layer/),
    ).toBeInTheDocument();
  });

  it("keeps the checkbox's choice with the layer, and follows one set there - as a permalink does", async () => {
    const store = renderPanel([layer('gusts')]);
    const nested = (): boolean | undefined =>
      store.getState().viewer.maps[mapId].layers[0].riskProfilesNested;
    const checkbox = await screen.findByRole('checkbox', {
      name: 'Profiles contain each other',
    });
    // Read from the data until it is used.
    expect(checkbox).toBeChecked();
    expect(nested()).toBeUndefined();

    fireEvent.click(checkbox);
    expect(nested()).toBe(false);

    act(() => {
      store.dispatch(
        actions.setLayerRiskProfilesNested({
          mapId,
          layerIndex: 0,
          nested: true,
        }),
      );
    });
    expect(checkbox).toBeChecked();
  });

  it('colours the bands in the scheme a permalink brought, without that becoming what the browser remembers', async () => {
    window.localStorage.setItem('awb-risk-profile-colors', 'vivid');
    const store = renderPanel([layer('gusts')]);
    const fills = () =>
      screen
        .getAllByTestId('risk-band')
        .map((band) => band.getAttribute('data-fill'));
    await screen.findByTestId('risk-chart');
    const remembered = fills();

    act(() => {
      store.dispatch(actions.setRiskProfileColors({ schemeId: 'viridis' }));
    });

    expect(fills()).toEqual(['#440154', '#21918c', '#fde725']);
    expect(fills()).not.toEqual(remembered);
    expect(window.localStorage.getItem('awb-risk-profile-colors')).toBe(
      'vivid',
    );

    // A scheme this version doesn't have: back to the remembered one.
    act(() => {
      store.dispatch(actions.setRiskProfileColors({ schemeId: 'neon' }));
    });
    expect(fills()).toEqual(remembered);
    window.localStorage.clear();
  });
});
