import * as React from 'react';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { Provider } from 'react-redux';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { getWMLayerById } from '@opengeoweb/webmap';
import { createAppStore } from '../../../store/store';
import { AdagucLayer } from '../../../store/types';
import { emptyMap } from '../../../testUtils/renderWithStore';
import ProfilePanel from './ProfilePanel';

vi.mock('@opengeoweb/webmap', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@opengeoweb/webmap')>()),
  getWMLayerById: vi.fn(),
}));
vi.mock('../../../utils/getProfileUrl', () => ({
  getProfileUrl: (layer: AdagucLayer) =>
    `https://example.com/wms?profile=${layer.id}`,
  withLayerName: (url: string, name: string) => `${url}&LAYERS=${name}`,
}));

// recharts needs real layout to draw - these stand-ins show what the panel
// gives it, and let a test click a level (the one in mockClickedLevel).
let mockClickedLevel: number | undefined;
let mockChartData: unknown[] = [];
let answers: Record<string, [string, string, string]> = {};
vi.mock('recharts', async () => {
  const ReactLib = await import('react');
  return {
    ResponsiveContainer: ({ children }: { children: React.ReactNode }) =>
      children,
    LineChart: ({
      children,
      layout,
      onClick,
      data,
    }: {
      children: React.ReactNode;
      layout: string;
      onClick: (state: { activeLabel?: number }) => void;
      data: unknown[];
    }) => {
      mockChartData = data;
      return ReactLib.createElement(
        'div',
        {
          'data-testid': 'profile-chart',
          'data-layout': layout,
          'data-points': data.length,
          onClick: () => onClick({ activeLabel: mockClickedLevel }),
        },
        children,
      );
    },
    YAxis: ({
      reversed,
      dataKey,
      scale,
    }: {
      reversed: boolean;
      dataKey: string;
      scale: string;
    }) =>
      ReactLib.createElement('div', {
        'data-testid': 'level-axis',
        'data-reversed': String(reversed),
        'data-key': dataKey,
        'data-scale': scale,
      }),
    XAxis: () => null,
    CartesianGrid: () => null,
    Tooltip: () => null,
    ReferenceLine: () => null,
    Legend: () => null,
    Line: ({ dataKey, xAxisId }: { dataKey: string; xAxisId: string }) =>
      ReactLib.createElement('div', {
        'data-testid': 'profile-line',
        'data-key': dataKey,
        'data-axis': xAxisId,
      }),
  };
});

const mapId = 'map1';
const modelLevels = {
  name: 'model_level_number',
  units: '-',
  getClosestValue: (value: string) => value,
};
const layer = (id: string, dimensions: AdagucLayer['dimensions']) => ({
  id,
  name: id,
  serviceUrl: 'https://example.com/wms?',
  style: '',
  enabled: true,
  opacity: 1,
  dimensions,
});

// The service the 'model' layer (wind speed) comes from, with air
// temperature, dew point and pressure along the same model levels - and a
// surface layer that doesn't count.
const modelService = {
  service1: {
    id: 'service1',
    serviceUrl: 'https://example.com/wms?',
    layers: [
      {
        name: 'model',
        title: 'Wind speed at model level',
        dimensions: [{ name: 'model_level_number' }],
      },
      {
        name: 't_ml',
        title: 'Air temperature at model level',
        dimensions: [{ name: 'model_level_number' }],
      },
      {
        name: 'td_ml',
        title: 'Dew point temperature at model level',
        dimensions: [{ name: 'model_level_number' }],
      },
      {
        name: 'p_ml',
        title: 'Air pressure at model level',
        dimensions: [{ name: 'model_level_number' }],
      },
      { name: 'p_msl', title: 'Air pressure at mean sea level' },
    ],
  },
};

const renderPanel = (services = {}) => {
  const store = createAppStore({
    viewer: {
      services,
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
          layers: [
            layer('model', [
              { name: 'time', currentValue: '2024-12-23T13:00:00Z' },
              { name: 'model_level_number', currentValue: '90' },
            ]),
            layer('surface', [
              { name: 'time', currentValue: '2024-12-23T13:00:00Z' },
            ]),
          ],
        }),
      },
    },
  });
  render(
    <Provider store={store}>
      <QueryClientProvider client={new QueryClient()}>
        <ProfilePanel mapId={mapId} isShown />
      </QueryClientProvider>
    </Provider>,
  );
  return store;
};

