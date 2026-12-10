import { getLayerQueryParams, withLayerQueryParams } from './layerQueryParams';

const styleSheet = { xml: '<Style/>', encoded: 's7MJLs_PSQEA' };

describe('getLayerQueryParams', () => {
  it("gives the parameters of a layer's colour range and stylesheet", () => {
    expect(
      getLayerQueryParams({ colorScaleRange: { min: -5, max: 40 } }),
    ).toEqual({
      COLORSCALERANGE: '-5,40',
    });
    expect(getLayerQueryParams({ styleSheet })).toEqual({
      STYLESHEET: 's7MJLs_PSQEA',
    });
    expect(
      getLayerQueryParams({ colorScaleRange: { min: 0, max: 1 }, styleSheet }),
    ).toEqual({ COLORSCALERANGE: '0,1', STYLESHEET: 's7MJLs_PSQEA' });
  });

  it('gives the same object for the same parameters', () => {
    const queryParams = getLayerQueryParams({
      colorScaleRange: { min: -5, max: 40 },
      styleSheet,
    });

    expect(
      getLayerQueryParams({
        colorScaleRange: { min: -5, max: 40 },
        styleSheet: { ...styleSheet },
      }),
    ).toBe(queryParams);
    expect(getLayerQueryParams({ styleSheet })).not.toBe(queryParams);
  });

  it('gives nothing for a layer without either', () => {
    expect(getLayerQueryParams({})).toBeUndefined();
  });
});

describe('withLayerQueryParams', () => {
  it('adds them to a url, with or without parameters of its own', () => {
    expect(
      withLayerQueryParams('https://example.com/wms?LAYER=a', {
        colorScaleRange: { min: 0, max: 10 },
        styleSheet,
      }),
    ).toBe(
      'https://example.com/wms?LAYER=a&COLORSCALERANGE=0%2C10&STYLESHEET=s7MJLs_PSQEA',
    );
    expect(
      withLayerQueryParams('https://example.com/legend', { styleSheet }),
    ).toBe('https://example.com/legend?STYLESHEET=s7MJLs_PSQEA');
  });

  it('leaves a url as it is without them, and no url as none', () => {
    expect(withLayerQueryParams('https://example.com/wms?', {})).toBe(
      'https://example.com/wms?',
    );
    expect(withLayerQueryParams('', { styleSheet })).toBe('');
  });
});
