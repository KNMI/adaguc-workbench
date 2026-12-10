import * as React from 'react';
import { MenuItem, TextField, Typography } from '@mui/material';
import { useStore } from 'react-redux';
import { actions, useAppDispatch, useAppSelector } from '../../../store/store';
import { selectors } from '../../../store/selectors';
import { ViewerState } from '../../../store/types';
import { describeColors } from '../../../utils/colorNames';
import { getWMLayer } from '../../../utils/getWMLayer';
import {
  findRiskProfileColorScheme,
  readStoredColorScheme,
  storeColorScheme,
} from '../../../utils/riskProfileColorChoice';
import {
  DEFAULT_RISK_PROFILE_COLOR_SCHEME,
  RISK_PROFILE_COLOR_SCHEMES,
  RiskProfileColorScheme,
} from '../../../utils/riskProfiles';
import { formatTimeTick } from './queryShared';

// What the query panel's charts over time have in common: their colours,
// their legend, and how they follow and set the layer's time.

// One time step of a chart: its `time`, and each series' value under its
// own key.
export type ChartRow = Record<string, number | string>;

export const SeriesSwatch = ({
  color,
}: {
  color: string;
}): React.ReactElement => (
  <span
    style={{
      width: 10,
      height: 10,
      borderRadius: 2,
      flexShrink: 0,
      backgroundColor: color,
    }}
  />
);

const isSameTime = (a: string, b: string | undefined): boolean =>
  !!b && Date.parse(a) === Date.parse(b);

// The chart's row for the layer's current time, if it's in view. Read from
// the store by the few components that show it (a legend's values, a line
// in the chart), so that stepping or animating the time draws only those
// anew - not the chart itself, which takes long enough to make an animation
// stutter if done for each of its frames.
export const useCurrentRow = (
  mapId: string,
  layerId: string,
  rows: ChartRow[],
): ChartRow | undefined => {
  const currentTime = useAppSelector(
    (state: ViewerState) =>
      selectors
        .getMapLayers(state, mapId)
        .find(({ id }) => id === layerId)
        ?.dimensions.find((dimension) => dimension.name === 'time')
        ?.currentValue,
  );
  return rows.find((row) => isSameTime(String(row.time), currentTime));
};

// For a chart's onClick: sets the layer to the time clicked. The same
// function from one render to the next, whatever the layer's time is by
// then (see useCurrentRow).
export const useSetLayerTimeOnClick = (
  mapId: string,
  layerId: string,
): ((chartState: { activeLabel?: unknown } | undefined) => void) => {
  const dispatch = useAppDispatch();
  const store = useStore<ViewerState>();
  return React.useCallback(
    (chartState) => {
      const time = chartState?.activeLabel;
      const layerIndex = selectors
        .getMapLayers(store.getState(), mapId)
        .findIndex(({ id }) => id === layerId);
      if (typeof time !== 'string' || layerIndex === -1) {
        return;
      }
      // Snapped to the dimension's own value, as the time slider would set.
      const timeDimension = getWMLayer(layerId)?.getDimension('time');
      dispatch(
        actions.changeLayerDimension({
          mapId,
          layerIndex,
          dimensionName: 'time',
          dimensionValue: timeDimension
            ? timeDimension.getClosestValue(time, true)
            : time,
        }),
      );
    },
    [dispatch, store, mapId, layerId],
  );
};

export interface SeriesLegendItem {
  // The key of its values in the chart's rows.
  valueKey: string;
  name: string;
  color: string;
  // Listed all the same, but fainter - with why in `title`.
  isFaint?: boolean;
  title?: string;
}

