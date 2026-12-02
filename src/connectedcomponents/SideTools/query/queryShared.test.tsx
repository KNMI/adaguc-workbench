import * as React from 'react';
import { act, render, screen } from '@testing-library/react';
import { QueryLayerItem, fetchText } from './queryShared';
import { recordRequestDuration } from '../../../utils/requestDurations';
import { AdagucLayer } from '../../../store/types';

const layer: AdagucLayer = {
  id: 'layer-1',
  name: 'air_pressure_msl',
  serviceUrl: 'https://example.com/wms?',
  style: '',
  dimensions: [],
  enabled: true,
  opacity: 1,
};

describe('request durations', () => {
  afterEach(() => {
    vi.useRealTimers();
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    delete (globalThis as any).fetch;
  });

  it("shows how long a layer's request took, once it has", () => {
    render(
      <QueryLayerItem
        layer={layer}
        subTab="Histogram"
        requestUrl="https://example.com/histogram-1"
        caption={null}
      >
        result
      </QueryLayerItem>,
    );
    expect(screen.getByText('--- ms')).toBeInTheDocument();

    act(() => {
      recordRequestDuration('https://example.com/histogram-1', 123.4);
    });
    expect(screen.getByText('123 ms')).toBeInTheDocument();

    // Another request's timing leaves it alone.
    act(() => {
      recordRequestDuration('https://example.com/histogram-2', 5);
    });
    expect(screen.getByText('123 ms')).toBeInTheDocument();
  });

  it('times a request from sending it to having the whole response, also under the url its result is shown for', async () => {
    vi.useFakeTimers();
    globalThis.fetch = vi.fn(() =>
      Promise.resolve({
        ok: true,
        text: () =>
          new Promise((resolve) => {
            setTimeout(() => resolve('{}'), 250);
          }),
      }),
    ) as unknown as typeof fetch;
    render(
      <QueryLayerItem
        layer={layer}
        subTab="TimeSeries"
        requestUrl="https://example.com/full-range"
        caption={null}
      >
        result
      </QueryLayerItem>,
    );

    await act(async () => {
      const done = fetchText(
        'https://example.com/smaller-range',
        'https://example.com/full-range',
      );
      await vi.advanceTimersByTimeAsync(250);
      await done;
    });

    expect(screen.getByText('250 ms')).toBeInTheDocument();
  });
});
