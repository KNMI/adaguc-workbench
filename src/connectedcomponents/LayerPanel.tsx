import * as React from 'react';
import {
  Box,
  Button,
  Dialog,
  DialogActions,
  DialogContent,
  DialogContentText,
  DialogTitle,
  IconButton,
  Tooltip,
  Typography,
} from '@mui/material';
import { ArrowBackIos, ArrowForwardIos } from '@mui/icons-material';
import AddDataIcon from '@mui/icons-material/LibraryAdd';
import RemoveAllLayersIcon from '@mui/icons-material/DeleteSweep';
import { awbColors } from '../application/appTheme';
import { actions, useAppDispatch, useAppSelector } from '../store/store';
import AdagucAddDataDialog from './AdagucAddDataDialog';
import { SortableLayerList } from './SortableLayerList';

export interface LayerPanelProps {
  mapId: string;
  isExpanded: boolean;
  onToggleExpanded: (expanded: boolean) => void;
}

// The left-hand panel: the map's layers, under a header that collapses the
// whole panel into a narrow strip (see AdagucMosaic for its width) - the
// counterpart of the tool panel on the right (see SideToolPanel). While
// open, the header also adds data, and removes every layer (after asking:
// there's no undo).
const LayerPanel = ({
  mapId,
  isExpanded,
  onToggleExpanded,
}: LayerPanelProps): React.ReactElement => {
  const label = isExpanded ? 'Collapse layer panel' : 'Expand layer panel';
  const dispatch = useAppDispatch();
  const layerCount = useAppSelector(
    (state) => state.viewer.maps[mapId]?.layers.length ?? 0,
  );
  const [isAddDataOpen, setIsAddDataOpen] = React.useState(false);
  const [isConfirmingRemoveAll, setIsConfirmingRemoveAll] =
    React.useState(false);
  const closeRemoveAll = (): void => {
    setIsConfirmingRemoveAll(false);
  };
  return (
    <div style={{ display: 'flex', height: '100%', flexDirection: 'column' }}>
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          gap: 4,
          minHeight: '40px',
          background: awbColors.water,
        }}
      >
        {isExpanded && (
          <>
            <Typography variant="subtitle2" component="h2" sx={{ pl: 1.5 }}>
              Layers
            </Typography>
            <Box sx={{ flex: 1 }} />
            <Tooltip title="Add data">
              <IconButton
                size="small"
                color="inherit"
                aria-label="Add data"
                onClick={() => {
                  setIsAddDataOpen(true);
                }}
              >
                <AddDataIcon fontSize="small" />
              </IconButton>
            </Tooltip>
            <Tooltip title="Remove all layers">
              {/* A span, so the tooltip still shows while it's disabled. */}
              <span>
                <IconButton
                  size="small"
                  color="inherit"
                  aria-label="Remove all layers"
                  disabled={layerCount === 0}
                  onClick={() => {
                    setIsConfirmingRemoveAll(true);
                  }}
                >
                  <RemoveAllLayersIcon fontSize="small" />
                </IconButton>
              </span>
            </Tooltip>
          </>
        )}
        {/* At the right-hand end, on the map's side - like the tool panel's,
            on its own map side. */}
        <Tooltip title={label}>
          <IconButton
            size="small"
            color="inherit"
            aria-label={label}
            aria-expanded={isExpanded}
            // Above react-mosaic's divider (z-index 1, and a later sibling
            // of the tiles, so otherwise painted on top), whose grab area
            // overlaps this button's edge while the panel is collapsed: a
            // press there would start a resize drag instead of a click.
            sx={{ zIndex: 2 }}
            onClick={() => {
              onToggleExpanded(!isExpanded);
            }}
          >
            {/* Pointing the way the panel will move. */}
            {isExpanded ? <ArrowBackIos /> : <ArrowForwardIos />}
          </IconButton>
        </Tooltip>
      </div>
      <AdagucAddDataDialog
        isDialogOpen={isAddDataOpen}
        onDialogOpen={setIsAddDataOpen}
      />
      <Dialog
        open={isConfirmingRemoveAll}
        onClose={closeRemoveAll}
        aria-labelledby="remove-all-layers-title"
      >
        <DialogTitle id="remove-all-layers-title">
          Remove all layers?
        </DialogTitle>
        <DialogContent>
          <DialogContentText>
            {layerCount === 1
              ? 'The layer on the map will be removed.'
              : `All ${layerCount} layers on the map will be removed.`}
          </DialogContentText>
        </DialogContent>
        <DialogActions>
          <Button onClick={closeRemoveAll}>Cancel</Button>
          <Button
            color="error"
            onClick={() => {
              dispatch(actions.removeAllLayers({ mapId }));
              closeRemoveAll();
            }}
          >
            Remove all
          </Button>
        </DialogActions>
      </Dialog>
      {/* Hidden rather than unmounted while collapsed, so nothing in it
          (e.g. an open layer details dialog) starts over on expanding. */}
      <div
        style={{
          flex: 1,
          minHeight: 0,
          display: isExpanded ? 'block' : 'none',
        }}
      >
        <SortableLayerList mapId={mapId} />
      </div>
    </div>
  );
};

export default LayerPanel;
