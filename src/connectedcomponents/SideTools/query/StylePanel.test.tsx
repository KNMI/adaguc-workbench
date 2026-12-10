import * as React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { Provider } from 'react-redux';
import { getWMLayerById } from '@opengeoweb/webmap';
import { createAppStore } from '../../../store/store';
import { AdagucLayer } from '../../../store/types';
import { emptyMap } from '../../../testUtils/renderWithStore';
import { DEFAULT_STYLESHEET, LayerStyleSheet } from '../../../utils/styleSheet';
import { decodeStyleSheet } from '../../../testUtils/decodeStyleSheet';
import StylePanel from './StylePanel';

vi.mock('@opengeoweb/webmap', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@opengeoweb/webmap')>()),
  getWMLayerById: vi.fn(),
  getLegendGraphicURLForLayer: () =>
    'https://example.com/wms?REQUEST=GetLegendGraphic&LAYER=temperature',
}));

const mapId = 'map1';
const layer = (overrides: Partial<AdagucLayer> = {}): AdagucLayer => ({
  id: 'layer-1',
  name: 'temperature',
  serviceUrl: 'https://example.com/wms?',
  style: 'style_temperature',
  dimensions: [],
  enabled: true,
  opacity: 1,
  ...overrides,
});

const renderPanel = (layers: AdagucLayer[]) => {
  const store = createAppStore({
    viewer: {
      services: {},
      baseLayers: [],
      maps: { [mapId]: emptyMap({ layers }) },
    },
  });
  const panel = (isShown: boolean) => (
    <Provider store={store}>
      <StylePanel mapId={mapId} isShown={isShown} />
    </Provider>
  );
  const { rerender, unmount } = render(panel(true));
  return {
    store,
    showPanel: (isShown: boolean) => {
      rerender(panel(isShown));
    },
    // As when another tab of the tool panel takes its place.
    remount: () => {
      unmount();
      render(panel(true));
    },
    styleSheetInStore: (): LayerStyleSheet | undefined =>
      store.getState().viewer.maps[mapId].layers[0].styleSheet,
  };
};

const editor = (): HTMLElement =>
  screen.getByRole('textbox', { name: 'STYLESHEET for temperature' });
const type = (text: string): void => {
  fireEvent.change(editor(), { target: { value: text } });
};

const MY_STYLE = '<Style name="mine"><Min>0</Min><Max>10</Max></Style>';

