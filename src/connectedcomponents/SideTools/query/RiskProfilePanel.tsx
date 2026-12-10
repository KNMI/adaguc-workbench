import * as React from 'react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Checkbox, FormControlLabel, Paper } from '@mui/material';
import { useTheme } from '@mui/material/styles';
import { UseQueryResult, useQueries } from '@tanstack/react-query';
import { MapLocation } from '@opengeoweb/webmap-react';
import { actions, useAppDispatch, useAppSelector } from '../../../store/store';
import { selectors } from '../../../store/selectors';
import { AdagucLayer, ViewerState } from '../../../store/types';
import { extractServiceErrorMessage } from '../../../utils/extractServiceErrorMessage';
import {
  getRiskProfileUrl,
  hasRiskProfiles,
} from '../../../utils/getRiskProfileUrl';
import {
  parseTimeSeriesResponse,
  TimeSeriesResult,
} from '../../../utils/parseTimeSeriesResponse';
import {
  DEFAULT_QUERY_LIMIT,
  RISK_PROFILE_DIMENSION_NAMES,
  RiskProfileColorScheme,
  RiskProfileBand,
  RiskProfileChart,
  buildRiskProfileChart,
} from '../../../utils/riskProfiles';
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
  ColorSchemeSelect,
  SeriesLegend,
  SeriesSwatch,
  useChartColorScheme,
  useCurrentRow,
  useSetLayerTimeOnClick,
} from './chartShared';

// The request follows the layer's time (see getRiskProfileTimeRange), which
// an animation changes with every frame - only the last of a burst of
// changes is fetched, the chart staying as it is until then.
const RISK_PROFILE_FETCH_DEBOUNCE_MS = 400;

// How many time steps the chart can show as bars with air between them.
const MAX_BARS_WITH_GAPS = 60;

const parseRiskProfiles = (json: unknown): TimeSeriesResult | undefined =>
  parseTimeSeriesResponse(json, RISK_PROFILE_DIMENSION_NAMES);

// Fetches a layer's risk profiles. A server that allows fewer values in one
// request than assumed (see DEFAULT_QUERY_LIMIT) says how many when it
// refuses: the request is then made once more, for a shorter period that
// fits.
const fetchRiskProfiles = (
  url: string,
  layer: AdagucLayer,
  mapPinLocation: MapLocation | undefined,
): Promise<TimeSeriesResult> =>
  reportUnexpectedErrors(async () => {
    const response = await fetchText(url);
    if (!response.ok && mapPinLocation) {
      const limit = Number(
        MAX_QUERY_LIMIT_PATTERN.exec(
          extractServiceErrorMessage(response.text),
        )?.[1],
      );
      const retryUrl =
        limit > 0 && limit !== DEFAULT_QUERY_LIMIT
          ? getRiskProfileUrl(layer, mapPinLocation, limit)
          : undefined;
      if (retryUrl) {
        return parseServiceResponse(
          // Timed under the original url, whose result this then is.
          await fetchText(retryUrl, url),
          parseRiskProfiles,
        );
      }
    }
    return parseServiceResponse(response, parseRiskProfiles);
  });

interface RiskProfileTooltipProps {
  chart: RiskProfileChart;
  colorOf: (band: RiskProfileBand) => string;
  units: string;
  // Given by recharts: whether a time is hovered, and which.
  active?: boolean;
  label?: string | number;
}

// What the chart shows at the hovered time: every profile above 0 with its
// own probability (not its band's height), the top band first - in the
// panel's text colour, next to a swatch of the band's. At module scope, so
// it keeps its identity from one render to the next.
const RiskProfileTooltip = ({
  chart,
  colorOf,
  units,
  active,
  label,
}: RiskProfileTooltipProps): React.ReactElement | null => {
  const row = active
    ? chart.rows.find(({ time }) => time === label)
    : undefined;
  if (!row) {
    return null;
  }
  const bands = [...chart.bands]
    .reverse()
    .filter((band) => Number(row[band.valueKey]) > 0);
  return (
    <Paper
      variant="outlined"
      data-testid="risk-profile-tooltip"
      sx={{ px: 1, py: 0.5, fontSize: 11, lineHeight: 1.6 }}
    >
      <div style={{ fontWeight: 600 }}>{formatTimeTick(String(row.time))}</div>
      {bands.length === 0 && <div>{`0 ${units}`.trim()}</div>}
      {bands.map((band) => (
        <div
          key={band.name}
          style={{ display: 'flex', alignItems: 'center', gap: 6 }}
        >
          <SeriesSwatch color={colorOf(band)} />
          <span style={{ flex: 1 }}>{band.name}</span>
          <span style={{ fontVariantNumeric: 'tabular-nums', paddingLeft: 8 }}>
            {`${row[band.valueKey]} ${units}`.trim()}
          </span>
        </div>
      ))}
    </Paper>
  );
};

