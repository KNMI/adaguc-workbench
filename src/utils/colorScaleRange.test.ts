import { parseColorScaleRange } from './colorScaleRange';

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
