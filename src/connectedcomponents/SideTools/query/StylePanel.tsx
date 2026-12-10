import * as React from 'react';
import { Button, Link, TextField, Typography } from '@mui/material';
import { getLegendGraphicURLForLayer } from '@opengeoweb/webmap';
import { actions, useAppDispatch, useAppSelector } from '../../../store/store';
import { selectors } from '../../../store/selectors';
import { AdagucLayer, ViewerState } from '../../../store/types';
import { extractServiceErrorMessage } from '../../../utils/extractServiceErrorMessage';
import { getWMLayer } from '../../../utils/getWMLayer';
import { withLayerQueryParams } from '../../../utils/layerQueryParams';
import {
  DEFAULT_STYLESHEET,
  LayerStyleSheet,
  MAX_STYLESHEET_BYTES,
  PROXY_REQUEST_LINE_BYTES,
  encodeStyleSheet,
  getStyleSheetBytes,
} from '../../../utils/styleSheet';
import { QueryLayerItem, SubPanelProps } from './queryShared';

const TUTORIAL_URL =
  'https://github.com/KNMI/adaguc-server/blob/master/doc/tutorials/Send_a_custom_style_with_STYLESHEET.md';

const formatKiloBytes = (bytes: number): string =>
  `${(bytes / 1024).toFixed(1)} kB`;

// The layer's legend URL, with what the layer is drawn with - empty for a
// layer without one (or not ready yet).
const getLayerLegendUrl = (layer: AdagucLayer): string => {
  const wmLayer = getWMLayer(layer.id);
  const legendUrl = wmLayer ? getLegendGraphicURLForLayer(wmLayer) : '';
  return legendUrl ? withLayerQueryParams(legendUrl, layer) : '';
};

type CheckResult = { ok: true } | { ok: false; message: string };

// Asks the layer's server for its legend with the stylesheet: the cheapest
// request that is refused, with the server's reason, for a stylesheet it
// doesn't take. Taken as accepted when the layer has no legend to ask for,
// and so nothing could be checked.
const checkStyleSheet = async (
  layer: AdagucLayer,
  styleSheet: LayerStyleSheet,
): Promise<CheckResult> => {
  const legendUrl = getLayerLegendUrl({ ...layer, styleSheet });
  if (!legendUrl) {
    return { ok: true };
  }
  let response: Response;
  try {
    response = await fetch(legendUrl);
  } catch (error) {
    return {
      ok: false,
      message: `The server could not be reached (${String(error)}).`,
    };
  }
  const blob = await response.blob();
  if (response.ok && blob.type.startsWith('image/')) {
    return { ok: true };
  }
  return {
    ok: false,
    message: extractServiceErrorMessage(await blob.text()),
  };
};

type CheckState =
  | { kind: 'idle' }
  | { kind: 'checking' }
  | { kind: 'refused'; message: string };

interface LayerStyleEditorProps {
  mapId: string;
  layerId: string;
}

