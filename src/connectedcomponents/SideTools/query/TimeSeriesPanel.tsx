import * as React from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Button, Checkbox, FormControlLabel, TextField } from '@mui/material';
import { useTheme } from '@mui/material/styles';
import { UseQueryResult, useQueries } from '@tanstack/react-query';
import { MapLocation } from '@opengeoweb/webmap-react';
import { useAppSelector } from '../../../store/store';
import { selectors } from '../../../store/selectors';
import { AdagucLayer, ViewerState } from '../../../store/types';
import { getWMLayer } from '../../../utils/getWMLayer';
import { extractServiceErrorMessage } from '../../../utils/extractServiceErrorMessage';
import {
  DEFAULT_MAX_TIME_STEPS,
  getTimeDimensionRange,
  getTimeSeriesUrl,
  TimeRange,
} from '../../../utils/getTimeSeriesUrl';
import {
  parseTimeSeriesResponse,
  TimeSeriesResult,
} from '../../../utils/parseTimeSeriesResponse';
import { RiskProfileColorScheme } from '../../../utils/riskProfiles';
import { SERIES_DIMENSION_NAMES } from '../../../utils/seriesDimensions';
import { useDebouncedValue } from '../../../utils/useDebouncedValue';
import {
  MAX_QUERY_LIMIT_PATTERN,
  QueryLayerItem,
  RequestLink,
  SubPanelProps,
  fetchText,
  formatTimeTick,
  parseServiceResponse,
  queryPanelQueryOptions,
  reportUnexpectedErrors,
  safeUrl,
} from './queryShared';
import {
  ChartRow,
  ColorSchemeSelect,
  SeriesLegend,
  useChartColorScheme,
  useSetLayerTimeOnClick,
} from './chartShared';

const getSeriesDataKey = (seriesName: string): string => seriesName || 'value';

// recharts draws one Line (or Bar) per series, so the chart's shared `data`
// is a single array with one row per time, each series' value under its
// own key.
const buildTimeSeriesChartData = (result: TimeSeriesResult): ChartRow[] => {
  const rowByTime = new Map<string, ChartRow>();
  result.series.forEach((series) => {
    const dataKey = getSeriesDataKey(series.seriesName);
    series.points.forEach((point) => {
      const row = rowByTime.get(point.time) ?? { time: point.time };
      row[dataKey] = point.value;
      rowByTime.set(point.time, row);
    });
  });
  return Array.from(rowByTime.values()).sort((a, b) =>
    String(a.time).localeCompare(String(b.time)),
  );
};

// Several things can change the timeseries request in quick succession -
// clicking a new map point, editing the Start/End fields keystroke by
// keystroke, and especially "Follow current time", which can change it on
// every single animation/step tick. Debouncing the requests themselves
// covers all of these the same way: only the last of a rapid burst of
// changes actually reaches the server. Until then, the previous chart
// stays as it is, rather than flashing "Loading…" for a change that's
// about to be superseded anyway.
const TIMESERIES_FETCH_DEBOUNCE_MS = 400;

// adaguc-server's own maxquerylimit caps the *total* number of cells a
// request can return - for a timeseries request that's time steps
// multiplied by every wildcarded series dimension (member, percentile,
// ...), not time steps alone. Rather than only shrinking time (which
// can't help a layer that already has few time steps but many members),
// this scales every variable dimension down by the same factor, so each
// one keeps a proportional share of its original resolution.
const computeDimensionLimits = (
  layer: AdagucLayer,
  queryLimit: number,
): Record<string, number> | undefined => {
  const wmLayer = getWMLayer(layer.id);
  if (!wmLayer) {
    return undefined;
  }
  const timeDimension = wmLayer.getDimension('time');
  const variableDimensions = wmLayer
    .getDimensions()
    .filter(
      (dimension) =>
        dimension.name === 'time' || SERIES_DIMENSION_NAMES.has(dimension.name),
    )
    .map((dimension) => ({
      name: dimension.name,
      size: Math.max(1, dimension.size()),
    }));
  if (!timeDimension || variableDimensions.length === 0) {
    return undefined;
  }
  const totalCells = variableDimensions.reduce(
    (product, dimension) => product * dimension.size,
    1,
  );
  if (totalCells <= queryLimit) {
    return undefined;
  }
  const scale = (queryLimit / totalCells) ** (1 / variableDimensions.length);
  const limits: Record<string, number> = {};
  variableDimensions.forEach((dimension) => {
    limits[dimension.name] = Math.max(1, Math.floor(dimension.size * scale));
  });
  return limits;
};

