import * as React from 'react';

// How long requests took, by request url - for showing next to their
// results, like the layer cards show their last GetMap request's. Only the
// most recent ones are kept.
const MAX_KEPT = 200;
const durations = new Map<string, number>();
const listeners = new Set<() => void>();

export const recordRequestDuration = (url: string, ms: number): void => {
  durations.delete(url);
  durations.set(url, Math.round(ms));
  if (durations.size > MAX_KEPT) {
    const oldest = durations.keys().next().value;
    if (oldest !== undefined) {
      durations.delete(oldest);
    }
  }
  listeners.forEach((listener) => listener());
};

const subscribe = (listener: () => void): (() => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

// The duration of the last request to `url`, in whole milliseconds -
// undefined until one has finished. Re-renders when a new one comes in.
export const useRequestDuration = (
  url: string | undefined,
): number | undefined =>
  React.useSyncExternalStore(subscribe, () =>
    url === undefined ? undefined : durations.get(url),
  );
