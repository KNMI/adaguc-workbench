import { describeColors, getColorName } from './colorNames';

describe('getColorName', () => {
  it('calls a colour after the nearest everyday name', () => {
    expect(getColorName('#3488de')).toBe('blue');
    expect(getColorName('#1976d2')).toBe('blue');
    expect(getColorName('#b2eaff')).toBe('pale blue');
    expect(getColorName('#0b2f63')).toBe('dark blue');
    expect(getColorName('#21918c')).toBe('teal');
    expect(getColorName('#3aa655')).toBe('green');
    expect(getColorName('#fde725')).toBe('yellow');
    expect(getColorName('#f28a1e')).toBe('orange');
    expect(getColorName('#d62a23')).toBe('red');
    expect(getColorName('#7c005d')).toBe('purple');
    expect(getColorName('#616161')).toBe('grey');
  });
});

describe('describeColors', () => {
  it('names a single colour', () => {
    expect(describeColors(['#3488de'])).toBe('Blue');
  });

  it('names a few colours in order', () => {
    expect(describeColors(['#3aa655', '#f6d32d', '#f28a1e', '#d62a23'])).toBe(
      'Green, yellow, orange, red',
    );
  });

  it('says neighbours of the same name once', () => {
    expect(describeColors(['#fde725', '#f6d32d', '#d62a23'])).toBe(
      'Yellow, red',
    );
  });

  it('names some of many colours, from the first to the last', () => {
    expect(
      describeColors([
        '#3488de',
        '#9f2b06',
        '#51cba2',
        '#783fa4',
        '#f1a529',
        '#20615b',
        '#c96791',
        '#86881e',
        '#c0abfe',
      ]),
    ).toBe('Blue, mint, amber, rose, lavender');
  });

  it('has nothing to say of no colours', () => {
    expect(describeColors([])).toBe('');
  });
});