// Fetches a layer's timeseries, retrying once with every variable
// dimension (time plus any wildcarded series dimension - see
// getTimeSeriesUrl) scaled down together when the server rejects the full
// request for exceeding its own maxquerylimit, rather than that just being
// a dead end. A second failure is reported as is.
const fetchTimeSeries = (
  url: string,
  layer: AdagucLayer,
  mapPinLocation: MapLocation | undefined,
  timeRangeOverride: TimeRange | undefined,
): Promise<TimeSeriesResult> =>
  reportUnexpectedErrors(async () => {
    const response = await fetchText(url);
    if (!response.ok) {
      const message = extractServiceErrorMessage(response.text);
      const limitMatch = MAX_QUERY_LIMIT_PATTERN.exec(message);
      const retryLimits = limitMatch
        ? computeDimensionLimits(layer, Number(limitMatch[1]))
        : undefined;
      const retryUrl =
        retryLimits && mapPinLocation
          ? getTimeSeriesUrl(
              layer,
              mapPinLocation,
              retryLimits,
              timeRangeOverride,
            )
          : undefined;
      if (retryUrl) {
        return parseServiceResponse(
          // Timed under the original url, whose result this then is.
          await fetchText(retryUrl, url),
          parseTimeSeriesResponse,
        );
      }
    }
    return parseServiceResponse(response, parseTimeSeriesResponse);
  });

// The legend goes into columns from this many series on (an ensemble's
// members, say), instead of one long list.
const MIN_SERIES_FOR_LEGEND_COLUMNS = 10;
const LEGEND_COLUMN_WIDTH = 150;

// At module scope, like every other prop of the chart that can be: the
// chart is only drawn anew when something it shows changes (see
// TimeSeriesChart).
const AXIS_TICK = { fontSize: 11 };
const CHART_STYLE = { cursor: 'pointer' };
type AxisDomain = [number | 'auto', number | 'auto'];
const LINE_DOMAIN: AxisDomain = ['auto', 'auto'];
// Bars stand on zero - their lengths are what is compared - with the axis
// running from there to a round number past the data.
const BARS_UP_DOMAIN: AxisDomain = [0, 'auto'];
const BARS_DOWN_DOMAIN: AxisDomain = ['auto', 0];
const getBarDomain = (rows: ChartRow[]): AxisDomain => {
  const values = rows.flatMap((row) =>
    Object.values(row).filter((value) => typeof value === 'number'),
  );
  if (values.every((value) => value >= 0)) {
    return BARS_UP_DOMAIN;
  }
  // Both below and above zero: that is within the data's own range.
  return values.every((value) => value <= 0) ? BARS_DOWN_DOMAIN : LINE_DOMAIN;
};
const formatTooltipLabel = (label: unknown): React.ReactNode =>
  typeof label === 'string' ? formatTimeTick(label) : String(label);

interface TimeSeriesChartProps {
  mapId: string;
  layerId: string;
  layerName: string;
  result: TimeSeriesResult;
  // As bars side by side per time step, instead of lines.
  isBars: boolean;
  colorScheme: RiskProfileColorScheme;
  isDarkMode: boolean;
}

