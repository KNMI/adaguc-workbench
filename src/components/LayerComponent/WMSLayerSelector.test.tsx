import * as React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import {
  useQueryGetWMSLayers,
  useQueryGetWMSLayersTree,
} from '@opengeoweb/webmap-react';
import WMSLayerSelector from './WMSLayerSelector';

vi.mock('@opengeoweb/webmap', () => ({
  generateLayerId: vi.fn(() => 'generated-id'),
}));

vi.mock('@opengeoweb/webmap-react', () => ({
  useQueryGetWMSLayers: vi.fn(),
  useQueryGetWMSLayersTree: vi.fn(),
}));

const mockUseQueryGetWMSLayers = vi.mocked(useQueryGetWMSLayers);
const mockUseQueryGetWMSLayersTree = vi.mocked(useQueryGetWMSLayersTree);

const serviceUrl = 'http://example.com/wms?';

const threeLayers = [
  { name: 'layer-a', title: 'Layer A' },
  { name: 'layer-b', title: 'Layer B' },
  { name: 'layer-c', title: 'Layer C' },
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
] as any;

describe('WMSLayerSelector', () => {
  beforeEach(() => {
    mockUseQueryGetWMSLayersTree.mockReturnValue(null);
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it('shows the current position and total in the closed dropdown', () => {
    mockUseQueryGetWMSLayers.mockReturnValue(threeLayers);

    render(
      <WMSLayerSelector
        layerName="layer-b"
        serviceUrl={serviceUrl}
        onSelectLayer={vi.fn()}
      />,
    );

    expect(screen.getByText('(2/3) Layer B')).toBeInTheDocument();
  });

  it('cycles to the next layer, wrapping around at the end', () => {
    mockUseQueryGetWMSLayers.mockReturnValue(threeLayers);
    const onSelectLayer = vi.fn();

    render(
      <WMSLayerSelector
        layerName="layer-c"
        serviceUrl={serviceUrl}
        onSelectLayer={onSelectLayer}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Next layer' }));

    expect(onSelectLayer).toHaveBeenCalledWith('layer-a');
  });

  it('cycles to the previous layer, wrapping around at the start', () => {
    mockUseQueryGetWMSLayers.mockReturnValue(threeLayers);
    const onSelectLayer = vi.fn();

    render(
      <WMSLayerSelector
        layerName="layer-a"
        serviceUrl={serviceUrl}
        onSelectLayer={onSelectLayer}
      />,
    );

    fireEvent.click(screen.getByRole('button', { name: 'Previous layer' }));

    expect(onSelectLayer).toHaveBeenCalledWith('layer-c');
  });

  it('disables the cycle buttons when there is only one layer', () => {
    mockUseQueryGetWMSLayers.mockReturnValue([
      { name: 'layer-a', title: 'Layer A' },
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    ] as any);

    render(
      <WMSLayerSelector
        layerName="layer-a"
        serviceUrl={serviceUrl}
        onSelectLayer={vi.fn()}
      />,
    );

    expect(
      screen.getByRole('button', { name: 'Previous layer' }),
    ).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Next layer' })).toBeDisabled();
  });

  it('filters the open tree by what is typed at its top, opening the groups that hold a match', () => {
    const leaf = (name: string, title: string) => ({
      name,
      title,
      children: [],
    });
    mockUseQueryGetWMSLayersTree.mockReturnValue({
      name: null,
      title: 'Service',
      children: [
        {
          name: null,
          title: 'Temperature',
          children: [
            leaf('t2m', 'Air temperature at 2 m'),
            leaf('td', 'Dew point'),
          ],
        },
        leaf('pressure', 'Air pressure at sea level'),
        leaf('wind', 'Wind speed'),
      ],
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } as any);
    mockUseQueryGetWMSLayers.mockReturnValue([
      { name: 't2m', title: 'Air temperature at 2 m' },
      { name: 'td', title: 'Dew point' },
      { name: 'pressure', title: 'Air pressure at sea level' },
      { name: 'wind', title: 'Wind speed' },
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    ] as any);
    const onSelectLayer = vi.fn();
    render(
      <WMSLayerSelector
        layerName="wind"
        serviceUrl={serviceUrl}
        onSelectLayer={onSelectLayer}
      />,
    );

    fireEvent.mouseDown(screen.getByRole('combobox'));
    const filter = screen.getByLabelText('Filter layers');
    expect(filter).toHaveFocus();

    fireEvent.change(filter, { target: { value: 'air' } });

    expect(
      screen
        .getAllByRole('treeitem')
        .map((item) => item.querySelector('.MuiTreeItem-label')?.textContent),
    ).toEqual([
      // The service itself, and the group with a match in it, open.
      'Service',
      'Temperature',
      'Air temperature at 2 m',
      'Air pressure at sea level',
    ]);

    fireEvent.click(screen.getByText('Air temperature at 2 m'));
    expect(onSelectLayer).toHaveBeenCalledWith('t2m');
  });

  it('says so when no layer matches the filter', () => {
    mockUseQueryGetWMSLayersTree.mockReturnValue({
      name: null,
      title: 'Service',
      children: [{ name: 'wind', title: 'Wind speed', children: [] }],
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } as any);
    mockUseQueryGetWMSLayers.mockReturnValue([
      { name: 'wind', title: 'Wind speed' },
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
    ] as any);
    render(
      <WMSLayerSelector
        layerName="wind"
        serviceUrl={serviceUrl}
        onSelectLayer={vi.fn()}
      />,
    );

    fireEvent.mouseDown(screen.getByRole('combobox'));
    fireEvent.change(screen.getByLabelText('Filter layers'), {
      target: { value: 'radar' },
    });

    expect(screen.getByText('No layers match "radar".')).toBeInTheDocument();
  });
});