describe('ProfilePanel', () => {
  beforeEach(() => {
    mockClickedLevel = undefined;
    vi.mocked(getWMLayerById).mockImplementation(
      (id: string) =>
        ({
          dimensions:
            id === 'model'
              ? [{ name: 'time' }, modelLevels]
              : [{ name: 'time' }],
          getDimension: (name: string) =>
            name === 'model_level_number' ? modelLevels : undefined,
        }) as unknown as ReturnType<typeof getWMLayerById>,
    );
    // Air temperature in °C, dew point in K and pressure in Pa - each
    // converted for the sounding.
    answers = {
      model: ['C', '4.5', '5.1'],
      t_ml: ['C', '4.5', '5.1'],
      td_ml: ['K', '274.15', '275.15'],
      p_ml: ['Pa', '99000', '100000'],
    };
    globalThis.fetch = vi.fn((url: string) => {
      const layerName = /LAYERS=(\w+)/.exec(url)?.[1] ?? 'model';
      const [units, value89, value90] = answers[layerName];
      return Promise.resolve({
        ok: true,
        text: () =>
          Promise.resolve(
            JSON.stringify([
              {
                units,
                dims: ['model_level_number', 'time'],
                data: {
                  '89': { '2024-12-23T13:00:00Z': value89 },
                  '90': { '2024-12-23T13:00:00Z': value90 },
                },
              },
            ]),
          ),
      });
    }) as unknown as typeof fetch;
  });
  afterEach(() => {
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    delete (globalThis as any).fetch;
  });

  it("draws a layer's profile upright, model levels counting down, and says so for a layer without a vertical dimension", async () => {
    renderPanel();

    const chart = await screen.findByTestId('profile-chart');
    expect(chart).toHaveAttribute('data-layout', 'vertical');
    expect(chart).toHaveAttribute('data-points', '2');
    expect(screen.getByTestId('level-axis')).toHaveAttribute(
      'data-reversed',
      'false',
    );
    expect(
      screen.getByText(/This layer has no vertical dimension/),
    ).toBeInTheDocument();
  });

  it('sets the layer to a level clicked on the chart', async () => {
    const store = renderPanel();

    mockClickedLevel = 89;
    fireEvent.click(await screen.findByTestId('profile-chart'));

    expect(
      store
        .getState()
        .viewer.maps[mapId].layers[0].dimensions.find(
          (dimension) => dimension.name === 'model_level_number',
        )?.currentValue,
    ).toBe('89');
  });

  it('reverses the vertical axis when asked', async () => {
    renderPanel();
    await screen.findByTestId('profile-chart');

    fireEvent.click(screen.getByLabelText('Reverse vertical axis'));

    expect(screen.getByTestId('level-axis')).toHaveAttribute(
      'data-reversed',
      'true',
    );
  });

  it("offers the sounding only when the layer's service has more of it", async () => {
    renderPanel();
    await screen.findByTestId('profile-chart');

    expect(
      screen.queryByLabelText('Temperature, dew point and pressure together'),
    ).not.toBeInTheDocument();
  });

  it("draws the service's air temperature and dew point together with the layer, against pressure", async () => {
    renderPanel(modelService);
    await screen.findByTestId('profile-chart');

    fireEvent.click(
      screen.getByLabelText('Temperature, dew point and pressure together'),
    );

    await waitFor(() =>
      expect(screen.getByTestId('level-axis')).toHaveAttribute(
        'data-key',
        'pressure',
      ),
    );
    expect(screen.getByTestId('level-axis')).toHaveAttribute(
      'data-scale',
      'log',
    );
    // The layer itself (here in °C as well, so on the same axis).
    expect(
      screen
        .getAllByTestId('profile-line')
        .map((line) => `${line.dataset.key} ${line.dataset.axis}`),
    ).toEqual(['temperature bottom', 'dewPoint bottom', 'valueCelsius bottom']);
    expect(mockChartData).toEqual([
      expect.objectContaining({
        levelText: '89',
        temperature: 4.5,
        dewPoint: expect.closeTo(1, 6),
        pressure: 990,
      }),
      expect.objectContaining({
        levelText: '90',
        temperature: 5.1,
        dewPoint: expect.closeTo(2, 6),
        pressure: 1000,
      }),
    ]);
    // The other layers' requests: the same, for their layer.
    expect(globalThis.fetch).toHaveBeenCalledWith(
      'https://example.com/wms?profile=model&LAYERS=td_ml',
    );
  });

  it('draws a layer in other units on an axis of its own', async () => {
    answers.model = ['kts', '20', '12'];
    renderPanel(modelService);
    await screen.findByTestId('profile-chart');

    fireEvent.click(
      screen.getByLabelText('Temperature, dew point and pressure together'),
    );

    await waitFor(() =>
      expect(
        screen
          .getAllByTestId('profile-line')
          .map((line) => `${line.dataset.key} ${line.dataset.axis}`),
      ).toEqual(['temperature bottom', 'dewPoint bottom', 'value top']),
    );
  });
});
