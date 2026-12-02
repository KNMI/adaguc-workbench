import * as React from 'react';
import {
  Box,
  Card,
  CardActionArea,
  CardContent,
  Chip,
  Skeleton,
  Stack,
  Typography,
} from '@mui/material';
import ImageNotSupportedOutlinedIcon from '@mui/icons-material/ImageNotSupportedOutlined';
import WMSServiceInput from './WMSServiceInput';
import {
  FilterField,
  matchesFilter,
} from './SideTools/autowms/AutoWMSExplorerList';
import {
  AddDataEntry,
  PREVIEW_HEIGHT,
  PREVIEW_WIDTH,
  addDataCategories,
  addDataEntries,
  getAddDataEntryKey,
  getAddDataPreview,
  getAddDataSearchText,
  isAddDataView,
} from '../utils/addDataCatalog';

// The dataset's own layers, over land and sea - plain GetMap images on top
// of each other (see getAddDataPreview), rather than a live map per card:
// only loaded once scrolled into view, and nothing to set up or tear down.
// A placeholder shows until those layers are in, and gives way to "No
// preview" if one of them can't be had.
const DatasetPreview = ({
  entry,
}: {
  entry: AddDataEntry;
}): React.ReactElement => {
  const preview = React.useMemo(() => getAddDataPreview(entry), [entry]);
  const [loadedCount, setLoadedCount] = React.useState(0);
  const [failed, setFailed] = React.useState(false);
  const imageStyle: React.CSSProperties = {
    position: 'absolute',
    inset: 0,
    width: '100%',
    height: '100%',
    objectFit: 'cover',
  };
  const isLoading = !failed && loadedCount < preview.layers.length;
  return (
    <Box
      sx={{
        position: 'relative',
        aspectRatio: `${PREVIEW_WIDTH} / ${PREVIEW_HEIGHT}`,
        overflow: 'hidden',
        bgcolor: 'action.hover',
      }}
    >
      <img src={preview.background} alt="" loading="lazy" style={imageStyle} />
      {preview.layers.map(({ url, opacity }) => (
        <img
          key={url}
          src={url}
          alt=""
          loading="lazy"
          style={{ ...imageStyle, opacity }}
          data-testid="add-data-preview-layer"
          onLoad={() => {
            setLoadedCount((count) => count + 1);
          }}
          // Also when the server answers with an error document instead
          // of an image.
          onError={() => {
            setFailed(true);
          }}
        />
      ))}
      {isLoading && (
        <Skeleton
          variant="rectangular"
          animation="wave"
          sx={{ ...imageStyle, height: '100%', bgcolor: 'transparent' }}
        />
      )}
      {failed && (
        <Stack
          spacing={0.5}
          sx={{
            ...imageStyle,
            alignItems: 'center',
            justifyContent: 'center',
            bgcolor: 'rgba(0, 0, 0, 0.45)',
            color: 'common.white',
          }}
        >
          <ImageNotSupportedOutlinedIcon fontSize="small" />
          <Typography variant="caption">No preview</Typography>
        </Stack>
      )}
      <Chip
        label={entry.updates}
        size="small"
        sx={{
          position: 'absolute',
          left: 8,
          top: 8,
          height: 22,
          fontSize: 11,
          bgcolor: 'rgba(255, 255, 255, 0.9)',
          color: 'rgba(0, 0, 0, 0.87)',
        }}
      />
    </Box>
  );
};

const DatasetCard = ({
  entry,
  onAdd,
}: {
  entry: AddDataEntry;
  onAdd: (entry: AddDataEntry) => void;
}): React.ReactElement => (
  <Card variant="outlined" sx={{ borderRadius: 2 }}>
    <CardActionArea
      aria-label={`${isAddDataView(entry) ? 'Open' : 'Add'} ${entry.title} (${entry.subtitle})`}
      onClick={() => {
        onAdd(entry);
      }}
      sx={{ height: '100%' }}
    >
      <DatasetPreview entry={entry} />
      <CardContent sx={{ py: 1.25, px: 1.5 }}>
        <Typography variant="subtitle2" component="h4" noWrap>
          {entry.title}
        </Typography>
        <Typography variant="caption" color="text.secondary" noWrap>
          {entry.subtitle}
        </Typography>
      </CardContent>
    </CardActionArea>
  </Card>
);

export interface AddDataComponentProps {
  handleAddData: (entry: AddDataEntry) => void;
  // Called once a url typed into the custom-service field has been
  // successfully routed (added as a layer, or opened in the AutoWMS
  // panel) - lets the dialog this is shown in close itself.
  onServiceHandled?: () => void;
}

// The "Add data" dialog's contents: a field for any WMS or AutoWMS url (or
// permalink), and cards for KNMI's live datasets (see addDataCatalog), by
// category, each adding its layer to the map - or, for a whole map,
// setting the map up as that.
const AddDataComponent = ({
  handleAddData,
  onServiceHandled,
}: AddDataComponentProps): React.ReactElement<AddDataComponentProps> => {
  const [filter, setFilter] = React.useState('');
  const sections = addDataCategories
    .map((category) => ({
      ...category,
      entries: addDataEntries.filter(
        (entry) =>
          entry.category === category.id &&
          matchesFilter(
            filter,
            `${category.title} ${getAddDataSearchText(entry)}`,
          ),
      ),
    }))
    .filter((section) => section.entries.length > 0);

  return (
    <Stack spacing={2}>
      <Box>
        <Typography variant="subtitle2" component="h3" gutterBottom>
          From a url
        </Typography>
        <WMSServiceInput
          placeholder="Add a WMS or AutoWMS service, or open a permalink"
          sx={{ width: '100%' }}
          onHandled={onServiceHandled}
        />
      </Box>
      <Box sx={{ mx: -1.5 }}>
        <FilterField
          label="Filter datasets"
          clearLabel="Clear dataset filter"
          value={filter}
          onChange={setFilter}
        />
      </Box>
      {sections.length === 0 && (
        <Typography variant="body2" color="text.secondary">
          No datasets match &quot;{filter}&quot;.
        </Typography>
      )}
      {sections.map((section) => (
        <Box component="section" key={section.id}>
          <Typography variant="subtitle1" component="h3">
            {section.title}
          </Typography>
          <Typography variant="body2" color="text.secondary" sx={{ mb: 1.25 }}>
            {section.description}
          </Typography>
          <Box
            sx={{
              display: 'grid',
              gap: 1.5,
              gridTemplateColumns: 'repeat(auto-fill, minmax(220px, 1fr))',
            }}
          >
            {section.entries.map((entry) => (
              <DatasetCard
                key={getAddDataEntryKey(entry)}
                entry={entry}
                onAdd={handleAddData}
              />
            ))}
          </Box>
        </Box>
      ))}
    </Stack>
  );
};

export default AddDataComponent;
