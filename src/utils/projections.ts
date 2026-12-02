// Everything this viewer knows about a projection, by srs code: a readable
// name for the Layer settings projection table, and - only for srs's that
// @opengeoweb/webmap-react doesn't already define (its WMProj4Defs: 4326,
// 4269, 3575, 3785, 3857, 3411, 3412, 28992, 5041, 102100, 3067) - the proj4
// definition registerExtraProjections adds, so the map can switch to it.
//
// Mind an srs's axis order when giving it a proj4 definition: under WMS 1.3
// some (like EPSG:4258, EPSG:3035 and EPSG:32661) are requested north first. Their
// definitions say so with +axis=neu - OpenLayers then swaps the BBOX it
// sends for them, while still keeping its own map coordinates east first
// (proj4 only applies +axis when explicitly asked to, which OpenLayers
// doesn't).
//
// Kept free of imports on purpose, so the table can be used (and tested)
// without loading proj4 or OpenLayers.
interface ProjectionInfo {
  name: string;
  proj4?: string;
  // The projection's valid area [minX, minY, maxX, maxY], for one that
  // doesn't cover the square OpenLayers otherwise assumes (about +/-20,000
  // km). Outside it the projection's inverse returns nonsense, and
  // OpenLayers reprojecting base map tiles there can ask for millions of
  // source tiles - freezing the page.
  extent?: [number, number, number, number];
}

