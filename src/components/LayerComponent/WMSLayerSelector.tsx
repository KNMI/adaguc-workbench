import * as React from 'react';
import {
  Box,
  FormControl,
  IconButton,
  InputLabel,
  MenuItem,
  Select,
  Tooltip,
  Typography,
} from '@mui/material';
import ChevronLeftIcon from '@mui/icons-material/ChevronLeft';
import ChevronRightIcon from '@mui/icons-material/ChevronRight';
import { SimpleTreeView } from '@mui/x-tree-view/SimpleTreeView';
import { TreeItem } from '@mui/x-tree-view/TreeItem';
import { LayerTree, generateLayerId } from '@opengeoweb/webmap';
import {
  useQueryGetWMSLayers,
  useQueryGetWMSLayersTree,
} from '@opengeoweb/webmap-react';
import { matchesFilter } from '../../utils/matchesFilter';
import MenuFilterField from '../WMSComponents/MenuFilterField';

interface WMSLayerSelectorProps {
  layerName: string;
  serviceUrl: string;
  onSelectLayer: (layerName: string) => void;
}

interface MakeTreeProps {
  tree: LayerTree | null;
}
const MakeTree = ({
  tree,
}: MakeTreeProps): React.ReactElement<MakeTreeProps> | null => {
  if (!tree) return null;
  const { children, name: layerName, title } = tree;
  if (children && children.length > 0) {
    return (
      <TreeItem
        itemId={tree.name || tree.title || generateLayerId()}
        label={tree.title}
        aria-expanded
      >
        {children.map((child) => {
          return (
            <MakeTree
              key={child.name || child.title || generateLayerId()}
              tree={child}
            />
          );
        })}
      </TreeItem>
    );
  }
  return (
    <TreeItem
      itemId={layerName || title || generateLayerId()}
      key={layerName}
      label={`${title}`}
    />
  );
};

// The part of the tree that matches the filter: the layers and groups
// whose title or name does (a group with everything in it), and the groups
// leading to them. The root - the service itself - always stays.
const filterLayerTree = (tree: LayerTree, filter: string): LayerTree => {
  const filterNode = (node: LayerTree): LayerTree | null => {
    if (matchesFilter(filter, `${node.title} ${node.name ?? ''}`)) {
      return node;
    }
    const children = node.children
      .map(filterNode)
      .filter((child): child is LayerTree => child !== null);
    return children.length > 0 ? { ...node, children } : null;
  };
  return {
    ...tree,
    children: tree.children
      .map(filterNode)
      .filter((child): child is LayerTree => child !== null),
  };
};

// The item ids MakeTree gives the groups in a tree.
const getGroupIds = (tree: LayerTree): string[] => {
  if (tree.children.length === 0) {
    return [];
  }
  const id = tree.name || tree.title;
  return [...(id ? [id] : []), ...tree.children.flatMap(getGroupIds)];
};

const WMSLayerSelector = ({
  layerName,
  serviceUrl,
  onSelectLayer,
}: WMSLayerSelectorProps): React.ReactElement<WMSLayerSelectorProps> | null => {
  const tree = useQueryGetWMSLayersTree(serviceUrl);
  const layers = useQueryGetWMSLayers(serviceUrl);
  const [expandedItems, setExpandedItems] = React.useState<string[]>([]);
  const [menuOpen, setMenuOpen] = React.useState<boolean>(false);
  // Typed into the field at the top of the open menu; empty again each
  // time it opens.
  const [filter, setFilter] = React.useState('');
  const isFiltering = filter.trim().length > 0;
  const shownTree = tree && isFiltering ? filterLayerTree(tree, filter) : tree;

  const handleSelectedItemsChange = (
    _event: React.SyntheticEvent | null,
    selected: string | null,
  ) => {
    const selectedLayer = layers.find((lins) => lins.name === selected);
    if (selectedLayer && selectedLayer.name) {
      setMenuOpen(false);
      onSelectLayer(selectedLayer.name);
    }
  };

  const handleExpandedItemsChange = (
    _event: React.SyntheticEvent | null,
    itemIds: string[],
  ) => {
    setExpandedItems(itemIds);
  };

  React.useEffect((): void => {
    if (tree?.title) {
      setExpandedItems([tree.title]);
    }
  }, [tree?.title]);

  if (!serviceUrl) {
    return null;
  }

  const selectedLayer = layers.find((lins) => lins.name === layerName);
  const currentIndex = layers.findIndex((lins) => lins.name === layerName);
  const canCycle = layers.length > 1;

  // Cycles through the flat layer list (not the tree structure shown when
  // the dropdown is open), wrapping around at either end.
  const goToLayerAtOffset = (offset: number): void => {
    if (!canCycle) {
      return;
    }
    const baseIndex = currentIndex === -1 ? 0 : currentIndex;
    const nextIndex = (baseIndex + offset + layers.length) % layers.length;
    const nextLayer = layers[nextIndex];
    if (nextLayer?.name) {
      onSelectLayer(nextLayer.name);
    }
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
        <InputLabel size="small">Layer</InputLabel>
        <Select
          size="small"
          value={layerName}
          label="Layer"
          onChange={() => {}}
          open={menuOpen}
          onOpen={() => {
            setMenuOpen(true);
            setFilter('');
          }}
          onClose={() => {
            setMenuOpen(false);
            setFilter('');
          }}
          // The filter field takes focus, rather than the selected layer.
          MenuProps={{ autoFocus: false }}
          renderValue={() =>
            currentIndex !== -1
              ? `(${currentIndex + 1}/${layers.length}) ${selectedLayer?.title ?? layerName}`
              : (selectedLayer?.title ?? layerName)
          }
        >
          <MenuItem
            style={{ display: 'none' }}
            key={layerName}
            value={layerName}
          >
            {selectedLayer?.title}
          </MenuItem>
          <MenuFilterField
            label="Filter layers"
            value={filter}
            onChange={setFilter}
          />
          {isFiltering && shownTree?.children.length === 0 ? (
            <Typography
              variant="body2"
              color="text.secondary"
              sx={{ px: 2, py: 1 }}
            >
              No layers match &quot;{filter}&quot;.
            </Typography>
          ) : (
            <SimpleTreeView
              selectedItems={layerName}
              // Every group that's left open, while filtering.
              expandedItems={
                isFiltering && shownTree
                  ? getGroupIds(shownTree)
                  : expandedItems
              }
              onSelectedItemsChange={handleSelectedItemsChange}
              onExpandedItemsChange={handleExpandedItemsChange}
            >
              <MakeTree tree={shownTree} />
            </SimpleTreeView>
          )}
        </Select>
      </FormControl>
      <Tooltip title="Previous layer">
        <span>
          <IconButton
            size="small"
            aria-label="Previous layer"
            disabled={!canCycle}
            onClick={() => {
              goToLayerAtOffset(-1);
            }}
          >
            <ChevronLeftIcon fontSize="small" />
          </IconButton>
        </span>
      </Tooltip>
      <Tooltip title="Next layer">
        <span>
          <IconButton
            size="small"
            aria-label="Next layer"
            disabled={!canCycle}
            onClick={() => {
              goToLayerAtOffset(1);
            }}
          >
            <ChevronRightIcon fontSize="small" />
          </IconButton>
        </span>
      </Tooltip>
    </Box>
  );
};

export default WMSLayerSelector;
