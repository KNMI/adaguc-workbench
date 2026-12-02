import * as React from 'react';
import {
  CartesianGrid,
  Legend,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { Box, Checkbox, FormControlLabel } from '@mui/material';
import { useTheme } from '@mui/material/styles';
import { UseQueryResult, useQueries } from '@tanstack/react-query';
import { LayerProps } from '@opengeoweb/webmap';
import { MapLocation } from '@opengeoweb/webmap-react';
import { actions, useAppDispatch, useAppSelector } from '../../../store/store';
import { selectors } from '../../../store/selectors';
import { AdagucLayer, AdagucService, ViewerState } from '../../../store/types';
import { getWMLayer } from '../../../utils/getWMLayer';
import { getProfileUrl, withLayerName } from '../../../utils/getProfileUrl';
import {
  ProfileResult,
  parseProfileResponse,
} from '../../../utils/parseProfileResponse';
import {
  findVerticalDimensionName,
  increasesDownwards,
  isPressureDimension,
} from '../../../utils/verticalDimension';
import {
  SoundingLayers,
  SoundingRole,
  addsToProfile,
  findSoundingLayers,
  toCelsius,
  toHectopascal,
} from '../../../utils/soundingLayers';
import {
  QueryLayerItem,
  RequestLink,
  SubPanelProps,
  fetchParsed,
  queryPanelQueryOptions,
  safeUrl,
} from './queryShared';

interface VerticalDimension {
  name: string;
  units?: string;
}

// The layer's vertical dimension, as its WMLayer has it - undefined when it
// has none (or isn't read yet).
const verticalDimensionOf = (
  layer: AdagucLayer,
): VerticalDimension | undefined => {
  const wmLayer = getWMLayer(layer.id);
  const name = findVerticalDimensionName(
    (wmLayer?.dimensions ?? []).map((dimension) => dimension.name),
  );
  return name
    ? { name, units: wmLayer?.getDimension(name)?.units || undefined }
    : undefined;
};

const SOUNDING_ROLES: SoundingRole[] = ['temperature', 'dewPoint', 'pressure'];

// One line in the chart, on the bottom or the top value axis.
interface ChartLine {
  dataKey: string;
  name: string;
  color: string;
  axis: 'bottom' | 'top';
  units?: string;
}

const isTemperatureUnit = (units?: string): boolean =>
  /^(°?c|deg ?c|celsius|k|kelvin)$/i.test((units ?? '').trim());

// Pressure levels a sounding's axis is labelled at (hPa) - spaced so the
// labels don't overlap on the log scale.
const PRESSURE_TICKS = [1000, 700, 500, 300, 200, 100, 50, 20, 10];

// One row per level: the level itself, the layer's own value, and in a
// sounding the air temperature and dew point (°C) and pressure (hPa) there.
interface ProfileRow {
  level: number | string;
  levelText: string;
  value?: number;
  temperature?: number;
  dewPoint?: number;
  pressure?: number;
}

// The profile request for one layer: its own, and in a sounding those of
// the service's temperature, dew point and pressure layers.
interface LayerRequests {
  vertical?: VerticalDimension;
  url?: string;
  sounding: SoundingLayers;
  canShowSounding: boolean;
  // Per role, the request for another layer of the service.
  soundingUrls: Partial<Record<SoundingRole, string>>;
}

// The Queries panel's Profile subtab: each layer's values along its
// vertical dimension (elevation, pressure level, model level, height, ...)
// at the map pin - a sounding, drawn upright. Clicking a point sets the
// layer to that level. Optionally draws the air temperature and dew point
// of the layer's service together, against pressure.
const ProfilePanel = ({
  mapId,
  isShown,
}: SubPanelProps): React.ReactElement | null => {
  const dispatch = useAppDispatch();
  const theme = useTheme();
  const [reverseAxis, setReverseAxis] = React.useState(false);
  const [showSounding, setShowSounding] = React.useState(false);
  const layers = useAppSelector((state: ViewerState): AdagucLayer[] =>
    selectors.getMapLayers(state, mapId),
  );
  const services = useAppSelector(
    (state: ViewerState): Record<string, AdagucService> =>
      state?.viewer?.services,
  );
  const mapPinLocation = useAppSelector(
    (state: ViewerState): MapLocation | undefined =>
      state?.viewer?.maps[mapId]?.mapPinLocation,
  );
  const enabledLayers = layers.filter((layer) => layer.enabled);

  const serviceLayersOf = (layer: AdagucLayer): LayerProps[] =>
    Object.values(services ?? {}).find(
      (service) => service.serviceUrl === layer.serviceUrl,
    )?.layers ?? [];

  // Keyed by the request url: a new pin, or a change to anything else the
  // request includes (time, style), fetches anew.
  const requests: LayerRequests[] = enabledLayers.map((layer) => {
    const vertical = verticalDimensionOf(layer);
    const url =
      mapPinLocation && vertical
        ? safeUrl(() => getProfileUrl(layer, mapPinLocation, vertical.name))
        : undefined;
    const sounding =
      vertical && layer.name
        ? findSoundingLayers(layer.name, vertical.name, serviceLayersOf(layer))
        : {};
    const canShowSounding =
      !!vertical &&
      !!layer.name &&
      addsToProfile(
        layer.name,
        isPressureDimension(vertical.name, vertical.units),
        sounding,
      );
    const soundingUrls: Partial<Record<SoundingRole, string>> = {};
    if (showSounding && canShowSounding && url) {
      SOUNDING_ROLES.forEach((role) => {
        const name = sounding[role];
        if (name && name !== layer.name) {
          soundingUrls[role] = withLayerName(url, name);
        }
      });
    }
    return { vertical, url, sounding, canShowSounding, soundingUrls };
  });

  const profileQueries = requests.flatMap((request) =>
    [
      request.url,
      ...SOUNDING_ROLES.map((role) => request.soundingUrls[role]),
    ].map((url) => ({ url, verticalName: request.vertical?.name ?? '' })),
  );
  const results = useQueries({
    queries: profileQueries.map(({ url, verticalName }) => ({
      queryKey: ['query-panel', 'profile', url],
      queryFn: () =>
        fetchParsed(url ?? '', (json) =>
          parseProfileResponse(json, verticalName),
        ),
      enabled: !!url,
      ...queryPanelQueryOptions,
    })),
  });
  // Per layer, its own result followed by one per sounding role.
  const resultsOf = (index: number): UseQueryResult<ProfileResult>[] =>
    results.slice(
      index * (SOUNDING_ROLES.length + 1),
      (index + 1) * (SOUNDING_ROLES.length + 1),
    );

  if (!isShown) {
    return null;
  }

  const setLayerLevel = (
    layer: AdagucLayer,
    dimensionName: string,
    level: string,
  ): void => {
    const layerIndex = layers.findIndex((l) => l.id === layer.id);
    if (layerIndex === -1) {
      return;
    }
    // In the dimension's own value representation, as its slider has it.
    const dimension = getWMLayer(layer.id)?.getDimension(dimensionName);
    dispatch(
      actions.changeLayerDimension({
        mapId,
        layerIndex,
        dimensionName,
        dimensionValue: dimension
          ? dimension.getClosestValue(level, true)
          : level,
      }),
    );
  };

  // The rows to draw: the layer's own profile, with - in a sounding - the
  // temperature, dew point and pressure at each of its levels.
  const rowsOf = (
    layer: AdagucLayer,
    request: LayerRequests,
    own: ProfileResult,
    soundingResults: Partial<Record<SoundingRole, ProfileResult>>,
  ): ProfileRow[] => {
    const numericLevels = own.points.every((point) =>
      Number.isFinite(Number(point.level)),
    );
    const rows = new Map<string, ProfileRow>(
      own.points.map((point) => [
        point.level,
        {
          level: numericLevels ? Number(point.level) : point.level,
          levelText: point.level,
          value: point.value,
        },
      ]),
    );
    if (!showSounding || !request.canShowSounding) {
      return [...rows.values()];
    }
    SOUNDING_ROLES.forEach((role) => {
      const result =
        request.sounding[role] === layer.name ? own : soundingResults[role];
      result?.points.forEach((point) => {
        const row = rows.get(point.level);
        if (row) {
          row[role] =
            role === 'pressure'
              ? toHectopascal(point.value, result.units)
              : toCelsius(point.value, result.units);
        }
      });
    });
    const { vertical } = request;
    if (vertical && isPressureDimension(vertical.name, vertical.units)) {
      rows.forEach((row) => {
        const level = Number(row.levelText);
        if (Number.isFinite(level)) {
          // eslint-disable-next-line no-param-reassign
          row.pressure = toHectopascal(level, vertical.units);
        }
      });
    }
    return [...rows.values()];
  };

  const renderBody = (
    layer: AdagucLayer,
    request: LayerRequests,
    [query, ...soundingQueries]: UseQueryResult<ProfileResult>[],
  ): React.ReactNode => {
    const { vertical, url } = request;
    if (!vertical) {
      return 'This layer has no vertical dimension (elevation, level, height, ...)';
    }
    if (!mapPinLocation) {
      return 'Click on the map for a profile at that point';
    }
    if (!url) {
      return 'Layer is not ready yet';
    }
    if (query.isError) {
      return query.error.message ? (
        <span style={{ whiteSpace: 'pre-wrap' }}>
          Failed to load profile: {query.error.message}
        </span>
      ) : (
        'Failed to load profile'
      );
    }
    const soundingResults: Partial<Record<SoundingRole, ProfileResult>> = {};
    const failedLayers: string[] = [];
    SOUNDING_ROLES.forEach((role, roleIndex) => {
      const roleQuery = soundingQueries[roleIndex];
      if (!request.soundingUrls[role] || !roleQuery) {
        return;
      }
      if (roleQuery.isError) {
        failedLayers.push(request.sounding[role] ?? role);
      }
      if (roleQuery.data) {
        soundingResults[role] = roleQuery.data;
      }
    });
    const soundingPending = SOUNDING_ROLES.some(
      (role, roleIndex) =>
        request.soundingUrls[role] && soundingQueries[roleIndex]?.isPending,
    );
    if (!query.data || soundingPending) {
      return 'Loading…';
    }
    const { units } = query.data;
    if (query.data.points.length === 0) {
      return 'No data at this point';
    }

    const rows = rowsOf(layer, request, query.data, soundingResults);
    const sounding = showSounding && request.canShowSounding;
    const hasTemperature =
      sounding && rows.some((row) => row.temperature !== undefined);
    const hasDewPoint =
      sounding && rows.some((row) => row.dewPoint !== undefined);
    // Against pressure when the sounding has it, else against the level.
    const yKey: 'pressure' | 'level' =
      sounding && rows.some((row) => row.pressure !== undefined)
        ? 'pressure'
        : 'level';
    const data = (
      yKey === 'pressure'
        ? rows
            .filter((row) => row.pressure !== undefined && row.pressure > 0)
            .sort((a, b) => (a.pressure ?? 0) - (b.pressure ?? 0))
        : rows
    ).map((row) => ({
      ...row,
      valueCelsius:
        row.value !== undefined ? toCelsius(row.value, units) : undefined,
    }));
    const numericY =
      yKey === 'pressure' || data.every((row) => typeof row.level === 'number');

    // The sounding's temperature and dew point on the bottom axis (°C), and
    // the chosen layer itself - unless it is one of those, or the pressure
    // drawn against: with them when it is a temperature too, else on an
    // axis of its own at the top.
    const lines: ChartLine[] = [
      ...(hasTemperature
        ? [
            {
              dataKey: 'temperature',
              name: `Air temperature (${request.sounding.temperature ?? ''})`,
              color: theme.palette.error.main,
              axis: 'bottom' as const,
              units: '°C',
            },
          ]
        : []),
      ...(hasDewPoint
        ? [
            {
              dataKey: 'dewPoint',
              name: `Dew point (${request.sounding.dewPoint ?? ''})`,
              color: theme.palette.success.main,
              axis: 'bottom' as const,
              units: '°C',
            },
          ]
        : []),
    ];
    const ownIsDrawn =
      (hasTemperature && request.sounding.temperature === layer.name) ||
      (hasDewPoint && request.sounding.dewPoint === layer.name) ||
      (yKey === 'pressure' && request.sounding.pressure === layer.name);
    if (!ownIsDrawn) {
      const withTemperatures = lines.length > 0 && isTemperatureUnit(units);
      lines.push({
        dataKey: withTemperatures ? 'valueCelsius' : 'value',
        name: layer.name ?? '',
        color: theme.palette.primary.main,
        axis: lines.length > 0 && !withTemperatures ? 'top' : 'bottom',
        units: withTemperatures ? '°C' : units,
      });
    }
    const bottomUnits = lines.find((line) => line.axis === 'bottom')?.units;
    const topLine = lines.find((line) => line.axis === 'top');

    // Pressure, model levels and depth: the highest value at the bottom,
    // where it is in the atmosphere (or ocean) - unless asked the other way.
    const downwards =
      yKey === 'pressure' || increasesDownwards(vertical.name, vertical.units);
    const yLabel =
      yKey === 'pressure'
        ? 'pressure (hPa)'
        : vertical.units
          ? `${vertical.name} (${vertical.units})`
          : vertical.name;
    const pressures = data.map((row) => row.pressure ?? 0);
    const pressureTicks = PRESSURE_TICKS.filter(
      (tick) =>
        tick >= Math.min(...pressures) && tick <= Math.max(...pressures),
    );

    const currentLevel = layer.dimensions.find(
      (dimension) => dimension.name === vertical.name,
    )?.currentValue;
    const currentRow = data.find(
      (row) =>
        row.levelText === currentLevel ||
        (currentLevel !== undefined &&
          Number(row.levelText) === Number(currentLevel)),
    );
    const levelText = (label: unknown): string | undefined =>
      data.find((row) => row[yKey] === label || String(row[yKey]) === label)
        ?.levelText;
    const axisLabel = (
      value: string | undefined,
      position: 'insideBottom' | 'insideTopRight',
    ) =>
      value
        ? {
            value,
            position,
            offset: position === 'insideBottom' ? -10 : -2,
            fontSize: 11,
            fill: theme.palette.text.secondary,
          }
        : undefined;

    return (
      <>
        <ResponsiveContainer width="100%" height={sounding ? 400 : 320}>
          <LineChart
            data={data}
            layout="vertical"
            margin={{ top: topLine ? 20 : 5, right: 10, bottom: 15, left: 5 }}
            onClick={(chartState) => {
              const level = levelText(chartState?.activeLabel);
              if (level !== undefined) {
                setLayerLevel(layer, vertical.name, level);
              }
            }}
            style={{ cursor: 'pointer' }}
          >
            <CartesianGrid
              stroke={theme.palette.divider}
              strokeDasharray="3 3"
            />
            <XAxis
              xAxisId="bottom"
              type="number"
              domain={['auto', 'auto']}
              stroke={theme.palette.text.secondary}
              tick={{ fontSize: 11 }}
              label={axisLabel(bottomUnits, 'insideBottom')}
            />
            {topLine && (
              <XAxis
                xAxisId="top"
                orientation="top"
                type="number"
                domain={['auto', 'auto']}
                stroke={topLine.color}
                tick={{ fontSize: 11 }}
                label={axisLabel(topLine.units, 'insideTopRight')}
              />
            )}
            <YAxis
              type={numericY ? 'number' : 'category'}
              dataKey={yKey}
              domain={['dataMin', 'dataMax']}
              // Pressure on a log scale, as on a thermodynamic diagram.
              scale={yKey === 'pressure' ? 'log' : 'auto'}
              ticks={
                yKey === 'pressure' && pressureTicks.length >= 2
                  ? pressureTicks
                  : undefined
              }
              interval={yKey === 'pressure' ? 0 : 'preserveEnd'}
              allowDataOverflow={yKey === 'pressure'}
              // In a vertical chart recharts puts the lowest value at the
              // top - reversed puts it at the bottom.
              reversed={reverseAxis ? downwards : !downwards}
              stroke={theme.palette.text.secondary}
              tick={{ fontSize: 11 }}
              tickFormatter={(tick: number | string) =>
                typeof tick === 'number' && yKey === 'pressure'
                  ? String(Math.round(tick))
                  : String(tick)
              }
              width={60}
              label={{
                value: yLabel,
                angle: -90,
                position: 'insideLeft',
                fontSize: 11,
                fill: theme.palette.text.secondary,
              }}
            />
            <Tooltip
              labelFormatter={(label) => {
                const level = levelText(label);
                const levelPart =
                  level !== undefined ? `${vertical.name} ${level}` : '';
                return yKey === 'pressure' && typeof label === 'number'
                  ? `${label.toFixed(1)} hPa${levelPart ? ` · ${levelPart}` : ''}`
                  : levelPart || vertical.name;
              }}
              formatter={(value, name) => {
                const lineUnits = lines.find(
                  (line) => line.name === name,
                )?.units;
                return [
                  `${typeof value === 'number' ? Number(value.toFixed(2)) : String(value)}${lineUnits ? ` ${lineUnits}` : ''}`,
                  name,
                ];
              }}
            />
            {lines.length > 1 && (
              <Legend wrapperStyle={{ fontSize: 11, paddingTop: 14 }} />
            )}
            {currentRow && (
              <ReferenceLine
                xAxisId="bottom"
                y={currentRow[yKey]}
                stroke={theme.palette.primary.main}
                strokeDasharray="4 3"
              />
            )}
            {lines.map((line) => (
              <Line
                key={line.dataKey}
                xAxisId={line.axis}
                dataKey={line.dataKey}
                name={line.name}
                stroke={line.color}
                dot={{ r: 2 }}
                connectNulls
                isAnimationActive={false}
              />
            ))}
          </LineChart>
        </ResponsiveContainer>
        {failedLayers.length > 0 && (
          <Box sx={{ fontSize: 11, color: 'error.main' }}>
            Could not load {failedLayers.join(', ')}
          </Box>
        )}
      </>
    );
  };

  const anyVertical = requests.some((request) => request.vertical);
  const anySounding = requests.some((request) => request.canShowSounding);

  return (
    <>
      {anyVertical && (
        <Box sx={{ display: 'flex', flexWrap: 'wrap', columnGap: 2, px: 1 }}>
          <FormControlLabel
            control={
              <Checkbox
                size="small"
                checked={reverseAxis}
                onChange={(event) => setReverseAxis(event.target.checked)}
              />
            }
            label="Reverse vertical axis"
            slotProps={{ typography: { variant: 'body2' } }}
          />
          {anySounding && (
            <FormControlLabel
              control={
                <Checkbox
                  size="small"
                  checked={showSounding}
                  onChange={(event) => setShowSounding(event.target.checked)}
                />
              }
              label="Temperature, dew point and pressure together"
              slotProps={{ typography: { variant: 'body2' } }}
            />
          )}
        </Box>
      )}
      {enabledLayers.map((layer, index) => (
        <QueryLayerItem
          key={layer.id}
          layer={layer}
          subTab="Profile"
          requestUrl={requests[index].url}
          caption={<RequestLink url={requests[index].url} />}
        >
          {renderBody(layer, requests[index], resultsOf(index))}
        </QueryLayerItem>
      ))}
    </>
  );
};

export default ProfilePanel;
