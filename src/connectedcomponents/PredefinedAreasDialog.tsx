import * as React from 'react';
import {
  Box,
  Card,
  CardActionArea,
  CardContent,
  Dialog,
  DialogContent,
  DialogTitle,
  IconButton,
  Skeleton,
  Stack,
  Tooltip,
  Typography,
} from '@mui/material';
import CloseIcon from '@mui/icons-material/Close';
import { get as getOlProjection } from 'ol/proj';
import { LayerType } from '@opengeoweb/webmap';
import { actions, useAppDispatch, useAppSelector } from '../store/store';
import { MAP_ID } from '../store/mapId';
import {
  PredefinedArea,
  THUMBNAIL_HEIGHT,
  THUMBNAIL_WIDTH,
  getPredefinedAreaThumbnail,
  predefinedAreaGroups,
  predefinedAreas,
} from '../utils/predefinedAreas';
import { projections } from '../utils/projections';
import { registerExtraProjections } from '../utils/registerExtraProjections';

export interface PredefinedAreasDialogProps {
  isDialogOpen: boolean;
  onDialogOpen: (open: boolean) => void;
}

// Runs once, as soon as this module loads (AdagucAppBar always mounts this
// dialog), well before the user can click any preset.
registerExtraProjections();

// The projection's name, without the notes some carry after " -- ".
const getProjectionName = (srs: string): string | undefined =>
  projections[srs]?.name.split(' -- ')[0];

// The area's coastlines and borders (see getPredefinedAreaThumbnail), with
// a placeholder until they're in.
const AreaThumbnail = ({
  area,
}: {
  area: PredefinedArea;
}): React.ReactElement => {
  const thumbnail = React.useMemo(
    () => getPredefinedAreaThumbnail(area),
    [area],
  );
  const [isLoading, setIsLoading] = React.useState(true);
  const imageStyle: React.CSSProperties = {
    position: 'absolute',
    inset: 0,
    width: '100%',
    height: '100%',
  };
  return (
    <Box
      sx={{
        position: 'relative',
        aspectRatio: `${THUMBNAIL_WIDTH} / ${THUMBNAIL_HEIGHT}`,
        overflow: 'hidden',
        bgcolor: 'grey.100',
      }}
    >
      {thumbnail.background && (
        <img
          src={thumbnail.background}
          alt=""
          loading="lazy"
          style={imageStyle}
        />
      )}
      <img
        src={thumbnail.borders}
        alt=""
        loading="lazy"
        style={imageStyle}
        onLoad={() => {
          setIsLoading(false);
        }}
        onError={() => {
          setIsLoading(false);
        }}
      />
      {isLoading && (
        <Skeleton
          variant="rectangular"
          animation="wave"
          sx={{ ...imageStyle, height: '100%', bgcolor: 'transparent' }}
        />
      )}
    </Box>
  );
};

const AreaCard = ({
  area,
  onSelect,
}: {
  area: PredefinedArea;
  onSelect: (area: PredefinedArea) => void;
}): React.ReactElement => {
  // OpenLayers can only build a View for an srs proj4 actually has a
  // definition for (see registerExtraProjections) - without one, ol/proj's
  // get() returns null, and View construction throws trying to read its
  // extent. Rather than crash on click, disable whichever preset that's
  // still true for (this self-heals the moment a definition is added).
  const isAvailable = getOlProjection(area.srs) !== null;
  const projectionName = getProjectionName(area.srs);
  const card = (
    <Card
      variant="outlined"
      sx={{ borderRadius: 2, opacity: isAvailable ? 1 : 0.45 }}
    >
      <CardActionArea
        aria-label={area.title}
        disabled={!isAvailable}
        aria-disabled={!isAvailable}
        onClick={() => {
          onSelect(area);
        }}
        sx={{ height: '100%' }}
      >
        <AreaThumbnail area={area} />
        <CardContent sx={{ py: 1.25, px: 1.5 }}>
          <Typography variant="subtitle2" component="h4" noWrap>
            {area.title}
          </Typography>
          <Typography
            variant="caption"
            color="text.secondary"
            component="div"
            noWrap
            title={projectionName}
          >
            <span>{area.srs}</span>
            {projectionName && ` · ${projectionName}`}
          </Typography>
        </CardContent>
      </CardActionArea>
    </Card>
  );
  return isAvailable ? (
    card
  ) : (
    <Tooltip title={`${area.srs} isn't available in this viewer yet`}>
      <span>{card}</span>
    </Tooltip>
  );
};

// Ported from adaguc-viewer's MapTypeSelector panel: preset srs/bbox
// combinations (see utils/predefinedAreas.ts) the user can jump the map
// straight to, instead of manually picking a projection and area - as
// cards, by kind of area.
const PredefinedAreasDialog = ({
  isDialogOpen,
  onDialogOpen,
}: PredefinedAreasDialogProps): React.ReactElement => {
  const dispatch = useAppDispatch();
  const mapId = MAP_ID;
  const baseLayers = useAppSelector((state) => state.viewer.baseLayers);

  const handleSelectArea = (area: PredefinedArea): void => {
    dispatch(
      actions.requestSetProjection({
        mapId,
        srs: area.srs,
        bbox: area.bbox,
      }),
    );
    if (area.baseMap) {
      baseLayers
        .filter((baseLayer) => baseLayer.layerType === LayerType.baseLayer)
        .forEach((baseLayer) => {
          dispatch(
            actions.setBaseLayerEnabled({
              id: baseLayer.id,
              enabled: baseLayer.id === area.baseMap,
            }),
          );
        });
    }
    onDialogOpen(false);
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
            Predefined areas
          </Typography>
          <Typography variant="body2" color="text.secondary">
            Move the map to an area, in the projection that suits it.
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
      <DialogContent dividers sx={{ maxHeight: '75vh' }}>
        <Stack spacing={2.5}>
          {predefinedAreaGroups.map((group) => (
            <Box component="section" key={group.id}>
              <Typography variant="subtitle1" component="h3" sx={{ mb: 1.25 }}>
                {group.title}
              </Typography>
              <Box
                sx={{
                  display: 'grid',
                  gap: 1.5,
                  gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))',
                }}
              >
                {predefinedAreas
                  .filter((area) => area.group === group.id)
                  .map((area) => (
                    <AreaCard
                      key={area.title}
                      area={area}
                      onSelect={handleSelectArea}
                    />
                  ))}
              </Box>
            </Box>
          ))}
        </Stack>
      </DialogContent>
    </Dialog>
  );
};

export default PredefinedAreasDialog;
