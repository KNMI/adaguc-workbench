import { getWMLayerById } from '@opengeoweb/webmap';
import {
  DimensionValuesLike,
  dimensionsOverlap,
  findOverlappingDimensions,
} from './dimensionOverlap';

vi.mock('@opengeoweb/webmap', async (importOriginal) => ({
  ...(await importOriginal<typeof import('@opengeoweb/webmap')>()),
  getWMLayerById: vi.fn(),
}));

const dimension = (name: string, values: string[]): DimensionValuesLike => ({
  name,
  size: () => values.length,
  getValueForIndex: (index: number) => values[index],
});

describe('dimensionsOverlap', () => {
  it('compares times by range, whatever steps each has within it', () => {
    const radar = dimension('time', [
      '2026-12-02T10:00:00Z',
      '2026-12-02T10:05:00Z',
      '2026-12-02T12:00:00Z',
    ]);
    const hourly = dimension('time', [
      '2026-12-02T11:00:00Z',
      '2026-12-02T14:00:00Z',
    ]);
    const tomorrow = dimension('time', [
      '2026-12-03T00:00:00Z',
      '2026-12-03T06:00:00Z',
    ]);

    expect(dimensionsOverlap(radar, hourly)).toBe(true);
    expect(dimensionsOverlap(hourly, radar)).toBe(true);
    expect(dimensionsOverlap(radar, tomorrow)).toBe(false);
  });

  it('compares numbers by range, also when they run downwards', () => {
    const pressure = dimension('elevation', ['1000', '850', '500']);
    const lower = dimension('elevation', ['925', '700']);
    const upper = dimension('elevation', ['300', '100']);

    expect(dimensionsOverlap(pressure, lower)).toBe(true);
    expect(dimensionsOverlap(pressure, upper)).toBe(false);
  });

  it('compares anything else by the values themselves', () => {
    const members = dimension('member', ['ctrl', 'm1', 'm2']);

    expect(dimensionsOverlap(members, dimension('member', ['m2', 'm3']))).toBe(
      true,
    );
    expect(dimensionsOverlap(members, dimension('member', ['m3']))).toBe(false);
    // A number on one side, a name on the other: nothing in common.
    expect(dimensionsOverlap(members, dimension('member', ['1', '2']))).toBe(
      false,
    );
  });

  it('finds no overlap with a dimension without values', () => {
    expect(
      dimensionsOverlap(
        dimension('time', []),
        dimension('time', ['2026-12-02T10:00:00Z']),
      ),
    ).toBe(false);
  });
});

describe('findOverlappingDimensions', () => {
  it('lists, per dimension of the layer, the other layers it overlaps', () => {
    const layers: Record<string, DimensionValuesLike[]> = {
      new: [
        dimension('time', ['2026-12-02T10:00:00Z', '2026-12-02T12:00:00Z']),
        dimension('elevation', ['850', '500']),
      ],
      radar: [
        dimension('time', ['2026-12-02T11:00:00Z', '2026-12-02T11:55:00Z']),
      ],
      model: [
        dimension('time', ['2026-12-02T00:00:00Z', '2026-12-03T00:00:00Z']),
        dimension('elevation', ['200', '100']),
      ],
      yesterday: [
        dimension('time', ['2026-12-01T00:00:00Z', '2026-12-01T06:00:00Z']),
      ],
    };
    vi.mocked(getWMLayerById).mockImplementation(
      (id: string) =>
        ({ dimensions: layers[id] }) as unknown as ReturnType<
          typeof getWMLayerById
        >,
    );

    expect(
      findOverlappingDimensions('new', ['new', 'radar', 'model', 'yesterday']),
    ).toEqual({ time: ['radar', 'model'] });
  });
});
