import * as React from 'react';
import { Box, IconButton, Tooltip } from '@mui/material';
import AddDataIcon from '@mui/icons-material/LibraryAdd';
import SharePermalinkIcon from '@mui/icons-material/Share';
import { useAppSelector } from '../store/store';
import AdagucAboutDialog from './AdagucAboutDialog';
import AdagucAddDataDialog from './AdagucAddDataDialog';
import AdagucCreatePermalinkDialog from './AdagucCreatePermalinkDialog';

// The top bar's main buttons (Add data, Share permalink, About), floating
// on the map while that bar is hidden: when both side panels are collapsed
// (see ReduxMap). Like the animation's time label, a plain DOM child of the
// map view.
const MapActions = (): React.ReactElement | null => {
  const isBarHidden = useAppSelector(
    (state) =>
      !(state.viewer.layerPanelIsExpanded ?? true) &&
      !(state.viewer.toolsPanelIsExpanded ?? true),
  );
  const [isAddDataOpen, setIsAddDataOpen] = React.useState(false);
  const [isPermalinkOpen, setIsPermalinkOpen] = React.useState(false);
  const [isAboutOpen, setIsAboutOpen] = React.useState(false);
  if (!isBarHidden) {
    return null;
  }
  const buttonSx = { color: 'rgba(0, 0, 0, 0.7)' };
  return (
    <>
      <AdagucAddDataDialog
        isDialogOpen={isAddDataOpen}
        onDialogOpen={setIsAddDataOpen}
      />
      <AdagucCreatePermalinkDialog
        isDialogOpen={isPermalinkOpen}
        onDialogOpen={setIsPermalinkOpen}
      />
      <AdagucAboutDialog
        isDialogOpen={isAboutOpen}
        onDialogOpen={setIsAboutOpen}
      />
      <Box
        role="toolbar"
        aria-label="Map actions"
        sx={{
          display: 'flex',
          alignItems: 'center',
          gap: 0.25,
          p: 0.5,
          borderRadius: '10px',
          background: 'rgba(255, 255, 255, 0.85)',
          boxShadow: '0 1px 4px rgba(0, 0, 0, 0.15)',
          pointerEvents: 'auto',
        }}
      >
        <Tooltip title="Add data">
          <IconButton
            aria-label="Add data"
            sx={buttonSx}
            onClick={() => {
              setIsAddDataOpen(true);
            }}
          >
            <AddDataIcon />
          </IconButton>
        </Tooltip>
        <Tooltip title="Share permalink">
          <IconButton
            aria-label="Share permalink"
            sx={buttonSx}
            onClick={() => {
              setIsPermalinkOpen(true);
            }}
          >
            <SharePermalinkIcon />
          </IconButton>
        </Tooltip>
        <Tooltip title="About Adaguc Workbench (AWB)">
          <IconButton
            aria-label="About Adaguc Workbench"
            onClick={() => {
              setIsAboutOpen(true);
            }}
          >
            <Box
              component="img"
              src="./adaguc-globe.png"
              alt="ADAGUC"
              sx={{ width: 24, height: 24 }}
            />
          </IconButton>
        </Tooltip>
      </Box>
    </>
  );
};

export default MapActions;