interface SeriesLegendProps {
  mapId: string;
  layerId: string;
  rows: ChartRow[];
  // From the top down.
  items: SeriesLegendItem[];
  units: string;
  // What the list is one of, for assistive technology.
  label: string;
  // Said below the list.
  caption?: React.ReactNode;
  // In columns this wide (px) instead of one below the other, for a chart
  // with many series.
  columnWidth?: number;
  // For a chart whose series can be picked out from its legend: the ones
  // picked out (null for none - the others are dimmed while there are any),
  // and what hovering and clicking an entry do.
  activeKeys?: ReadonlySet<string> | null;
  onHover?: (valueKey: string) => void;
  onUnhover?: () => void;
  onTogglePin?: (valueKey: string) => void;
}

// Kept whole when the list goes into columns.
const ITEM_STYLE: React.CSSProperties = { breakInside: 'avoid' };
const ENTRY_STYLE: React.CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 6,
  width: '100%',
  lineHeight: 1.6,
  textAlign: 'left',
};
const ENTRY_BUTTON_STYLE: React.CSSProperties = {
  ...ENTRY_STYLE,
  cursor: 'pointer',
  fontFamily: 'inherit',
  fontSize: 'inherit',
  color: 'inherit',
  background: 'none',
  border: 'none',
  padding: 0,
};

// A chart's series, each next to a swatch of its colour and with its value
// at the layer's current time - always there, below the chart.
export const SeriesLegend = ({
  mapId,
  layerId,
  rows,
  items,
  units,
  label,
  caption,
  columnWidth,
  activeKeys = null,
  onHover,
  onUnhover,
  onTogglePin,
}: SeriesLegendProps): React.ReactElement => {
  const currentRow = useCurrentRow(mapId, layerId, rows);
  return (
    <div style={{ padding: '4px 4px 0' }}>
      {currentRow && (
        <Typography variant="caption" color="text.secondary" component="div">
          At {formatTimeTick(String(currentRow.time))}
        </Typography>
      )}
      <ul
        aria-label={label}
        style={{
          margin: 0,
          padding: 0,
          listStyle: 'none',
          columnWidth,
          columnGap: 16,
        }}
      >
        {items.map(({ valueKey, name, color, isFaint, title }) => {
          const isActive = activeKeys?.has(valueKey) ?? false;
          const isDimmed = activeKeys !== null && !isActive;
          const value = currentRow?.[valueKey];
          const entry = (
            <>
              <SeriesSwatch color={color} />
              <span style={{ flex: 1 }}>{name}</span>
              {value !== undefined && (
                <>
                  {/* Not shown between the two, but read out: "member 1 5 K". */}{' '}
                  <span style={{ fontVariantNumeric: 'tabular-nums' }}>
                    {`${value} ${units}`.trim()}
                  </span>
                </>
              )}
            </>
          );
          let opacity = 1;
          if (isDimmed) {
            opacity = 0.4;
          } else if (isFaint) {
            opacity = 0.6;
          }
          // Bold for one picked out, fainter for the others meanwhile.
          const emphasis = { opacity, fontWeight: isActive ? 700 : 400 };
          return (
            <li key={valueKey} title={title} style={ITEM_STYLE}>
              {onTogglePin ? (
                <button
                  type="button"
                  onMouseEnter={() => onHover?.(valueKey)}
                  onMouseLeave={onUnhover}
                  onClick={() => {
                    onTogglePin(valueKey);
                  }}
                  style={{ ...ENTRY_BUTTON_STYLE, ...emphasis }}
                >
                  {entry}
                </button>
              ) : (
                <div style={{ ...ENTRY_STYLE, ...emphasis }}>{entry}</div>
              )}
            </li>
          );
        })}
      </ul>
      {caption && (
        <Typography variant="caption" color="text.secondary" component="div">
          {caption}
        </Typography>
      )}
    </div>
  );
};

