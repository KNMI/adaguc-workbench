import {
  getColorScaleRangeQueryParams,
  parseColorScaleRange,
  withColorScaleRange,
} from './colorScaleRange';

describe('parseColorScaleRange', () => {
  it('reads two numbers as they are typed', () => {
    expect(parseColorScaleRange('-5', '40')).toEqual({ min: -5, max: 40 });
    expect(parseColorScaleRange(' 0.0001 ', '2e-3')).toEqual({
      min: 0.0001,
      max: 0.002,
    });
  });

  it('gives nothing when either is not a number', () => {
    expect(parseColorScaleRange('', '40')).toBeUndefined();
    expect(parseColorScaleRange('1', 'many')).toBeUndefined();
    expect(parseColorScaleRange('1', 'Infinity')).toBeUndefined();
  });
});

describe('getColorScaleRangeQueryParams', () => {
  it('gives the COLORSCALERANGE parameter, the same object for the same range', () => {
    const queryParams = getColorScaleRangeQueryParams({ min: -5, max: 40 });

    expect(queryParams).toEqual({ COLORSCALERANGE: '-5,40' });
    expect(getColorScaleRangeQueryParams({ min: -5, max: 40 })).toBe(
      queryParams,
    );
    expect(getColorScaleRangeQueryParams({ min: 0, max: 40 })).not.toBe(
      queryParams,
    );
  });

  it('gives nothing for a layer without a range of its own', () => {
    expect(getColorScaleRangeQueryParams(undefined)).toBeUndefined();
  });
});

describe('withColorScaleRange', () => {
  it('adds the range to a url, with or without parameters of its own', () => {
    expect(
      withColorScaleRange('https://example.com/wms?LAYER=a', {
        min: 0,
        max: 10,
      }),
    ).toBe('https://example.com/wms?LAYER=a&COLORSCALERANGE=0,10');
    expect(
      withColorScaleRange('https://example.com/legend', { min: 0, max: 10 }),
    ).toBe('https://example.com/legend?COLORSCALERANGE=0,10');
  });

  it('leaves a url as it is without a range, and no url as none', () => {
    expect(withColorScaleRange('https://example.com/wms?', undefined)).toBe(
      'https://example.com/wms?',
    );
    expect(withColorScaleRange('', { min: 0, max: 10 })).toBe('');
  });
});