interface RiskProfileControlsProps {
  colorScheme: RiskProfileColorScheme;
  onColorSchemeChange: (scheme: RiskProfileColorScheme) => void;
  isDarkMode: boolean;
  // The profiles' names, in the order they are coloured in.
  previewNames: readonly string[];
  // Whether the profiles contain each other (see RiskProfileChart.isNested)
  // - left out where there is nothing to stack.
  isNested?: boolean;
  onNestedChange: (isNested: boolean) => void;
}

// A chart's controls, in one row above it: its colours, and how its
// profiles are stacked. Memoized (below): nothing of it changes with the
// layer's time.
const RiskProfileControlsUnmemoized = ({
  colorScheme,
  onColorSchemeChange,
  isDarkMode,
  previewNames,
  isNested,
  onNestedChange,
}: RiskProfileControlsProps): React.ReactElement => (
  <div
    style={{
      display: 'flex',
      flexWrap: 'wrap',
      alignItems: 'center',
      gap: '4px 12px',
      padding: '4px 4px 8px',
    }}
  >
    <ColorSchemeSelect
      colorScheme={colorScheme}
      onChange={onColorSchemeChange}
      isDarkMode={isDarkMode}
      previewNames={previewNames}
    />
    {isNested !== undefined && (
      <FormControlLabel
        sx={{ mr: 0 }}
        slotProps={{ typography: { variant: 'body2' } }}
        control={
          <Checkbox
            size="small"
            checked={isNested}
            onChange={(event) => {
              onNestedChange(event.target.checked);
            }}
          />
        }
        label="Profiles contain each other"
      />
    )}
  </div>
);
const RiskProfileControls = React.memo(RiskProfileControlsUnmemoized);

interface RiskProfileLegendProps {
  mapId: string;
  layerId: string;
  chart: RiskProfileChart;
  colorOf: (band: RiskProfileBand) => string;
  units: string;
}

// The chart's bands from the top of the stack down, each with its profile's
// probability at the layer's current time - and how they are stacked (see
// RiskProfileControls for the checkbox to stack them the other way).
const RiskProfileLegend = ({
  mapId,
  layerId,
  chart,
  colorOf,
  units,
}: RiskProfileLegendProps): React.ReactElement => {
  const { bands, isNested } = chart;
  const items = React.useMemo(
    () =>
      [...bands].reverse().map((band) => ({
        valueKey: band.valueKey,
        name: band.name,
        color: colorOf(band),
        // Nothing of it in the chart.
        isFaint: band.isZeroThroughout,
        title: band.isZeroThroughout
          ? `0 ${units} throughout the period shown`.replace('  ', ' ')
          : undefined,
      })),
    [bands, colorOf, units],
  );
  let caption: string | undefined;
  if (bands.length > 1) {
    caption = isNested
      ? "Each band is what its profile adds to the more severe ones below it: its top is that profile's own probability."
      : "The profiles' probabilities are added up.";
  }
  return (
    <SeriesLegend
      mapId={mapId}
      layerId={layerId}
      rows={chart.rows}
      items={items}
      units={units}
      label="Risk profiles"
      caption={caption}
    />
  );
};

const getColorOf =
  (
    chart: RiskProfileChart,
    colorScheme: RiskProfileColorScheme,
    isDarkMode: boolean,
  ) =>
  (band: RiskProfileBand): string =>
    colorScheme.getColor(
      band.colorIndex,
      chart.profileCount,
      isDarkMode,
      band.name,
    );

// Percentages on their whole scale, however little there is (and beyond
// it, when profiles that overlap are added up). At module scope, like
// every other prop of the chart that can be: the chart is only drawn anew
// when something it shows changes (see RiskProfileBars).
const PERCENTAGE_DOMAIN: [number, (dataMax: number) => number] = [
  0,
  (dataMax: number) => (dataMax > 100 ? Math.ceil(dataMax / 200) * 200 : 100),
];
const OTHER_DOMAIN: [number, 'auto'] = [0, 'auto'];
const AXIS_TICK = { fontSize: 11 };
const CHART_STYLE = { cursor: 'pointer' };

