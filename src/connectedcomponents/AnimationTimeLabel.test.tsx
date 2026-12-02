import * as React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import {
  AnimationTimeLabel,
  formatAnimationTime,
  formatUtcTime,
} from './AnimationTimeLabel';

// Built from local parts, so these hold in whatever time zone they run.
const local = (day: number, hours: number, minutes: number): Date =>
  new Date(2026, 11, day, hours, minutes);

describe('formatAnimationTime', () => {
  const now = local(2 /* Wednesday */, 16, 30);

  it('gives hours and minutes, in local time, for today', () => {
    expect(formatAnimationTime(local(2, 16, 10).toISOString(), now)).toBe(
      '16:10',
    );
    expect(formatAnimationTime(local(2, 7, 5).toISOString(), now)).toBe(
      '07:05',
    );
  });

  it('puts the day in front for any other day', () => {
    expect(formatAnimationTime(local(3, 6, 0).toISOString(), now)).toBe(
      'Thu 3 Dec 06:00',
    );
    expect(formatAnimationTime(local(1, 23, 50).toISOString(), now)).toBe(
      'Tue 1 Dec 23:50',
    );
  });

  it('has nothing to show for something that is not a time', () => {
    expect(formatAnimationTime('current', now)).toBeUndefined();
  });
});

describe('AnimationTimeLabel', () => {
  it('shows the time, and nothing for a non-time', () => {
    const { rerender } = render(
      <AnimationTimeLabel time={new Date().toISOString()} />,
    );
    expect(screen.getByTestId('animation-time').textContent).toMatch(
      /^\d\d:\d\dlocal time( \(.+\))?$/,
    );
    expect(screen.getByText(/^local time/)).toBeInTheDocument();

    rerender(<AnimationTimeLabel time="current" />);
    expect(screen.queryByTestId('animation-time')).not.toBeInTheDocument();
  });

  it('shows the time in UTC when hovered, following the animation', async () => {
    const { rerender } = render(
      <AnimationTimeLabel time="2026-12-02T15:55:00Z" />,
    );

    fireEvent.mouseOver(screen.getByTestId('animation-time'));
    expect(await screen.findByRole('tooltip')).toHaveTextContent(
      '2026-12-02 15:55 UTC',
    );

    rerender(<AnimationTimeLabel time="2026-12-02T16:00:00Z" />);
    expect(screen.getByRole('tooltip')).toHaveTextContent(
      '2026-12-02 16:00 UTC',
    );
  });
});

describe('formatUtcTime', () => {
  it('gives the date and time in UTC, whatever the local zone', () => {
    expect(formatUtcTime('2026-12-02T15:55:00Z')).toBe('2026-12-02 15:55 UTC');
    expect(formatUtcTime('2026-12-02T23:30:00+01:00')).toBe(
      '2026-12-02 22:30 UTC',
    );
    expect(formatUtcTime('latest')).toBeUndefined();
  });
});