describe('StylePanel', () => {
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeEach(() => {
    vi.mocked(getWMLayerById).mockReturnValue(
      {} as unknown as ReturnType<typeof getWMLayerById>,
    );
    fetchMock = vi.fn(() =>
      Promise.resolve(
        new Response('png', { headers: { 'Content-Type': 'image/png' } }),
      ),
    );
    vi.stubGlobal('fetch', fetchMock);
  });

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('starts from the default stylesheet', () => {
    renderPanel([layer()]);

    expect((editor() as HTMLTextAreaElement).value).toBe(DEFAULT_STYLESHEET);
    expect(DEFAULT_STYLESHEET).toContain('<Legend>bluewhitered</Legend>');
    expect(
      screen.getByText("The map is drawn with the layer's own style."),
    ).toBeInTheDocument();
  });

  it('checks the stylesheet with the server, then draws the layer with it', async () => {
    const { styleSheetInStore } = renderPanel([layer()]);

    type(MY_STYLE);
    fireEvent.click(screen.getByRole('button', { name: 'Apply' }));

    expect(
      await screen.findByText(
        'Applied: the map is drawn with this stylesheet.',
      ),
    ).toBeInTheDocument();
    // Asked for the legend with it - compressed.
    const checked = new URL(String(fetchMock.mock.calls[0][0]));
    expect(checked.searchParams.get('REQUEST')).toBe('GetLegendGraphic');
    expect(
      await decodeStyleSheet(checked.searchParams.get('STYLESHEET') ?? ''),
    ).toBe(MY_STYLE);
    // And the layer has it.
    expect(styleSheetInStore()?.xml).toBe(MY_STYLE);
    expect(await decodeStyleSheet(styleSheetInStore()?.encoded ?? '')).toBe(
      MY_STYLE,
    );
    // Its legend, as the server draws it with the stylesheet.
    const legend = new URL(
      screen
        .getByAltText('Legend of temperature with this stylesheet')
        .getAttribute('src') ?? '',
    );
    expect(legend.searchParams.get('REQUEST')).toBe('GetLegendGraphic');
    expect(legend.searchParams.get('STYLESHEET')).toBe(
      styleSheetInStore()?.encoded,
    );
    expect(
      screen.getByText(/^Sent compressed, adding 0\.\d kB to each request/),
    ).toBeInTheDocument();
  });

  it('applies with Ctrl+Enter too', async () => {
    const { styleSheetInStore } = renderPanel([layer()]);

    type(MY_STYLE);
    fireEvent.keyDown(editor(), { key: 'Enter', ctrlKey: true });

    await screen.findByText('Applied: the map is drawn with this stylesheet.');
    expect(styleSheetInStore()?.xml).toBe(MY_STYLE);
  });

  it("shows the server's reason for a stylesheet it refuses, and leaves the layer as it was", async () => {
    fetchMock.mockResolvedValue(
      new Response(
        'STYLESHEET: [Layer] is not allowed in [Style]\nADAGUC Server: Invalid STYLESHEET',
        { status: 422, headers: { 'Content-Type': 'text/plain' } },
      ),
    );
    const { styleSheetInStore } = renderPanel([layer()]);

    type('<Style><Layer/></Style>');
    fireEvent.click(screen.getByRole('button', { name: 'Apply' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'STYLESHEET: [Layer] is not allowed in [Style]',
    );
    expect(styleSheetInStore()).toBeUndefined();

    // Until it is edited again.
    type(MY_STYLE);
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('refuses a stylesheet larger than the server takes, without asking it', () => {
    renderPanel([layer()]);

    type(`<Style name="big">${' '.repeat(70000)}</Style>`);
    fireEvent.click(screen.getByRole('button', { name: 'Apply' }));

    expect(screen.getByRole('alert')).toHaveTextContent(
      'adaguc-server takes at most 64.0 kB',
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('says so when the applied stylesheet has been edited since', () => {
    renderPanel([layer({ styleSheet: { xml: MY_STYLE, encoded: 'x' } })]);

    expect((editor() as HTMLTextAreaElement).value).toBe(MY_STYLE);
    expect(
      screen.getByText('Applied: the map is drawn with this stylesheet.'),
    ).toBeInTheDocument();

    type(MY_STYLE.replace('10', '20'));
    expect(
      screen.getByText('Changed since it was applied.'),
    ).toBeInTheDocument();
  });

  it('takes the layer back to its own style, and the editor with it, when Reset is clicked', () => {
    const { styleSheetInStore } = renderPanel([
      layer({ styleSheet: { xml: MY_STYLE, encoded: 'x' } }),
    ]);

    fireEvent.click(screen.getByRole('button', { name: 'Reset' }));

    expect(styleSheetInStore()).toBeUndefined();
    expect((editor() as HTMLTextAreaElement).value).toBe(DEFAULT_STYLESHEET);
  });

  it('keeps what is written while another subtab is shown', () => {
    const { showPanel } = renderPanel([layer()]);

    type(MY_STYLE);
    showPanel(false);
    expect(screen.queryByRole('textbox')).not.toBeInTheDocument();
    showPanel(true);

    expect((editor() as HTMLTextAreaElement).value).toBe(MY_STYLE);
  });

  it('keeps what is written, and what was applied, while another tab is shown', async () => {
    const { remount, store } = renderPanel([layer()]);

    type(MY_STYLE);
    fireEvent.click(screen.getByRole('button', { name: 'Apply' }));
    await screen.findByText('Applied: the map is drawn with this stylesheet.');
    type(MY_STYLE.replace('10', '20'));
    remount();

    expect((editor() as HTMLTextAreaElement).value).toBe(
      MY_STYLE.replace('10', '20'),
    );
    expect(store.getState().viewer.maps[mapId].layers[0].styleSheetDraft).toBe(
      MY_STYLE.replace('10', '20'),
    );
    expect(
      screen.getByText('Changed since it was applied.'),
    ).toBeInTheDocument();
    expect(
      screen.getByAltText('Legend of temperature with this stylesheet'),
    ).toBeInTheDocument();
  });
});
