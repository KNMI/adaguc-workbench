import * as React from 'react';
import { Tooltip } from '@mui/material';

// The frame's time, in the viewer's own time zone: hours and minutes - and
// the day before them when it's not today, as a forecast runs into the
// days ahead. undefined for something that isn't a time.
export const formatAnimationTime = (
  time: string,
  now: Date = new Date(),
): string | undefined => {
  const date = new Date(time);
  if (Number.isNaN(date.getTime())) {
    return undefined;
  }
  const clock = date.toLocaleTimeString('en-GB', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  });
  if (date.toDateString() === now.toDateString()) {
    return clock;
  }
  const day = date.toLocaleDateString('en-GB', {
    weekday: 'short',
    day: 'numeric',
    month: 'short',
  });
  return `${day} ${clock}`;
};

// The same time in UTC, in full - "2026-12-02 15:55 UTC" - as the data
// itself has it.
export const formatUtcTime = (time: string): string | undefined => {
  const date = new Date(time);
  if (Number.isNaN(date.getTime())) {
    return undefined;
  }
  const iso = date.toISOString();
  return `${iso.slice(0, 10)} ${iso.slice(11, 16)} UTC`;
};

// The short name of the viewer's time zone at that time - "CET", or
// "CEST" in summer - or undefined if the browser has none to give.
export const getLocalTimeZoneName = (time: string): string | undefined =>
  new Intl.DateTimeFormat('en-GB', { timeZoneName: 'short' })
    .formatToParts(new Date(time))
    .find((part) => part.type === 'timeZoneName')?.value;

// The time the animation is showing, large in the top-right corner of the
// map (placed there by ReduxMapViewComponent), saying it's local time - so
// it can be read off at a glance, as each frame comes by.
export const AnimationTimeLabel = ({
  time,
}: {
  time: string;
}): React.ReactElement | null => {
  const label = formatAnimationTime(time);
  if (!label) {
    return null;
  }
  const zoneName = getLocalTimeZoneName(time);
  return (
    // Hovering it shows the same time in UTC - following the animation, as
    // the tooltip is rendered anew with every frame.
    <Tooltip title={formatUtcTime(time)} placement="bottom-end">
      <div
        data-testid="animation-time"
        style={{
          padding: '4px 14px',
          borderRadius: 10,
          background: 'rgba(255, 255, 255, 0.85)',
          color: 'rgba(0, 0, 0, 0.8)',
          fontSize: 26,
          lineHeight: 1.3,
          // Same width for every digit: the label doesn't jitter as it ticks.
          fontVariantNumeric: 'tabular-nums',
          boxShadow: '0 1px 4px rgba(0, 0, 0, 0.15)',
          // Hoverable, for its tooltip: it only takes the map's clicks on its
          // own small area.
          cursor: 'default',
          userSelect: 'none',
          // Its corner container (see ReduxMapViewComponent) lets the map's
          // clicks through.
          pointerEvents: 'auto',
        }}
      >
        {label}
        <div
          style={{
            fontSize: 11,
            lineHeight: 1.2,
            color: 'rgba(0, 0, 0, 0.6)',
            textAlign: 'center',
            paddingBottom: 2,
          }}
        >
          {zoneName ? `local time (${zoneName})` : 'local time'}
        </div>
      </div>
    </Tooltip>
  );
};
