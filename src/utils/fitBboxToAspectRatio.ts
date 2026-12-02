import { Bbox } from '@opengeoweb/webmap';

// Grows an area to a picture's shape, around its middle, so a GetMap
// request for it isn't stretched (WMS servers draw a bbox into whatever
// WIDTH and HEIGHT they're given).
export const fitBboxToAspectRatio = (bbox: Bbox, aspectRatio: number): Bbox => {
  const width = bbox.right - bbox.left;
  const height = bbox.top - bbox.bottom;
  const centerX = bbox.left + width / 2;
  const centerY = bbox.bottom + height / 2;
  const fitted =
    width / height < aspectRatio
      ? { width: height * aspectRatio, height }
      : { width, height: width / aspectRatio };
  return {
    left: centerX - fitted.width / 2,
    bottom: centerY - fitted.height / 2,
    right: centerX + fitted.width / 2,
    top: centerY + fitted.height / 2,
  };
};