// The dashed line at the layer's current time. A component of its own (see
// useCurrentRow): it is all of the chart that has to be drawn anew as the
// time is stepped or animated, the bars staying as they are.
const CurrentTimeLine = ({
  mapId,
  layerId,
  rows,
}: {
  mapId: string;
  layerId: string;
  rows: RiskProfileChart['rows'];
}): React.ReactElement | null => {
  const theme = useTheme();
  const currentRow = useCurrentRow(mapId, layerId, rows);
  return currentRow ? (
    <ReferenceLine
      x={currentRow.time}
      stroke={theme.palette.text.primary}
      strokeDasharray="4 3"
    />
  ) : null;
};

interface RiskProfileBarsProps {
  mapId: string;
  layerId: string;
  chart: RiskProfileChart;
  units: string;
  colorOf: (band: RiskProfileBand) => string;
}

// The stacked bars themselves. Memoized (below), and given nothing that changes
// with the layer's time: drawing some five hundred bars takes long enough
// to make an animation stutter if done for each of its frames.
const RiskProfileBarsUnmemoized = ({
  mapId,
  layerId,
  chart,
  units,
  colorOf,
}: RiskProfileBarsProps): React.ReactElement => {
  const theme = useTheme();
  const handleClick = useSetLayerTimeOnClick(mapId, layerId);
  const { rows, bands } = chart;
  const isPercentage = units === '%';

  return (
    <ResponsiveContainer width="100%" height={220}>
      <BarChart
        data={rows}
        // One bar per time step, side by side with a sliver of air while
        // they're wide enough for one; shoulder to shoulder once they'd be
        // mere lines.
        barCategoryGap={rows.length <= MAX_BARS_WITH_GAPS ? '12%' : 0}
        style={CHART_STYLE}
        onClick={handleClick}
      >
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
          domain={isPercentage ? PERCENTAGE_DOMAIN : OTHER_DOMAIN}
          stroke={theme.palette.text.secondary}
          tick={AXIS_TICK}
          width={55}
          // "75%" on the ticks reads better than a "%" turned on its side
          // along the axis; other units get their usual label.
          unit={isPercentage ? '%' : undefined}
          label={
            units && !isPercentage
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
          content={
            <RiskProfileTooltip chart={chart} colorOf={colorOf} units={units} />
          }
        />
        {bands.map((band) => (
          <Bar
            key={band.dataKey}
            stackId="riskProfiles"
            dataKey={band.dataKey}
            name={band.name}
            fill={colorOf(band)}
            isAnimationActive={false}
          />
        ))}
        <CurrentTimeLine mapId={mapId} layerId={layerId} rows={rows} />
      </BarChart>
    </ResponsiveContainer>
  );
};
const RiskProfileBars = React.memo(RiskProfileBarsUnmemoized);

interface RiskProfileResultProps {
  mapId: string;
  layerId: string;
  result: TimeSeriesResult;
  // Whether the layer's profiles contain each other, once its checkbox has
  // been used.
  isNestedChoice: boolean | undefined;
  onNestedChange: (layerId: string, isNested: boolean) => void;
  colorScheme: RiskProfileColorScheme;
  onColorSchemeChange: (scheme: RiskProfileColorScheme) => void;
  isDarkMode: boolean;
}

// One layer's answer: its controls, chart and legend. Memoized (below), and
// given the layer's id only: the layer itself is another object with every
// time step.
const RiskProfileResultUnmemoized = ({
  mapId,
  layerId,
  result,
  isNestedChoice,
  onNestedChange,
  colorScheme,
  onColorSchemeChange,
  isDarkMode,
}: RiskProfileResultProps): React.ReactElement => {
  // Only built anew for a new answer, or the other way of stacking: the
  // same rows keep the bars from being drawn again (see RiskProfileBars).
  const chart = React.useMemo(
    () => buildRiskProfileChart(result.series, isNestedChoice),
    [result.series, isNestedChoice],
  );
  const colorOf = React.useMemo(
    () => getColorOf(chart, colorScheme, isDarkMode),
    [chart, colorScheme, isDarkMode],
  );
  const previewNames = React.useMemo(
    () =>
      [...chart.bands]
        .sort((a, b) => a.colorIndex - b.colorIndex)
        .map((band) => band.name),
    [chart],
  );
  const handleNestedChange = React.useCallback(
    (isNested: boolean): void => {
      onNestedChange(layerId, isNested);
    },
    [onNestedChange, layerId],
  );
  if (chart.rows.length === 0) {
    return <>No data for this point</>;
  }
  const units = result.units ?? '';
  return (
    <>
      <RiskProfileControls
        colorScheme={colorScheme}
        onColorSchemeChange={onColorSchemeChange}
        isDarkMode={isDarkMode}
        previewNames={previewNames}
        isNested={chart.bands.length > 1 ? chart.isNested : undefined}
        onNestedChange={handleNestedChange}
      />
      <RiskProfileBars
        mapId={mapId}
        layerId={layerId}
        chart={chart}
        units={units}
        colorOf={colorOf}
      />
      <RiskProfileLegend
        mapId={mapId}
        layerId={layerId}
        chart={chart}
        colorOf={colorOf}
        units={units}
      />
    </>
  );
};
const RiskProfileResult = React.memo(RiskProfileResultUnmemoized);

// The RiskProfiles subtab: for every layer with risk profiles (see
// utils/riskProfiles.ts), the probability of each of them at the clicked
// point - one stacked bar per time step.
const RiskProfilePanel = ({
  mapId,
  isShown,
}: SubPanelProps): React.ReactElement | null => {
  const theme = useTheme();
  const dispatch = useAppDispatch();
  const layers = useAppSelector((state: ViewerState): AdagucLayer[] =>
    selectors.getMapLayers(state, mapId),
  );
  const mapPinLocation = useAppSelector(
    (state: ViewerState): MapLocation | undefined =>
      state?.viewer?.maps[mapId]?.mapPinLocation,
  );
  const enabledLayers = layers.filter((layer) => layer.enabled);
  // The charts' colour scheme (see useChartColorScheme) is in the store, as
  // is each layer's "Profiles contain each other" choice (see
  // AdagucLayer.riskProfilesNested), so that a permalink can carry them.
  const [colorScheme, handleColorSchemeChange] = useChartColorScheme();
  const isDarkMode = theme.palette.mode === 'dark';
  const layerIds = layers.map((layer) => layer.id).join(' ');
  const handleNestedChange = React.useCallback(
    (layerId: string, isNested: boolean): void => {
      const layerIndex = layerIds.split(' ').indexOf(layerId);
      if (layerIndex !== -1) {
        dispatch(
          actions.setLayerRiskProfilesNested({
            mapId,
            layerIndex,
            nested: isNested,
          }),
        );
      }
    },
    [dispatch, mapId, layerIds],
  );
  // Each layer's request as it stands right now (also what the caption
  // links to), and - debounced - the one actually fetched.
  const urlByLayerId: Record<string, string | undefined> = {};
  enabledLayers.forEach((layer) => {
    urlByLayerId[layer.id] = mapPinLocation
      ? safeUrl(() => getRiskProfileUrl(layer, mapPinLocation))
      : undefined;
  });
  const debouncedUrlByLayerId = JSON.parse(
    useDebouncedValue(
      JSON.stringify(urlByLayerId),
      RISK_PROFILE_FETCH_DEBOUNCE_MS,
    ),
  ) as Record<string, string | undefined>;

  const results = useQueries({
    queries: enabledLayers.map((layer) => {
      const url = debouncedUrlByLayerId[layer.id];
      return {
        queryKey: ['query-panel', 'riskProfiles', url],
        queryFn: () => fetchRiskProfiles(url ?? '', layer, mapPinLocation),
        enabled: !!url,
        ...queryPanelQueryOptions,
      };
    }),
  });

  if (!isShown) {
    return null;
  }

  const renderBody = (
    layer: AdagucLayer,
    query: UseQueryResult<TimeSeriesResult>,
  ): React.ReactNode => {
    if (!hasRiskProfiles(layer)) {
      return 'This layer has no risk profiles';
    }
    if (!mapPinLocation) {
      return 'Click on the map to select a point';
    }
    if (!urlByLayerId[layer.id]) {
      return 'No time dimension for this layer';
    }
    if (query.isError) {
      return query.error.message ? (
        <span style={{ whiteSpace: 'pre-wrap' }}>
          Failed to load risk profiles: {query.error.message}
        </span>
      ) : (
        'Failed to load risk profiles'
      );
    }
    if (!query.data) {
      return 'Loading…';
    }
    return (
      <RiskProfileResult
        mapId={mapId}
        layerId={layer.id}
        result={query.data}
        isNestedChoice={layer.riskProfilesNested}
        onNestedChange={handleNestedChange}
        colorScheme={colorScheme}
        onColorSchemeChange={handleColorSchemeChange}
        isDarkMode={isDarkMode}
      />
    );
  };

  return (
    <>
      {enabledLayers.map((layer, index) => {
        const query = results[index];
        return (
          <QueryLayerItem
            key={layer.id}
            layer={layer}
            subTab="RiskProfiles"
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

export default RiskProfilePanel;
