import {
  predefinedAreas,
  getPredefinedAreaThumbnail,
  predefinedAreaGroups,
} from './predefinedAreas';

describe('predefinedAreas', () => {
  it('lists the areas shown by adaguc-viewer, in the same order', () => {
    expect(predefinedAreas.map((area) => area.title)).toEqual([
      'World WGS84',
      'Robinson',
      'World Mercator',
      'Openstreetmap',
      'Northern Hemisphere',
      'Southern Hemisphere',
      'Europe North Pole',
      'Europe stereographic',
      'North America',
      'Openstreetmap NL',
      'Netherlands - RD NEW',
      'Satellite view - Meteosat 0°',
    ]);
  });

  it('uses EPSG:5041 for Europe stereographic, not EPSG:32661', () => {
    // EPSG:5041 is already registered by @opengeoweb/webmap-react out of
    // the box, unlike EPSG:32661 - same "WGS 84 / UPS North" projection
    // and identical bbox (per adaguc-viewer's Docker/config.js, which
    // offers both as separate presets), just without needing this app to
    // register its own proj4 definition for it.
    const area = predefinedAreas.find(
      (a) => a.title === 'Europe stereographic',
    );
    expect(area?.srs).toBe('EPSG:5041');
  });

  it('adds a Netherlands preset in the Dutch RD New CRS', () => {
    const area = predefinedAreas.find(
      (a) => a.title === 'Netherlands - RD NEW',
    );
    expect(area?.srs).toBe('EPSG:28992');
    expect(area?.bbox).toEqual({
      left: 0,
      bottom: 300000,
      right: 280000,
      top: 625000,
    });
  });
});

describe('getPredefinedAreaThumbnail', () => {
  it('draws the satellite view thumbnail from its proj4 definition, which the thumbnail service does not know by code', () => {
    const area = predefinedAreas.find(
      (a) => a.title === 'Satellite view - Meteosat 0°',
    );
    if (!area) {
      throw new Error('no satellite view preset');
    }
    expect(area.srs).toBe('EPSG:40001');
    const srs = new URL(
      getPredefinedAreaThumbnail(area).borders,
    ).searchParams.get('SRS');
    expect(srs).toBe(
      'PROJ4:+proj=geos +lon_0=0 +h=35785831 +a=6378169 +b=6356583.8 +sweep=y +units=m +no_defs',
    );
  });

  it('draws land and sea under the borders, for the area grown to the thumbnail shape', () => {
    const { background, borders } = getPredefinedAreaThumbnail({
      title: 'World WGS84',
      group: 'world',
      srs: 'EPSG:4326',
      bbox: { left: -180, bottom: -90, right: 180, top: 90 },
    });
    const backgroundParams = new URL(background ?? '').searchParams;
    const bordersParams = new URL(borders).searchParams;

    expect(backgroundParams.get('LAYERS')).toBe('countryfilled');
    expect(backgroundParams.get('TRANSPARENT')).toBe('FALSE');
    expect(bordersParams.get('LAYERS')).toBe('countryborders');
    expect(bordersParams.get('TRANSPARENT')).toBe('TRUE');
    [backgroundParams, bordersParams].forEach((params) => {
      expect(params.get('SRS')).toBe('EPSG:4326');
      // 2:1, grown to 4:3 - taller, around the middle.
      expect(params.get('BBOX')).toBe('-180,-135,180,135');
      expect(params.get('WIDTH')).toBe('480');
      expect(params.get('HEIGHT')).toBe('360');
    });
  });

  it('draws borders only where land fill would cover the sea too', () => {
    const area = predefinedAreas.find((a) => a.title === 'Northern Hemisphere');
    if (!area) {
      throw new Error('no Northern Hemisphere preset');
    }

    expect(getPredefinedAreaThumbnail(area).background).toBeUndefined();
  });
});

describe('predefinedAreaGroups', () => {
  it('has a section for every preset, and no empty one', () => {
    const groupIds = predefinedAreaGroups.map((group) => group.id);
    predefinedAreas.forEach((area) => {
      expect(groupIds).toContain(area.group);
    });
    groupIds.forEach((id) => {
      expect(predefinedAreas.some((area) => area.group === id)).toBe(true);
    });
  });
});
