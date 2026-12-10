import * as React from 'react';
import { Box, Tooltip, Typography } from '@mui/material';
import { AdagucLayer, AdagucQuerySubTab } from '../../../store/types';
import { extractServiceErrorMessage } from '../../../utils/extractServiceErrorMessage';
import {
  recordRequestDuration,
  useRequestDuration,
} from '../../../utils/requestDurations';

export type SubTab = AdagucQuerySubTab;

// How adaguc-server names its limit when it refuses a request for asking
// for more values than that.
export const MAX_QUERY_LIMIT_PATTERN = /maxquerylimit=(\d+)/i;

export interface SubPanelProps {
  mapId: string;
  // Each sub-panel stays mounted, so its state and its fetches carry on,
  // while another subtab is shown - it just renders nothing then.
  isShown: boolean;
}

// Shared by every query in this panel. The app's QueryClient
// (wmsQueryClient) would otherwise retry a failed request 3 times and
// refetch on window focus - neither of which this panel ever did; a failed
// request is reported right away instead (TimeSeries does its own, single,
// smarter retry - see TimeSeriesPanel).
export const queryPanelQueryOptions = {
  retry: false,
  refetchOnWindowFocus: false,
} as const;

// A request that reached the server but was refused by it (a non-2xx
// status): `message` is the server's own explanation, when it gave one.
export class ServiceError extends Error {}

// Also records how long it took, from sending the request to having the
// whole response (or failing) - under `timingUrl`, the request url its
// result is shown for, when that differs (a retry).
export const fetchText = async (
  url: string,
  timingUrl: string = url,
): Promise<{ ok: boolean; text: string }> => {
  const started = performance.now();
  try {
    const response = await fetch(url);
    return { ok: response.ok, text: await response.text() };
  } finally {
    recordRequestDuration(timingUrl, performance.now() - started);
  }
};

// Parses one response, turning a refused request into a ServiceError
// carrying the server's own message - a failed request responds with an
// OGC <ServiceExceptionReport> body instead of the requested JSON.
export const parseServiceResponse = <T,>(
  response: { ok: boolean; text: string },
  parse: (json: unknown) => T | null | undefined,
): T => {
  if (!response.ok) {
    throw new ServiceError(extractServiceErrorMessage(response.text));
  }
  const result = parse(JSON.parse(response.text));
  if (!result) {
    throw new ServiceError('');
  }
  return result;
};

// Anything going wrong other than the server refusing the request
// (network, unparsable data) is logged, and reported as a ServiceError
// without a message.
export const reportUnexpectedErrors = async <T,>(
  run: () => Promise<T>,
): Promise<T> => {
  try {
    return await run();
  } catch (e) {
    if (e instanceof ServiceError) {
      throw e;
    }
    // eslint-disable-next-line no-console
    console.error(e);
    throw new ServiceError('');
  }
};

export const fetchParsed = <T,>(
  url: string,
  parse: (json: unknown) => T | null | undefined,
): Promise<T> =>
  reportUnexpectedErrors(async () =>
    parseServiceResponse(await fetchText(url), parse),
  );

// A request url builder that can throw (getMapDimURL does, for a
// dimension value outside the layer's range) - treated as "no request
// possible" rather than taking the whole panel down while rendering.
export const safeUrl = (
  build: () => string | undefined,
): string | undefined => {
  try {
    return build();
  } catch (e) {
    // eslint-disable-next-line no-console
    console.warn(e);
    return undefined;
  }
};

export const formatTimeTick = (value: string): string => {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return value;
  }
  return date.toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
};

export const formatHistogramTick = (value: number): string =>
  Number.isInteger(value) ? String(value) : value.toFixed(1);

// The "open this request in a new tab" link next to each layer's result.
export const RequestLink = ({
  url,
}: {
  url: string | undefined;
}): React.ReactElement | null =>
  url ? (
    <a target="_blank" rel="noreferrer" href={url}>
      &#x29c9;
    </a>
  ) : null;

interface QueryLayerItemProps {
  layer: AdagucLayer;
  subTab: SubTab;
  // The request this layer's result comes from, for showing how long it
  // took.
  requestUrl: string | undefined;
  caption: React.ReactNode;
  children: React.ReactNode;
  // Whether to show how long the request took - not for a subtab that
  // makes none of its own.
  showsDuration?: boolean;
}

// One layer's result, in the same frame for every subtab - with how long
// its request took, like a layer card shows its last GetMap request's.
export const QueryLayerItem = ({
  layer,
  subTab,
  requestUrl,
  caption,
  children,
  showsDuration = true,
}: QueryLayerItemProps): React.ReactElement => {
  const durationMs = useRequestDuration(requestUrl);
  return (
    <div className="query_panel_item">
      <div className="query_panel_item_header">
        <code>{layer.name}</code>
      </div>
      <Typography
        variant="caption"
        color="text.secondary"
        sx={{ display: 'flex', alignItems: 'center', gap: 0.5 }}
      >
        {subTab}
        {caption}
        {showsDuration && (
          <Tooltip title={`Duration of this layer's last ${subTab} request`}>
            <Box
              component="span"
              sx={{ ml: 'auto', pr: 0.5, whiteSpace: 'nowrap' }}
            >
              {durationMs !== undefined ? `${durationMs} ms` : '--- ms'}
            </Box>
          </Tooltip>
        )}
      </Typography>
      <div className="query_panel_item_body">{children}</div>
    </div>
  );
};