// One layer's answer: its chart, and the legend below it. Memoized (below),
// and given nothing that changes with the layer's time (the legend follows
// that by itself, see SeriesLegend) - nor the layer itself, which is
// another object with every time step.
const TimeSeriesChartUnmemoized = ({
  mapId,
  layerId,
  layerName,
  result,
  isBars,
  colorScheme,
  isDarkMode,
}: TimeSeriesChartProps): React.ReactElement => {
  const theme = useTheme();
  const handleClick = useSetLayerTimeOnClick(mapId, layerId);
  // Which series' legend entry is hovered - the rest of the chart is
  // dimmed while this is set, so the hovered one stands out. This always
  // wins over any pinned selection below, but only while it lasts.
  const [hoveredSeries, setHoveredSeries] = React.useState<string | null>(null);
  // Series "pinned" by clicking their legend entry rather than just
  // hovering them - any number can be pinned at once, and each stays
  // highlighted once the mouse moves away, until its own entry is clicked
  // again to un-pin it. A pin never carries over to a new request (the
  // panel gives each its own chart): a series from a previous dataset
  // (e.g. a member number) may not exist in the new one.
  const [pinnedSeries, setPinnedSeries] = React.useState<ReadonlySet<string>>(
    () => new Set(),
  );
  const handleUnhover = React.useCallback(() => {
    setHoveredSeries(null);
  }, []);
  const handleTogglePin = React.useCallback((dataKey: string): void => {
    setPinnedSeries((previous) => {
      const next = new Set(previous);
      // Clicking an already-pinned entry un-pins just that one, rather
      // than only ever adding more pins.
      if (next.has(dataKey)) {
        next.delete(dataKey);
      } else {
        next.add(dataKey);
      }
      return next;
    });
  }, []);

  const chartData = React.useMemo(
    () => buildTimeSeriesChartData(result),
    [result],
  );
  const barDomain = React.useMemo(() => getBarDomain(chartData), [chartData]);
  // Each series' colour/display name/key, shared between the chart and the
  // legend below it.
  const legendItems = React.useMemo(() => {
    const hasMultipleSeries = result.series.length > 1;
    return result.series.map((series, index) => {
      const name = hasMultipleSeries
        ? `${result.seriesDimensionName} ${series.seriesName}`
        : (result.standardName ?? layerName);
      return {
        valueKey: getSeriesDataKey(series.seriesName),
        name,
        color: colorScheme.getColor(
          index,
          result.series.length,
          isDarkMode,
          name,
        ),
      };
    });
  }, [result, layerName, colorScheme, isDarkMode]);
  // Tooltip defaults to sorting entries by their string name, which orders
  // "10" before "100" before "25". Sort by the same (already numeric-aware)
  // order the series themselves are in.
  const itemSorter = React.useMemo(() => {
    const orderByDataKey = new Map(
      legendItems.map(({ valueKey }, index) => [valueKey, index]),
    );
    // Every Line and Bar here is given a string dataKey (see
    // getSeriesDataKey).
    return (item: { dataKey?: unknown }): number =>
      typeof item.dataKey === 'string'
        ? (orderByDataKey.get(item.dataKey) ?? 0)
        : 0;
  }, [legendItems]);
  const units = result.units ?? '';
  const formatTooltipValue = React.useCallback(
    (value: unknown, name: unknown): [React.ReactNode, React.ReactNode] => [
      typeof value === 'number' ? `${value} ${units}`.trim() : String(value),
      String(name),
    ],
    [units],
  );

  // Hovering previews a single series without losing whatever's pinned -
  // that takes over again once the mouse moves away. With nothing hovered,
  // any number of pinned series are all shown active at once.
  const activeDataKeys = React.useMemo((): ReadonlySet<string> | null => {
    if (hoveredSeries !== null) {
      return new Set([hoveredSeries]);
    }
    return pinnedSeries.size > 0 ? pinnedSeries : null;
  }, [hoveredSeries, pinnedSeries]);

  const Chart = isBars ? BarChart : LineChart;
  return (
    <>
      <ResponsiveContainer width="100%" height={220}>
        <Chart data={chartData} style={CHART_STYLE} onClick={handleClick}>
          <CartesianGrid
            stroke={theme.palette.divider}
            strokeDasharray="3 3"
            vertical={false}
          />
          <XAxis
            dataKey="time"
            tickFormatter={formatTimeTick}
            stroke={theme.palette.text.secondary}
            tick={AXIS_TICK}
            minTickGap={20}
          />
          <YAxis
            domain={isBars ? barDomain : LINE_DOMAIN}
            stroke={theme.palette.text.secondary}
            tick={AXIS_TICK}
            width={55}
            label={
              units
                ? {
                    value: units,
                    angle: -90,
                    position: 'insideLeft',
                    fontSize: 11,
                    fill: theme.palette.text.secondary,
                  }
                : undefined
            }
          />
          <Tooltip
            labelFormatter={formatTooltipLabel}
            formatter={formatTooltipValue}
            itemSorter={itemSorter}
          />
          {legendItems.map(({ valueKey, name, color }) => {
            // Dim every series other than the active (hovered or pinned)
            // ones, so those stand out against the rest.
            const isDimmed =
              activeDataKeys !== null && !activeDataKeys.has(valueKey);
            const opacity = isDimmed ? 0.15 : 1;
            return isBars ? (
              <Bar
                key={valueKey}
                dataKey={valueKey}
                name={name}
                fill={color}
                fillOpacity={opacity}
                isAnimationActive={false}
              />
            ) : (
              <Line
                key={valueKey}
                type="linear"
                dataKey={valueKey}
                name={name}
                stroke={color}
                strokeOpacity={opacity}
                strokeWidth={2}
                dot={{
                  r: 3,
                  fill: color,
                  strokeWidth: 0,
                  fillOpacity: opacity,
                }}
                isAnimationActive={false}
                connectNulls
              />
            );
          })}
        </Chart>
      </ResponsiveContainer>
      <SeriesLegend
        mapId={mapId}
        layerId={layerId}
        rows={chartData}
        items={legendItems}
        units={units}
        label="Series"
        columnWidth={
          legendItems.length >= MIN_SERIES_FOR_LEGEND_COLUMNS
            ? LEGEND_COLUMN_WIDTH
            : undefined
        }
        activeKeys={activeDataKeys}
        onHover={setHoveredSeries}
        onUnhover={handleUnhover}
        onTogglePin={handleTogglePin}
      />
    </>
  );
};
const TimeSeriesChart = React.memo(TimeSeriesChartUnmemoized);

