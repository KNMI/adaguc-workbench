import * as React from 'react';
import {
  Dialog,
  DialogContent,
  DialogTitle,
  IconButton,
  ListItemIcon,
  ListItemText,
  Menu,
  MenuItem,
  Stack,
  Tooltip,
  Typography,
} from '@mui/material';
import CloseIcon from '@mui/icons-material/Close';
import ShareIcon from '@mui/icons-material/Share';
import EmailIcon from '@mui/icons-material/Email';
import WhatsAppIcon from '@mui/icons-material/WhatsApp';
import TwitterIcon from '@mui/icons-material/Twitter';

import { makePermaLink } from './handleWindowLocationQueryString';
import { CopyToClipBoard } from './CopyToClipBoard';
import { useAppSelector } from '../store/store';
import { MAP_ID } from '../store/mapId';
import {
  ViewerState,
  AdagucBaseLayer,
  AdagucMap,
  AdagucQuerySubTab,
  AdagucToolTab,
  DEFAULT_QUERY_SUB_TAB,
  DEFAULT_TOOL_TAB,
} from '../store/types';
import { readStoredColorScheme } from '../utils/riskProfileColorChoice';

const SHARE_TITLE = 'Adaguc Workbench';

interface AdagucCreatePermalinkDialogProps {
  isDialogOpen: boolean;
  onDialogOpen: (open: boolean) => void;
}
const AdagucCreatePermalinkDialog = ({
  isDialogOpen,
  onDialogOpen,
}: AdagucCreatePermalinkDialogProps): React.ReactElement => {
  const map = useAppSelector(
    (state: ViewerState): AdagucMap => state?.viewer?.maps[MAP_ID],
  );
  const baseLayers = useAppSelector(
    (state: ViewerState): AdagucBaseLayer[] => state?.viewer?.baseLayers,
  );
  const layerPanelIsExpanded = useAppSelector(
    (state: ViewerState): boolean =>
      state?.viewer?.layerPanelIsExpanded ?? true,
  );
  const toolsPanelIsExpanded = useAppSelector(
    (state: ViewerState): boolean =>
      state?.viewer?.toolsPanelIsExpanded ?? true,
  );
  const layerPanelWidth = useAppSelector(
    (state: ViewerState): number | undefined => state?.viewer?.layerPanelWidth,
  );
  const toolsPanelWidth = useAppSelector(
    (state: ViewerState): number | undefined => state?.viewer?.toolsPanelWidth,
  );
  const toolTab = useAppSelector(
    (state: ViewerState): AdagucToolTab =>
      state?.viewer?.toolTab ?? DEFAULT_TOOL_TAB,
  );
  const querySubTab = useAppSelector(
    (state: ViewerState): AdagucQuerySubTab =>
      state?.viewer?.querySubTab ?? DEFAULT_QUERY_SUB_TAB,
  );
  const riskProfileColors = useAppSelector(
    (state: ViewerState): string | undefined =>
      state?.viewer?.riskProfileColors,
  );
  // Only while open: the dialog is always mounted, and this would otherwise
  // run on every change to the map.
  const link = isDialogOpen
    ? makePermaLink(
        map,
        baseLayers,
        {
          layers: layerPanelIsExpanded,
          tools: toolsPanelIsExpanded,
          widths: { layers: layerPanelWidth, tools: toolsPanelWidth },
        },
        {
          tab: toolTab,
          subTab: querySubTab,
          // The colours the charts show: those picked or brought by a
          // link, or else the ones this browser remembers.
          riskProfileColors: riskProfileColors ?? readStoredColorScheme().id,
        },
      )
    : '';

  // Anchors the fallback share menu (Email/WhatsApp/X) below - only shown
  // on browsers without the native Web Share API, which most desktop
  // browsers (Linux ones especially) still lack, even though it's long
  // been standard on mobile.
  const [shareMenuAnchor, setShareMenuAnchor] =
    React.useState<HTMLElement | null>(null);
  const closeShareMenu = (): void => setShareMenuAnchor(null);

  const handleShareClick = (event: React.MouseEvent<HTMLElement>): void => {
    if (navigator.share) {
      // Opens the OS's own native share sheet (Mail, Messages, social
      // apps, nearby-share, ...) - whatever's actually installed, rather
      // than this app guessing. Rejects with an AbortError when the user
      // just closes the sheet without picking anything, which isn't a
      // real failure worth logging.
      navigator.share({ title: SHARE_TITLE, url: link }).catch((error) => {
        if ((error as DOMException)?.name !== 'AbortError') {
          // eslint-disable-next-line no-console
          console.error(error);
        }
      });
      return;
    }
    setShareMenuAnchor(event.currentTarget);
  };

  return (
    <Dialog
      open={isDialogOpen}
      onClose={() => {
        onDialogOpen(false);
      }}
      maxWidth="lg"
      fullWidth
    >
      <DialogTitle>Permalink</DialogTitle>{' '}
      <IconButton
        aria-label="close"
        onClick={() => {
          onDialogOpen(false);
        }}
        sx={{
          position: 'absolute',
          right: 8,
          top: 8,
          color: (theme) => theme.palette.grey[500],
        }}
      >
        <CloseIcon />
      </IconButton>
      <DialogContent>
        <Stack spacing={1.5} sx={{ alignItems: 'flex-start' }}>
          <Stack
            direction="row"
            spacing={0.5}
            sx={{ alignItems: 'center', minWidth: 0 }}
          >
            <CopyToClipBoard info="link" text={link} />
            <Typography
              component="a"
              variant="body2"
              target="_blank"
              rel="noreferrer"
              href={link}
              sx={{ wordBreak: 'break-all' }}
            >
              {link}
            </Typography>
          </Stack>
          <Stack direction="row" spacing={1} sx={{ alignItems: 'center' }}>
            <Typography variant="body2" color="text.secondary">
              Share:
            </Typography>
            <Tooltip title="Share">
              <IconButton
                aria-label="share"
                size="small"
                onClick={handleShareClick}
                sx={{
                  border: '1px solid',
                  borderColor: 'divider',
                  bgcolor: 'background.paper',
                }}
              >
                <ShareIcon fontSize="small" />
              </IconButton>
            </Tooltip>
          </Stack>
        </Stack>
        <Menu
          anchorEl={shareMenuAnchor}
          open={!!shareMenuAnchor}
          onClose={closeShareMenu}
        >
          <MenuItem
            component="a"
            href={`mailto:?subject=${encodeURIComponent(
              SHARE_TITLE,
            )}&body=${encodeURIComponent(link)}`}
            onClick={closeShareMenu}
          >
            <ListItemIcon>
              <EmailIcon fontSize="small" />
            </ListItemIcon>
            <ListItemText>Email</ListItemText>
          </MenuItem>
          <MenuItem
            component="a"
            target="_blank"
            rel="noreferrer"
            href={`https://wa.me/?text=${encodeURIComponent(link)}`}
            onClick={closeShareMenu}
          >
            <ListItemIcon>
              <WhatsAppIcon fontSize="small" />
            </ListItemIcon>
            <ListItemText>WhatsApp</ListItemText>
          </MenuItem>
          <MenuItem
            component="a"
            target="_blank"
            rel="noreferrer"
            href={`https://twitter.com/intent/tweet?url=${encodeURIComponent(
              link,
            )}`}
            onClick={closeShareMenu}
          >
            <ListItemIcon>
              <TwitterIcon fontSize="small" />
            </ListItemIcon>
            <ListItemText>X (Twitter)</ListItemText>
          </MenuItem>
        </Menu>
      </DialogContent>
    </Dialog>
  );
};
export default AdagucCreatePermalinkDialog;