export const projections: Record<string, ProjectionInfo> = {
  'CRS:84': {
    name: 'WGS 84 -- WGS84 - World Geodetic System 1984, used in GPS',
  },
  'EPSG:25831': {
    name: 'ETRS89 / UTM zone 31N',
    // epsg.io
    proj4:
      '+proj=utm +zone=31 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +units=m +no_defs +type=crs',
  },
  'EPSG:25832': {
    name: 'ETRS89 / UTM zone 32N',
    // epsg.io
    proj4:
      '+proj=utm +zone=32 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +units=m +no_defs +type=crs',
  },
  'EPSG:28992': {
    name: 'Amersfoort / RD New -- Netherlands - Holland - Dutch',
  },
  'EPSG:3035': {
    name: 'ETRS89-extended / LAEA Europe (N,E)',
    // adaguc-server's definition, plus its northing-first axis order.
    proj4:
      '+proj=laea +lat_0=52 +lon_0=10 +x_0=4321000 +y_0=3210000 +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +units=m +no_defs +type=crs +axis=neu',
  },
  'EPSG:3067': { name: 'ETRS89 / TM35FIN(E,N) -- Finland' },
  'EPSG:32661': {
    name: 'WGS 84 / UPS North (N,E)',
    // epsg.io, plus its northing-first axis order.
    proj4:
      '+proj=stere +lat_0=90 +lon_0=0 +k=0.994 +x_0=2000000 +y_0=2000000 +datum=WGS84 +units=m +no_defs +type=crs +axis=neu',
  },
  'EPSG:3395': {
    name: 'WGS 84 / World Mercator',
    // adaguc-server's definition.
    proj4:
      '+proj=merc +lon_0=0 +k=1 +x_0=0 +y_0=0 +datum=WGS84 +units=m +no_defs +type=crs',
  },
  'EPSG:3411': { name: 'NSIDC Sea Ice Polar Stereographic North' },
  'EPSG:3412': { name: 'NSIDC Sea Ice Polar Stereographic South' },
  'EPSG:3575': { name: 'WGS 84 / North Pole LAEA Europe' },
  'EPSG:3832': {
    name: 'WGS 84 / PDC Mercator -- Pacific, centred on 150°E',
    // adaguc-server's definition.
    proj4:
      '+proj=merc +lon_0=150 +k=1 +x_0=0 +y_0=0 +datum=WGS84 +units=m +no_defs +type=crs',
  },
  'EPSG:3857': {
    name: 'WGS 84 / Pseudo-Mercator -- Spherical Mercator, Google Maps, OpenStreetMap, Bing, ArcGIS, ESRI',
  },
  'EPSG:3994': {
    name: 'WGS 84 / Mercator 41 -- centred on 100°E',
    // adaguc-server's definition.
    proj4:
      '+proj=merc +lat_ts=-41 +lon_0=100 +x_0=0 +y_0=0 +datum=WGS84 +units=m +no_defs +type=crs',
  },
  // Not an EPSG code: adaguc-server's own definition.
  'EPSG:40000': {
    name: 'KNMI ECA&D Polar stereographic',
    // Plus +units=m, which the server leaves implicit: without it
    // OpenLayers can't tell the map's scale, and draws nothing at all.
    proj4: '+proj=stere +ellps=WGS84 +lat_0=90 +lon_0=0 +units=m +no_defs',
  },
  // Not an EPSG code: the EPSG registry has none for a geostationary
  // satellite's view (GDAL lists the projection as having no EPSG code), so
  // this one is made up, next to adaguc-server's own EPSG:40000. A server
  // only serves it once its config defines this same id, e.g.
  //   <Projection id="EPSG:40001" proj4="(the proj4 string below)"/>
  'EPSG:40001': {
    name: 'Geostationary satellite view -- Meteosat 0°, as seen from 0°E',
    // The CGMS/EUMETSAT Meteosat geometry: the satellite 35,785,831 m above
    // the equator at 0°E, scanning with y as its sweep axis, over the
    // ellipsoid its images are navigated on (not WGS84).
    proj4:
      '+proj=geos +lon_0=0 +h=35785831 +a=6378169 +b=6356583.8 +sweep=y +units=m +no_defs',
    // The visible disk's edge. Everything outside it - the corners of this
    // square included - is space, with no lon/lat at all.
    extent: [
      -5434201.135187701, -5416090.557114092, 5434201.135187701,
      5416090.557114092,
    ],
  },
  'EPSG:4258': {
    name: 'ETRS89',
    // epsg.io, plus its latitude-first axis order.
    proj4:
      '+proj=longlat +ellps=GRS80 +towgs84=0,0,0,0,0,0,0 +no_defs +type=crs +axis=neu',
  },
  'EPSG:4326': {
    name: 'WGS 84 -- WGS84 - World Geodetic System 1984, used in GPS',
  },
  // Not an EPSG code: adaguc-server's own definition.
  'EPSG:50001': {
    name: 'Polar stereographic North -- true scale at 60°N, centred on 111°W',
    proj4:
      '+proj=stere +lat_ts=60.0 +lat_0=90 +lon_0=-111.0 +k_0=1.0 +x_0=3020946.0 +y_0=7622187.0 +units=m +ellps=WGS84 +datum=WGS84 +no_defs',
  },
  'EPSG:54030': {
    name: 'Robinson',
    // The standard, widely-used proj4 string for this projection (also
    // used as ESRI:54030 / "World Robinson" by epsg.io and others) - needed
    // by the Robinson preset in utils/predefinedAreas.ts.
    proj4: '+proj=robin +lon_0=0 +x_0=0 +y_0=0 +datum=WGS84 +units=m +no_defs',
    // Longitude +/-180 and latitude +/-90, projected.
    extent: [
      -17005833.33052523, -8625154.880728867, 17005833.33052523,
      8625154.880728867,
    ],
  },
  // adaguc-server serves Mollweide under this code. (The EPSG registry has
  // it as "WISCRS Vilas County (ftUS)", which no adaguc layer means by it.)
  'EPSG:7399': {
    name: 'Mollweide (as adaguc-server defines EPSG:7399)',
    proj4: '+proj=moll +lon_0=0 +x_0=0 +y_0=0 +ellps=WGS84 +units=m +no_defs',
    // Longitude +/-180 and latitude +/-90, projected.
    extent: [
      -18040095.6961652, -9020047.847897789, 18040095.6961652,
      9020047.847897789,
    ],
  },
  'EPSG:900913': {
    name: 'Google Maps Global Mercator -- Spherical Mercator (unofficial - used in open source projects / OSGEO)',
  },
};

export const getProjectionName = (srs: string): string | undefined =>
  projections[srs]?.name || undefined;