// The charts' colour scheme, and what picking another does. One choice for
// all of them: the one picked from a "Colours" dropdown (see
// ColorSchemeSelect) or brought by a permalink - both in the store - or
// else the one this browser remembers (see utils/riskProfileColorChoice).
export const useChartColorScheme = (): [
  RiskProfileColorScheme,
  (scheme: RiskProfileColorScheme) => void,
] => {
  const dispatch = useAppDispatch();
  const pickedColorSchemeId = useAppSelector(
    (state: ViewerState): string | undefined =>
      state?.viewer?.riskProfileColors,
  );
  const [storedColorScheme] = React.useState(readStoredColorScheme);
  const handleChange = React.useCallback(
    (scheme: RiskProfileColorScheme): void => {
      // Remembered by this browser - which a scheme from a permalink isn't.
      storeColorScheme(scheme);
      dispatch(actions.setRiskProfileColors({ schemeId: scheme.id }));
    },
    [dispatch],
  );
  return [
    findRiskProfileColorScheme(pickedColorSchemeId) ?? storedColorScheme,
    handleChange,
  ];
};

// What a scheme's preview shows while there is no chart to go by, and the
// most swatches it has room for.
const DEFAULT_PREVIEW_NAMES: ReadonlyArray<string | undefined> = [
  undefined,
  undefined,
  undefined,
  undefined,
  undefined,
];
const MAX_PREVIEW_SWATCHES = 10;

// The colours a scheme gives the series named (in the order they are
// coloured in): all of them, or - beyond what there is room for - a
// selection from the first to the last.
export const getColorSchemePreview = (
  scheme: RiskProfileColorScheme,
  names: ReadonlyArray<string | undefined>,
  isDarkMode: boolean,
): string[] => {
  const count = names.length;
  const shown = Math.min(count, MAX_PREVIEW_SWATCHES);
  return Array.from({ length: shown }, (_, position) => {
    const index =
      shown < count
        ? Math.round((position * (count - 1)) / (shown - 1))
        : position;
    return scheme.getColor(index, count, isDarkMode, names[index]);
  });
};

interface ColorSchemeSelectProps {
  colorScheme: RiskProfileColorScheme;
  onChange: (scheme: RiskProfileColorScheme) => void;
  isDarkMode: boolean;
  // The series of the chart the colours are for, in the order they are
  // coloured in (by name, for a scheme that goes by it; undefined where
  // that doesn't matter): each scheme is previewed with just the colours
  // it gives these - a single one for a chart with one series. Left out or
  // empty while there is no chart yet.
  previewNames?: ReadonlyArray<string | undefined>;
}

// The "Colours" dropdown: the colour schemes on offer, each shown as - and
// named after - the colours it gives the chart's series.
const ColorSchemeSelectUnmemoized = ({
  colorScheme,
  onChange,
  isDarkMode,
  previewNames,
}: ColorSchemeSelectProps): React.ReactElement => (
  <TextField
    select
    size="small"
    label="Colours"
    value={colorScheme.id}
    onChange={(event) => {
      onChange(
        findRiskProfileColorScheme(event.target.value) ??
          DEFAULT_RISK_PROFILE_COLOR_SCHEME,
      );
    }}
    sx={{ minWidth: 220 }}
  >
    {RISK_PROFILE_COLOR_SCHEMES.map((scheme) => {
      const colors = getColorSchemePreview(
        scheme,
        previewNames?.length ? previewNames : DEFAULT_PREVIEW_NAMES,
        isDarkMode,
      );
      return (
        <MenuItem key={scheme.id} value={scheme.id}>
          {/* What it looks like, for this chart's series: their colours,
              and - in place of a title - what those are called. The
              scheme's own name is there on hovering it. */}
          <span
            title={scheme.label}
            style={{ display: 'flex', alignItems: 'center', gap: 8 }}
          >
            <span
              aria-hidden
              data-testid={`colour-preview-${scheme.id}`}
              style={{ display: 'flex', gap: 1 }}
            >
              {colors.map((color, index) => (
                <SeriesSwatch key={index} color={color} />
              ))}
            </span>
            {describeColors(colors)}
          </span>
        </MenuItem>
      );
    })}
  </TextField>
);
export const ColorSchemeSelect = React.memo(ColorSchemeSelectUnmemoized);
