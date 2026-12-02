import * as React from 'react';
import {
  Box,
  FormControl,
  IconButton,
  InputLabel,
  MenuItem,
  Select,
  SelectChangeEvent,
  Tooltip,
} from '@mui/material';
import ChevronLeftIcon from '@mui/icons-material/ChevronLeft';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import { Style } from '@opengeoweb/webmap';
import { matchesFilter } from '../../utils/matchesFilter';
import MenuFilterField from './MenuFilterField';

interface WMSStyleSelectorProps {
  styleName: string;
  styles: Style[];
  onSelectStyle: (styleName: string) => void;
}

const WMSStyleSelector = ({
  styleName,
  styles,
  onSelectStyle,
}: WMSStyleSelectorProps): React.ReactElement<WMSStyleSelectorProps> => {
  // Typed into the field at the top of the open list; empty again each time
  // it opens.
  const [filter, setFilter] = React.useState('');
  const handleChange = (event: SelectChangeEvent<string>) => {
    // Not for the filter field: it has no value.
    if (event.target.value) {
      onSelectStyle(event.target.value);
    }
  };

  // Only the layer's own styles: the store (changeLayerStyle) replaces any
  // other name with the first of them, so an extra "default" entry next to
  // them could never actually be selected - cycling back from the first
  // style landed on it, and so straight back on the first style, as if
  // nothing happened. "default" only stands in for a layer without any
  // styles, just as the store uses it then.
  const styleList: Style[] =
    styles && styles.length
      ? styles
      : [{ name: 'default', title: 'default', legendURL: '', abstract: '' }];
  const selectedStyleName = styleName || styleList[0].name;
  const currentIndex = styleList.findIndex((l) => l.name === selectedStyleName);
  const canCycle = styleList.length > 1;

  // Cycles through the style list, wrapping around at either end.
  const goToStyleAtOffset = (offset: number): void => {
    if (!canCycle) {
      return;
    }
    const baseIndex = currentIndex === -1 ? 0 : currentIndex;
    const nextIndex =
      (baseIndex + offset + styleList.length) % styleList.length;
    onSelectStyle(styleList[nextIndex].name);
  };

  return (
    <Box
      sx={{
        height: '100%',
        width: '100%',
        display: 'flex',
        alignItems: 'center',
        gap: 0.5,
      }}
    >
      <FormControl size="small" sx={{ flexGrow: 1, minWidth: 0 }}>
        <InputLabel size="small">Style</InputLabel>
        <Select
          size="small"
          value={selectedStyleName}
          label="Style"
          onChange={handleChange}
          // Cleared on opening too, not only on closing: that's when it
          // has to be empty, whatever the closing did.
          onOpen={() => {
            setFilter('');
          }}
          onClose={() => {
            setFilter('');
          }}
          // The filter field takes focus, rather than the selected style.
          MenuProps={{ autoFocus: false }}
          renderValue={() =>
            currentIndex !== -1
              ? `(${currentIndex + 1}/${styleList.length}) ${styleList[currentIndex].title}`
              : selectedStyleName
          }
        >
          <MenuFilterField
            label="Filter styles"
            value={filter}
            onChange={setFilter}
          />
          {styleList.map((l, i) => {
            const isShown = matchesFilter(filter, `${l.title} ${l.name}`);
            // The selected style stays in the list, hidden, when filtered
            // out: Select needs an item for its value.
            if (!isShown && l.name !== selectedStyleName) {
              return null;
            }
            return (
              <MenuItem
                key={`${l.name}i${i}`}
                value={l.name}
                sx={isShown ? undefined : { display: 'none' }}
              >
                {l.title} - {l.name}
              </MenuItem>
            );
          })}
        </Select>
      </FormControl>
      <Tooltip title="Previous style">
        <span>
          <IconButton
            size="small"
            aria-label="Previous style"
            disabled={!canCycle}
            onClick={() => {
              goToStyleAtOffset(-1);
            }}
          >
            <ChevronLeftIcon fontSize="small" />
          </IconButton>
        </span>
      </Tooltip>
      <Tooltip title="Next style">
        <span>
          <IconButton
            size="small"
            aria-label="Next style"
            disabled={!canCycle}
            onClick={() => {
              goToStyleAtOffset(1);
            }}
          >
            <ChevronRightIcon fontSize="small" />
          </IconButton>
        </span>
      </Tooltip>
    </Box>
  );
};

export default WMSStyleSelector;