// One layer's STYLESHEET: written here, checked by its server, and once
// accepted sent with every map and legend request of the layer (see
// AdagucLayer.styleSheet). What is written is kept with the layer (see
// AdagucLayer.styleSheetDraft), so that it survives switching tabs.
// Memoized (below), and given the layer's id only: the layer itself is
// another object with every time step.
const LayerStyleEditorUnmemoized = ({
  mapId,
  layerId,
}: LayerStyleEditorProps): React.ReactElement | null => {
  const dispatch = useAppDispatch();
  const layerIndex = useAppSelector((state: ViewerState): number =>
    selectors.getMapLayers(state, mapId).findIndex(({ id }) => id === layerId),
  );
  const layer = useAppSelector((state: ViewerState) =>
    selectors.getMapLayers(state, mapId).find(({ id }) => id === layerId),
  );
  const appliedXml = layer?.styleSheet?.xml;
  // Until it is edited: the applied stylesheet, or else the default one.
  const text = layer?.styleSheetDraft ?? appliedXml ?? DEFAULT_STYLESHEET;
  const [check, setCheck] = React.useState<CheckState>({ kind: 'idle' });

  if (!layer || layerIndex === -1) {
    return null;
  }

  const setDraft = (draft: string): void => {
    dispatch(actions.setLayerStyleSheetDraft({ mapId, layerIndex, draft }));
  };

  const apply = async (): Promise<void> => {
    const bytes = getStyleSheetBytes(text);
    if (bytes > MAX_STYLESHEET_BYTES) {
      setCheck({
        kind: 'refused',
        message: `The stylesheet is ${formatKiloBytes(bytes)}: adaguc-server takes at most ${formatKiloBytes(MAX_STYLESHEET_BYTES)}.`,
      });
      return;
    }
    setCheck({ kind: 'checking' });
    const styleSheet = { xml: text, encoded: await encodeStyleSheet(text) };
    const result = await checkStyleSheet(layer, styleSheet);
    if (!result.ok) {
      setCheck({ kind: 'refused', message: result.message });
      return;
    }
    dispatch(actions.setLayerStyleSheet({ mapId, layerIndex, styleSheet }));
    setCheck({ kind: 'idle' });
  };

  // Back to the layer's own style, on the map and here.
  const reset = (): void => {
    dispatch(actions.setLayerStyleSheet({ mapId, layerIndex }));
    setCheck({ kind: 'idle' });
  };

  const isChanged = appliedXml !== undefined && text !== appliedXml;
  // The applied stylesheet's legend, and how much it adds to each request.
  const appliedLegendUrl = layer.styleSheet ? getLayerLegendUrl(layer) : '';
  const sentBytes = layer.styleSheet?.encoded.length ?? 0;

  return (
    <div>
      <TextField
        multiline
        fullWidth
        minRows={8}
        maxRows={24}
        value={text}
        onChange={(event) => {
          setDraft(event.target.value);
          if (check.kind === 'refused') {
            setCheck({ kind: 'idle' });
          }
        }}
        onKeyDown={(event) => {
          // Ctrl+Enter (Cmd+Enter on a Mac) applies, as in a query editor.
          if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
            event.preventDefault();
            void apply();
          }
        }}
        slotProps={{
          htmlInput: {
            'aria-label': `STYLESHEET for ${layer.name}`,
            spellCheck: false,
            style: { fontFamily: 'monospace', fontSize: 12 },
          },
        }}
      />
      <div
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          gap: 8,
          marginTop: 8,
        }}
      >
        <Button
          variant="contained"
          size="small"
          disabled={check.kind === 'checking'}
          onClick={() => {
            void apply();
          }}
        >
          Apply
        </Button>
        <Button variant="outlined" size="small" onClick={reset}>
          Reset
        </Button>
        <Typography variant="caption" color="text.secondary" role="status">
          {check.kind === 'checking' && 'Checking with the server…'}
          {check.kind !== 'checking' &&
            appliedXml !== undefined &&
            (isChanged
              ? 'Changed since it was applied.'
              : 'Applied: the map is drawn with this stylesheet.')}
          {check.kind === 'idle' &&
            appliedXml === undefined &&
            "The map is drawn with the layer's own style."}
        </Typography>
      </div>
      {check.kind === 'refused' && (
        <Typography
          variant="body2"
          color="error"
          role="alert"
          component="pre"
          sx={{ whiteSpace: 'pre-wrap', fontSize: 12, mt: 1 }}
        >
          {check.message}
        </Typography>
      )}
      {layer.styleSheet && (
        <div style={{ marginTop: 8 }}>
          <Typography variant="caption" color="text.secondary" component="div">
            Sent compressed, adding {formatKiloBytes(sentBytes)} to each request
            {sentBytes > PROXY_REQUEST_LINE_BYTES &&
              ' - more than proxies in front of a server often allow'}
            .
          </Typography>
          {appliedLegendUrl && (
            <img
              src={appliedLegendUrl}
              alt={`Legend of ${layer.name} with this stylesheet`}
              style={{ maxWidth: '100%', marginTop: 4 }}
            />
          )}
        </div>
      )}
    </div>
  );
};
const LayerStyleEditor = React.memo(LayerStyleEditorUnmemoized);

// The Style subtab: a STYLESHEET for each layer, to draw it with instead of
// its configured style - see utils/styleSheet.
const StylePanel = ({
  mapId,
  isShown,
}: SubPanelProps): React.ReactElement | null => {
  const layers = useAppSelector((state: ViewerState): AdagucLayer[] =>
    selectors.getMapLayers(state, mapId),
  );
  const enabledLayers = layers.filter((layer) => layer.enabled);
  if (!isShown) {
    return null;
  }
  return (
    <div>
      <Typography variant="body2" sx={{ px: '5px', pb: 1 }}>
        A stylesheet is used instead of the style chosen for the layer, on an
        adaguc-server with STYLESHEET enabled.{' '}
        <Link href={TUTORIAL_URL} target="_blank" rel="noreferrer">
          How to write one
        </Link>
      </Typography>
      {enabledLayers.map((layer) => (
        <QueryLayerItem
          key={layer.id}
          layer={layer}
          subTab="Style"
          requestUrl={undefined}
          caption={null}
          showsDuration={false}
        >
          <LayerStyleEditor mapId={mapId} layerId={layer.id} />
        </QueryLayerItem>
      ))}
    </div>
  );
};

export default StylePanel;