const TimeSeriesPanel = ({
  mapId,
  isShown,
}: SubPanelProps): React.ReactElement | null => {
  // The user's own explicit start/end for the request, set via the two
  // editable fields below - undefined means "automatic" (each layer's own
  // default range, windowed to DEFAULT_MAX_TIME_STEPS - see
  // getTimeSeriesUrl). Shared across every enabled layer's chart, same as
  // mapPinLocation is, rather than tracked per layer.
  const [timeRangeOverride, setTimeRangeOverride] = React.useState<
    TimeRange | undefined
  >(undefined);
  // When checked (the "Follow current time" checkbox below), the request
  // range is instead recomputed every render, centered on the reference
  // layer's own current time value - tracking it as it's stepped or
  // animated - overriding any manual timeRangeOverride while it's on.
  // Unchecking it again freezes the fields at wherever that tracked range
  // last landed, by writing it into timeRangeOverride at that point (see
  // the checkbox's own onChange) - rather than reverting to whatever
  // timeRangeOverride held from before following was turned on.
  const [followCurrentTime, setFollowCurrentTime] = React.useState(false);
  // Every chart as bars instead of lines (the "Show as bars" checkbox below).
  const [isBars, setIsBars] = React.useState(false);
  const [colorScheme, handleColorSchemeChange] = useChartColorScheme();
  const isDarkMode = useTheme().palette.mode === 'dark';
  // Local text for the two range fields, so typing a partial/invalid date
  // doesn't immediately refetch or get clobbered by a re-render - only
  // committed (onBlur/Enter) into timeRangeOverride once both parse.
  const [startText, setStartText] = React.useState('');
  const [endText, setEndText] = React.useState('');
  // Used (via onBlur's relatedTarget) to tell "moved from Start to End" or
  // vice versa apart from "left both fields" - see handleRangeFieldBlur.
  const startFieldRef = React.useRef<HTMLInputElement>(null);
  const endFieldRef = React.useRef<HTMLInputElement>(null);

  const layers = useAppSelector((state: ViewerState): AdagucLayer[] =>
    selectors.getMapLayers(state, mapId),
  );
  const mapPinLocation = useAppSelector(
    (state: ViewerState): MapLocation | undefined =>
      state?.viewer?.maps[mapId]?.mapPinLocation,
  );
  const enabledLayers = layers.filter((layer) => layer.enabled);

  // The range shown in the two editable fields below before the user has
  // set their own override - the first enabled, time-aware layer's own
  // default range (see getTimeSeriesUrl), so the fields start out matching
  // whatever would actually be requested automatically. Deliberately not
  // memoized on anything derived from redux: getWMLayer reads a live
  // registry the webmap library populates asynchronously, outside
  // React/redux entirely, so a layer can already be enabled in redux
  // before its own live WMLayer (and dimension) exists - memoizing on a
  // redux-derived key could permanently cache that not-ready-yet
  // "undefined" from an early render, with nothing left to ever invalidate
  // it once the registry actually catches up. It's just a couple of
  // lookups, cheap enough to not need memoizing.
  const referenceLayer = enabledLayers.find(
    (layer) => !!getWMLayer(layer.id)?.getDimension('time'),
  );
  const defaultTimeDimension = referenceLayer
    ? getWMLayer(referenceLayer.id)?.getDimension('time')
    : undefined;
  const defaultTimeRange: TimeRange | undefined = defaultTimeDimension
    ? getTimeDimensionRange(defaultTimeDimension, DEFAULT_MAX_TIME_STEPS)
    : undefined;

  // The reference layer's own redux-tracked current time value - read from
  // the same layer defaultTimeDimension came from, so "follow" tracks
  // whichever layer the default range itself is based on.
  const referenceLayerCurrentValue = referenceLayer?.dimensions.find(
    (dimension) => dimension.name === 'time',
  )?.currentValue;
  // Recomputed fresh every render (same reasoning as defaultTimeRange
  // above) so this tracks the current value immediately as it's stepped
  // or animated, without needing its own effect/subscription.
  const followedTimeRange: TimeRange | undefined =
    followCurrentTime && defaultTimeDimension && referenceLayerCurrentValue
      ? getTimeDimensionRange(
          defaultTimeDimension,
          DEFAULT_MAX_TIME_STEPS,
          referenceLayerCurrentValue,
        )
      : undefined;
  // What's actually sent as the TIME override to every enabled layer's
  // request - following wins over timeRangeOverride while it's checked
  // (see followCurrentTime above for what happens once it's unchecked).
  const activeTimeRangeOverride = followCurrentTime
    ? followedTimeRange
    : timeRangeOverride;

  const effectiveTimeRange = activeTimeRangeOverride ?? defaultTimeRange;
  // A plain string, rather than effectiveTimeRange itself, drives the sync
  // effect below - effectiveTimeRange is a new object every render (see
  // above), which would otherwise re-fire that effect, and so reset
  // startText/endText, on every render including ones caused by typing in
  // the fields themselves.
  const effectiveTimeRangeKey = effectiveTimeRange
    ? `${effectiveTimeRange.start}/${effectiveTimeRange.end}`
    : '';

  // Keeps the two fields' displayed text in sync with whichever range is
  // actually in effect, whenever that changes from outside the fields
  // themselves (e.g. defaultTimeRange resolving once the registry becomes
  // ready, or shifting because the set of enabled layers changed) - but
  // not while the user is actively typing in them, since
  // effectiveTimeRangeKey only changes via timeRangeOverride once a typed
  // value is already committed.
  const resetTimeRangeFields = React.useEffectEvent(() => {
    setStartText(effectiveTimeRange?.start ?? '');
    setEndText(effectiveTimeRange?.end ?? '');
  });
  React.useEffect(() => {
    resetTimeRangeFields();
  }, [effectiveTimeRangeKey]);

  // Each layer's request as it stands right now (also what the caption
  // links to), and - debounced, see TIMESERIES_FETCH_DEBOUNCE_MS - the one
  // actually fetched. A url only changes when the request itself does:
  // getTimeSeriesUrl asks for the layer's time *range* and every series
  // value, so stepping the time slider leaves it alone (unless following).
  const urlByLayerId: Record<string, string | undefined> = {};
  enabledLayers.forEach((layer) => {
    urlByLayerId[layer.id] = mapPinLocation
      ? safeUrl(() =>
          getTimeSeriesUrl(
            layer,
            mapPinLocation,
            undefined,
            activeTimeRangeOverride,
          ),
        )
      : undefined;
  });
  const debouncedUrlByLayerId = JSON.parse(
    useDebouncedValue(
      JSON.stringify(urlByLayerId),
      TIMESERIES_FETCH_DEBOUNCE_MS,
    ),
  ) as Record<string, string | undefined>;

  const results = useQueries({
    queries: enabledLayers.map((layer) => {
      const url = debouncedUrlByLayerId[layer.id];
      return {
        queryKey: ['query-panel', 'timeSeries', url],
        queryFn: () =>
          fetchTimeSeries(
            url ?? '',
            layer,
            mapPinLocation,
            activeTimeRangeOverride,
          ),
        enabled: !!url,
        ...queryPanelQueryOptions,
      };
    }),
  });

  // What the Colours dropdown previews its schemes with: as many colours
  // as the charts below show - just the one, for a single series.
  const seriesCount = Math.max(
    0,
    ...results.map(({ data }) => data?.series.length ?? 0),
  );
  const previewNames = React.useMemo(
    () => new Array<undefined>(seriesCount).fill(undefined),
    [seriesCount],
  );

  if (!isShown) {
    return null;
  }

  // Commits the two range fields' current text into timeRangeOverride,
  // once both parse as dates - called on blur/Enter rather than on every
  // keystroke, so a partial/invalid in-progress edit doesn't immediately
  // refetch or get clobbered by the sync effect above. An invalid commit
  // (either field doesn't parse) reverts both fields back to whatever
  // range is actually in effect instead of sending a bad TIME value.
  const commitTimeRange = (): void => {
    const start = startText.trim();
    const end = endText.trim();
    if (
      !start ||
      !end ||
      Number.isNaN(Date.parse(start)) ||
      Number.isNaN(Date.parse(end))
    ) {
      setStartText(effectiveTimeRange?.start ?? '');
      setEndText(effectiveTimeRange?.end ?? '');
      return;
    }
    setTimeRangeOverride({ start, end });
  };

  // Committing on every single blur would fire too early when tabbing (or
  // clicking) from Start straight to End: Start's blur would commit using
  // End's still-stale, not-yet-edited text, and the resulting override
  // change would re-trigger the sync effect above, which would then
  // immediately overwrite whatever the user had already typed into End
  // but not yet committed. Only actually committing once focus leaves
  // both fields (not just moves between them) avoids both problems -
  // event.relatedTarget identifies where focus is going before this
  // field's own onChange-driven state updates finish propagating.
  const handleRangeFieldBlur = (
    event: React.FocusEvent<HTMLInputElement>,
  ): void => {
    const nextFocusTarget = event.relatedTarget;
    if (
      nextFocusTarget === startFieldRef.current ||
      nextFocusTarget === endFieldRef.current
    ) {
      return;
    }
    commitTimeRange();
  };

  const renderBody = (
    layer: AdagucLayer,
    query: UseQueryResult<TimeSeriesResult>,
  ): React.ReactNode => {
    if (!mapPinLocation) {
      return 'Click on the map to select a point';
    }
    if (!urlByLayerId[layer.id]) {
      return 'No time dimension for this layer';
    }
    if (query.isError) {
      return query.error.message ? (
        <span style={{ whiteSpace: 'pre-wrap' }}>
          Failed to load timeseries: {query.error.message}
        </span>
      ) : (
        'Failed to load timeseries'
      );
    }
    if (!query.data) {
      return 'Loading…';
    }
    const result = query.data;
    if (result.series.every((s) => s.points.length === 0)) {
      return 'No data for this point';
    }

    return (
      <TimeSeriesChart
        // A chart of its own for each request, see its pinned series.
        key={debouncedUrlByLayerId[layer.id]}
        mapId={mapId}
        layerId={layer.id}
        layerName={layer.name}
        result={result}
        isBars={isBars}
        colorScheme={colorScheme}
        isDarkMode={isDarkMode}
      />
    );
  };

  return (
    <>
      {/* The settings of every chart below, in a frame like theirs - named
          for assistive technology only, without a header bar. */}
      <div className="query_panel_item" role="group" aria-label="Settings">
        <div
          className="query_panel_item_body"
          style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            gap: '4px 12px',
          }}
        >
          <TextField
            label="Start"
            size="small"
            disabled={followCurrentTime}
            inputRef={startFieldRef}
            value={startText}
            onChange={(event) => setStartText(event.target.value)}
            onBlur={handleRangeFieldBlur}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                commitTimeRange();
              }
            }}
            sx={{ width: 190 }}
          />
          <TextField
            label="End"
            size="small"
            disabled={followCurrentTime}
            inputRef={endFieldRef}
            value={endText}
            onChange={(event) => setEndText(event.target.value)}
            onBlur={handleRangeFieldBlur}
            onKeyDown={(event) => {
              if (event.key === 'Enter') {
                commitTimeRange();
              }
            }}
            sx={{ width: 190 }}
          />
          {!followCurrentTime && timeRangeOverride && (
            <Button
              size="small"
              variant="text"
              onClick={() => setTimeRangeOverride(undefined)}
            >
              Auto
            </Button>
          )}
          <ColorSchemeSelect
            colorScheme={colorScheme}
            onChange={handleColorSchemeChange}
            isDarkMode={isDarkMode}
            previewNames={previewNames}
          />
          <FormControlLabel
            control={
              <Checkbox
                size="small"
                checked={followCurrentTime}
                onChange={(event) => {
                  const { checked } = event.target;
                  if (!checked && followedTimeRange) {
                    // Freezes the fields at wherever following last had
                    // them, rather than snapping back to an older manual
                    // override (or the automatic default) set before
                    // following was turned on.
                    setTimeRangeOverride(followedTimeRange);
                  }
                  setFollowCurrentTime(checked);
                }}
              />
            }
            label="Follow current time"
          />
          <FormControlLabel
            control={
              <Checkbox
                size="small"
                checked={isBars}
                onChange={(event) => {
                  setIsBars(event.target.checked);
                }}
              />
            }
            label="Show as bars"
          />
        </div>
      </div>
      {enabledLayers.map((layer, index) => {
        const query = results[index];
        return (
          <QueryLayerItem
            key={layer.id}
            layer={layer}
            subTab="TimeSeries"
            requestUrl={debouncedUrlByLayerId[layer.id]}
            caption={
              <>
                {query.data?.units && <span>({query.data.units})</span>}
                <RequestLink url={urlByLayerId[layer.id]} />
              </>
            }
          >
            {renderBody(layer, query)}
          </QueryLayerItem>
        );
      })}
    </>
  );
};

export default TimeSeriesPanel;
