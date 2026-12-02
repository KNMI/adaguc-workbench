import * as React from 'react';
import { InputAdornment, ListSubheader, TextField } from '@mui/material';
import SearchIcon from '@mui/icons-material/Search';

interface MenuFilterFieldProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
}

// A filter field at the top of an open Select's menu: focused as the menu
// opens, and staying in view while the list scrolls under it. Keys typed
// in it stay in it - the menu would otherwise take them to jump to an item
// starting with that letter - except Escape, which still closes the menu.
const MenuFilterField = ({
  label,
  value,
  onChange,
}: MenuFilterFieldProps): React.ReactElement => (
  <ListSubheader
    sx={{ py: 1, lineHeight: 'normal', bgcolor: 'background.paper' }}
  >
    <TextField
      // eslint-disable-next-line jsx-a11y/no-autofocus
      autoFocus
      fullWidth
      size="small"
      placeholder="Filter"
      value={value}
      onChange={(event) => {
        onChange(event.target.value);
      }}
      onKeyDown={(event) => {
        if (event.key !== 'Escape') {
          event.stopPropagation();
        }
      }}
      slotProps={{
        htmlInput: { 'aria-label': label },
        input: {
          startAdornment: (
            <InputAdornment position="start">
              <SearchIcon fontSize="small" />
            </InputAdornment>
          ),
        },
      }}
    />
  </ListSubheader>
);

export default MenuFilterField;
