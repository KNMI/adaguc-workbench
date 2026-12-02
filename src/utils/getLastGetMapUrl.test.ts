import { getWMLayerById } from '@opengeoweb/webmap';
import { getLastGetMapUrl } from './getLastGetMapUrl';

vi.mock('@opengeoweb/webmap', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@opengeoweb/webmap')>()),
  getWMLayerById: vi.fn(),
}));

const withSource = (olSource: unknown): void => {
  vi.mocked(getWMLayerById).mockReturnValue({
    olSource,
  } as unknown as ReturnType<typeof getWMLayerById>);
};

describe('getLastGetMapUrl', () => {
  it('rebuilds the last GetMap request from what the image source kept of it', () => {
    const getWMSGetMapRequestURLs = vi.fn(() => [
      { src: 'https://example.com/wms?REQUEST=GetMap&BBOX=0,0,10,10' },
      { src: 'https://example.com/wms?REQUEST=GetMap&BBOX=10,0,20,10' },
    ]);
    withSource({
      _imWrapperForOlSource: {
        _extentToLoad: [0, 0, 20, 10],
        _resolutionToLoad: 1,
        _getMapUrl: 'https://example.com/wms?',
        _layerName: 'radar',
        getWMSGetMapRequestURLs,
      },
    });

    expect(getLastGetMapUrl('layer1')).toBe(
      'https://example.com/wms?REQUEST=GetMap&BBOX=0,0,10,10',
    );
    expect(getWMSGetMapRequestURLs).toHaveBeenCalledWith(
      [0, 0, 20, 10],
      1,
      undefined,
      undefined,
      'https://example.com/wms?',
      undefined,
      'radar',
      undefined,
      undefined,
    );
  });

  it('gives undefined before the first request, or without the image source', () => {
    withSource({ _imWrapperForOlSource: { getWMSGetMapRequestURLs: vi.fn() } });
    expect(getLastGetMapUrl('layer1')).toBeUndefined();
    withSource(null);
    expect(getLastGetMapUrl('layer1')).toBeUndefined();
  });
});
