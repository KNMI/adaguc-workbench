import * as React from 'react';
import { fireEvent, render, screen } from '@testing-library/react';
import { useTheme } from '@mui/material';
import { AppThemeProvider } from './appTheme';
import ColorSchemeButton from '../connectedcomponents/ColorSchemeButton';

// Reports the palette mode MUI components see, and the CSS variable the
// app's own styles read.
const ShowScheme = (): React.ReactElement => {
  const theme = useTheme();
  return <div data-testid="mode">{theme.palette.mode}</div>;
};
const surfaceVariable = (): string =>
  getComputedStyle(document.documentElement)
    .getPropertyValue('--awb-surface')
    .trim();

// jsdom has no matchMedia; this one answers for the system's dark setting -
// which the app should not follow.
const mockSystemPrefersDark = (dark: boolean): void => {
  window.matchMedia = vi.fn((query: string) => ({
    matches: query === '(prefers-color-scheme: dark)' && dark,
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }));
};

const renderApp = () =>
  render(
    <AppThemeProvider>
      <ShowScheme />
      <ColorSchemeButton />
    </AppThemeProvider>,
  );

describe('AppThemeProvider', () => {
  afterEach(() => {
    window.localStorage.clear();
  });

  it('starts classic on a first visit, even when the system prefers dark', () => {
    mockSystemPrefersDark(true);
    renderApp();

    expect(surfaceVariable()).toBe('#ffffff');
    expect(screen.getByTestId('AdagucClassicIcon')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Switch to light theme' }),
    ).toBeInTheDocument();
  });

  it('starts light when that was chosen before', () => {
    window.localStorage.setItem('awb-color-scheme', 'light');
    renderApp();

    expect(screen.getByTestId('mode')).toHaveTextContent('light');
    expect(surfaceVariable()).toBe('#fafaf9');
  });

  it('starts dark when that was chosen before', () => {
    window.localStorage.setItem('awb-color-scheme', 'dark');
    renderApp();

    expect(screen.getByTestId('mode')).toHaveTextContent('dark');
    expect(surfaceVariable()).toBe('#22282c');
  });

  it('starts classic when that was chosen before', () => {
    window.localStorage.setItem('awb-color-scheme', 'classic');
    renderApp();

    expect(screen.getByTestId('mode')).toHaveTextContent('light');
    expect(surfaceVariable()).toBe('#ffffff');
    expect(
      getComputedStyle(document.documentElement)
        .getPropertyValue('--awb-panel-texture')
        .trim(),
    ).toMatch(/^repeating-linear-gradient/);
  });

  it('steps through light, dark and classic, remembering the choice', () => {
    renderApp();

    fireEvent.click(
      screen.getByRole('button', { name: 'Switch to light theme' }),
    );
    expect(screen.getByTestId('mode')).toHaveTextContent('light');
    expect(screen.getByTestId('LightModeIcon')).toBeInTheDocument();
    expect(window.localStorage.getItem('awb-color-scheme')).toBe('light');

    fireEvent.click(
      screen.getByRole('button', { name: 'Switch to dark theme' }),
    );
    expect(screen.getByTestId('mode')).toHaveTextContent('dark');
    expect(screen.getByTestId('DarkModeIcon')).toBeInTheDocument();
    expect(window.localStorage.getItem('awb-color-scheme')).toBe('dark');

    fireEvent.click(
      screen.getByRole('button', { name: 'Switch to classic theme' }),
    );
    expect(surfaceVariable()).toBe('#ffffff');
    expect(screen.getByTestId('AdagucClassicIcon')).toBeInTheDocument();
    expect(window.localStorage.getItem('awb-color-scheme')).toBe('classic');
  });

  it("sets the empty map's checkerboard colours for each theme, light and dark ones for a dark theme", () => {
    const checker = (): string[] =>
      ['--awb-empty-map', '--awb-empty-map-alt'].map((name) =>
        getComputedStyle(document.documentElement)
          .getPropertyValue(name)
          .trim(),
      );
    window.localStorage.setItem('awb-color-scheme', 'light');
    renderApp();
    const light = checker();

    fireEvent.click(
      screen.getByRole('button', { name: 'Switch to dark theme' }),
    );
    const dark = checker();

    [light, dark].forEach(([color, alt]) => {
      expect(color).toMatch(/^#[0-9a-f]{6}$/);
      expect(alt).toMatch(/^#[0-9a-f]{6}$/);
      expect(color).not.toBe(alt);
    });
    expect(dark).not.toEqual(light);
  });
});
