import * as React from 'react';
import {
  Dialog,
  DialogContent,
  DialogTitle,
  IconButton,
  Stack,
  Typography,
} from '@mui/material';
import CloseIcon from '@mui/icons-material/Close';
import AddDataComponent from './AddDataComponent';
import { AddDataEntry, isAddDataView } from '../utils/addDataCatalog';
import { applyPermalink } from './handleWindowLocationQueryString';
import { useAppDispatch } from '../store/store';
import { MAP_ID } from '../store/mapId';
import { thunks } from '../store/thunks';

interface AdagucAddDataDialogProps {
  isDialogOpen: boolean;
  onDialogOpen: (open: boolean) => void;
}
const AdagucAddDataDialog = ({
  isDialogOpen,
  onDialogOpen,
}: AdagucAddDataDialogProps): React.ReactElement => {
  const dispatch = useAppDispatch();
  const mapId = MAP_ID;

  const handleAddData = (entry: AddDataEntry) => {
    onDialogOpen(false);
    if (isAddDataView(entry)) {
      applyPermalink(mapId, dispatch, entry.view, { replaceLayers: true });
      return;
    }
    dispatch(
      thunks.addLayer({
        mapId,
        serviceUrl: entry.service,
        name: entry.layer,
        styleName: entry.style,
        announce: true,
      }),
    )
      .unwrap()
      .catch((e) => {
        // eslint-disable-next-line no-console
        console.warn(e);
      });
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
      <DialogTitle component="div" sx={{ pr: 6 }}>
        <Stack spacing={0.25}>
          <Typography variant="h6" component="h2">
            Add data
          </Typography>
          <Typography variant="body2" color="text.secondary">
            Live datasets from KNMI, or any WMS service of your own.
          </Typography>
        </Stack>
        <IconButton
          aria-label="close"
          onClick={() => {
            onDialogOpen(false);
          }}
          sx={{ position: 'absolute', right: 8, top: 8 }}
        >
          <CloseIcon />
        </IconButton>
      </DialogTitle>
      <DialogContent dividers sx={{ height: '70vh' }}>
        <AddDataComponent
          handleAddData={handleAddData}
          onServiceHandled={() => {
            onDialogOpen(false);
          }}
        />
      </DialogContent>
    </Dialog>
  );
};
export default AdagucAddDataDialog;
