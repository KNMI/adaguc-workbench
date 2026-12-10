import { WCSCoverage } from './parseDescribeCoverage';
import {
  fetchFootprintLonLats,
  getDataOutline,
  getFootprintLonLats,
} from './dataOutline';

// url encoded, as adaguc-server lists a projection without a code.
const proj4Crs = (definition: string): string =>
  `PROJ4:${encodeURIComponent(definition)}`;

const coverageOf = (overrides: Partial<WCSCoverage>): WCSCoverage => ({
  name: 'data',
  service: 'https://example.com/adaguc?',
  supportedProjections: [],
  width: 0,
  height: 0,
  cellsizeX: 0,
  cellsizeY: 0,
  originX: '0',
  originY: '0',
  nativeCRS: 'EPSG:4326',
  formats: [],
  ...overrides,
});

// KNMI's precipitation radar, as its adaguc-server describes it: a polar
// stereographic grid in kilometres.
const RADAR_CRS = proj4Crs(
  '+proj=stere +lat_0=90 +lon_0=0 +lat_ts=60 +a=6378137 +b=6356752 +x_0=0 +y_0=0 +units=km',
);
const radar = coverageOf({
  nativeCRS: RADAR_CRS,
  supportedProjections: [
    {
      srs: 'CRS:84',
      bbox: { left: 0, bottom: 48.895305, right: 10.856454, top: 55.973601 },
    },
    {
      srs: RADAR_CRS,
      bbox: {
        left: 0,
        bottom: -4414.998966,
        right: 700.001836,
        top: -3649.995591,
      },
    },
  ],
  lonLatBbox: { left: 0, bottom: 48.895305, right: 10.856454, top: 55.973601 },
  width: 700,
  height: 765,
  cellsizeX: 1.000003,
  cellsizeY: -1.000004,
  originX: '0.000000',
  originY: '-3649.995591',
});

// KNMI's Harmonie (DINI) model: a lat/lon grid around a rotated pole,
// listed top first.
const HARMONIE_CRS = proj4Crs(
  '+proj=ob_tran +o_proj=longlat +o_lat_p=35.0 +lon_0=-8.0 +a=6367470.0 +e=0 +no_defs',
);
const harmonie = coverageOf({
  nativeCRS: HARMONIE_CRS,
  supportedProjections: [
    {
      srs: HARMONIE_CRS,
      bbox: { left: -13.525, bottom: 14.575, right: 20.275, top: -13.625 },
    },
  ],
  lonLatBbox: {
    left: -42.15749,
    bottom: 37.709509,
    right: 38.831969,
    top: 69.575,
  },
  width: 676,
  height: 564,
  cellsizeX: 0.05,
  cellsizeY: 0.05,
  originX: '-13.525000',
  originY: '-13.625000',
});

const boundsOf = (
  points: number[][],
): { west: number; east: number; south: number; north: number } => ({
  west: Math.min(...points.map((point) => point[0])),
  east: Math.max(...points.map((point) => point[0])),
  south: Math.min(...points.map((point) => point[1])),
  north: Math.max(...points.map((point) => point[1])),
});

describe('getFootprintLonLats', () => {
  it("places a polar stereographic grid where the server's own lon/lat box says it is", () => {
    const lonLats = getFootprintLonLats(radar);

    expect(lonLats).not.toBeNull();
    const bounds = boundsOf(lonLats ?? []);
    expect(bounds.west).toBeCloseTo(0, 3);
    expect(bounds.east).toBeCloseTo(10.856454, 3);
    expect(bounds.south).toBeCloseTo(48.895305, 3);
    expect(bounds.north).toBeCloseTo(55.973601, 3);
  });

  it('goes once around the grid, ending where it started', () => {
    const lonLats = getFootprintLonLats(radar) ?? [];

    expect(lonLats.length).toBeGreaterThan(100);
    expect(lonLats[lonLats.length - 1][0]).toBeCloseTo(lonLats[0][0], 9);
    expect(lonLats[lonLats.length - 1][1]).toBeCloseTo(lonLats[0][1], 9);
    // The grid is no rectangle in lon/lat: its lower left corner is north
    // of its lowest point.
    expect(lonLats[0][1]).toBeGreaterThan(boundsOf(lonLats).south + 0.3);
  });

  it('places a rotated lat/lon grid, for which the server leaves the rotated pole at its default longitude', () => {
    const lonLats = getFootprintLonLats(harmonie);

    expect(lonLats).not.toBeNull();
    const bounds = boundsOf(lonLats ?? []);
    expect(bounds.west).toBeCloseTo(-42.15749, 2);
    expect(bounds.east).toBeCloseTo(38.831969, 2);
    expect(bounds.south).toBeCloseTo(37.709509, 2);
    expect(bounds.north).toBeCloseTo(69.575, 2);
  });

  it('takes a grid in a projection the viewer knows by its code', () => {
    const lonLats = getFootprintLonLats(
      coverageOf({
        nativeCRS: 'EPSG:4326',
        supportedProjections: [
          {
            srs: 'EPSG:4326',
            bbox: { left: 0, bottom: 50, right: 10, top: 55 },
          },
        ],
        width: 100,
        height: 50,
        cellsizeX: 0.1,
        cellsizeY: -0.1,
        originX: '0',
        originY: '55',
      }),
    );

    expect(boundsOf(lonLats ?? [])).toEqual({
      west: 0,
      east: 10,
      south: 50,
      north: 55,
    });
  });

  it('counts longitudes on across the date line, and keeps latitudes on the globe', () => {
    // A global grid of whole degrees, its cells centred on them.
    const lonLats =
      getFootprintLonLats(
        coverageOf({
          nativeCRS: 'EPSG:4326',
          supportedProjections: [
            {
              srs: 'EPSG:4326',
              bbox: { left: 170, bottom: -90.5, right: 190, top: 90.5 },
            },
          ],
          width: 20,
          height: 181,
          cellsizeX: 1,
          cellsizeY: -1,
          originX: '170',
          originY: '90.5',
        }),
      ) ?? [];

    const bounds = boundsOf(lonLats);
    expect(bounds).toEqual({ west: 170, east: 190, south: -90, north: 90 });
  });

  describe("doesn't guess", () => {
    it('without an area for the native projection', () => {
      expect(
        getFootprintLonLats({ ...radar, supportedProjections: [] }),
      ).toBeNull();
    });

    it('when the native projection is not the one the grid is in', () => {
      // No native projection given, so taken to be lon/lat - while the
      // grid itself is in kilometres.
      expect(
        getFootprintLonLats({
          ...radar,
          nativeCRS: 'EPSG:4326',
          supportedProjections: [
            {
              srs: 'EPSG:4326',
              bbox: {
                left: 0,
                bottom: 48.895305,
                right: 10.856454,
                top: 55.973601,
              },
            },
          ],
        }),
      ).toBeNull();
    });

    it('for a projection the viewer does not know', () => {
      expect(
        getFootprintLonLats({
          ...radar,
          nativeCRS: 'EPSG:99999',
          supportedProjections: [
            { srs: 'EPSG:99999', bbox: radar.supportedProjections[1].bbox },
          ],
        }),
      ).toBeNull();
    });

    it('for a proj4 definition that can not be read', () => {
      ['+proj=doesnotexist +a=1', 'not a projection', '%E0%A4%A'].forEach(
        (definition) => {
          const nativeCRS = `PROJ4:${definition}`;
          expect(
            getFootprintLonLats({
              ...radar,
              nativeCRS,
              supportedProjections: [
                { srs: nativeCRS, bbox: radar.supportedProjections[1].bbox },
              ],
            }),
          ).toBeNull();
        },
      );
    });

    it("when the grid ends up outside the latitudes of the server's own lon/lat box", () => {
      // The same grid read in metres instead of kilometres: all of it at
      // the pole.
      const inMetres = proj4Crs(
        '+proj=stere +lat_0=90 +lon_0=0 +lat_ts=60 +a=6378137 +b=6356752 +x_0=0 +y_0=0 +units=m',
      );
      expect(
        getFootprintLonLats({
          ...radar,
          nativeCRS: inMetres,
          supportedProjections: [
            { srs: inMetres, bbox: radar.supportedProjections[1].bbox },
          ],
        }),
      ).toBeNull();
    });

    it('for a grid without a size', () => {
      expect(
        getFootprintLonLats({
          ...radar,
          supportedProjections: [
            {
              srs: RADAR_CRS,
              bbox: { left: 0, bottom: 0, right: 0, top: 0 },
            },
          ],
        }),
      ).toBeNull();
      expect(
        getFootprintLonLats({ ...radar, originX: '', originY: '' }),
      ).toBeNull();
    });
  });
});

describe('getDataOutline', () => {
  const netherlands = [356222, 6571000, 812632, 7090000];

  it("draws the grid's edge in the view's projection", () => {
    const outline = getDataOutline(
      getFootprintLonLats(radar),
      () => netherlands,
      'EPSG:3857',
    );

    expect(outline?.isFootprint).toBe(true);
    expect(outline?.pieces).toHaveLength(1);
    const bounds = boundsOf(outline?.pieces[0] ?? []);
    // The server's own EPSG:3857 box for this layer.
    expect(bounds.west).toBeCloseTo(0, 0);
    expect(bounds.east / 1208534.924976).toBeCloseTo(1, 4);
    expect(bounds.south / 6257115.396264).toBeCloseTo(1, 4);
    expect(bounds.north / 7553162.131589).toBeCloseTo(1, 4);
  });

  it('draws the bounding box, marked as such, without a grid edge', () => {
    const outline = getDataOutline(null, () => netherlands, 'EPSG:3857');

    expect(outline).toEqual({
      isFootprint: false,
      pieces: [
        [
          [356222, 6571000],
          [812632, 6571000],
          [812632, 7090000],
          [356222, 7090000],
          [356222, 6571000],
        ],
      ],
    });
  });

  it("draws the bounding box when the view's projection can't show the grid edge", () => {
    const outline = getDataOutline(
      getFootprintLonLats(radar),
      () => netherlands,
      'EPSG:99999',
    );

    expect(outline?.isFootprint).toBe(false);
  });

  it('only asks for the bounding box when it is needed', () => {
    const getBoundingBox = vi.fn(() => netherlands);

    getDataOutline(getFootprintLonLats(radar), getBoundingBox, 'EPSG:3857');

    expect(getBoundingBox).not.toHaveBeenCalled();
  });

  it('draws nothing without a usable bounding box either', () => {
    const unusable: (() => number[] | undefined)[] = [
      () => undefined,
      () => [0, 0, 0, 0],
      () => [0, 0, NaN, 10],
      () => [0, 0, Infinity, 10],
      () => [10, 10, 0, 0],
      () => [0, 0, 10],
      () => {
        throw new Error('no capabilities');
      },
    ];
    unusable.forEach((getBoundingBox) => {
      expect(getDataOutline(null, getBoundingBox, 'EPSG:3857')).toBeNull();
    });
  });
});

describe('fetchFootprintLonLats', () => {
  const describeCoverageXml = `<?xml version='1.0' encoding="ISO-8859-1" ?>
<CoverageDescription version="1.0.0" xmlns="http://www.opengis.net/wcs" xmlns:gml="http://www.opengis.net/gml">
  <CoverageOffering>
  <name>RAD_NL25_PCP_CM</name>
  <lonLatEnvelope srsName="urn:ogc:def:crs:OGC:1.3:CRS84">
    <gml:pos>0.000000 48.895305</gml:pos>
    <gml:pos>10.856454 55.973601</gml:pos>
    <gml:TimePeriod><gml:begin>2024-12-05T13:35:00Z</gml:begin></gml:TimePeriod>
  </lonLatEnvelope>
  <domainSet>
    <spatialDomain>
        <gml:Envelope srsName="CRS:84">
          <gml:pos>0.000000 48.895305</gml:pos>
          <gml:pos>10.856454 55.973601</gml:pos>
        </gml:Envelope>
        <gml:Envelope srsName="${RADAR_CRS}">
          <gml:pos>0.000000 -4414.998966</gml:pos>
          <gml:pos>700.001836 -3649.995591</gml:pos>
        </gml:Envelope>
        <gml:RectifiedGrid dimension="2">
          <gml:limits>
            <gml:GridEnvelope>
              <gml:low>0 0</gml:low>
              <gml:high>699 764</gml:high>
            </gml:GridEnvelope>
          </gml:limits>
          <gml:origin>
            <gml:pos>0.000000 -3649.995591</gml:pos>
          </gml:origin>
          <gml:offsetVector>1.000003 0</gml:offsetVector>
          <gml:offsetVector>0 -1.000004</gml:offsetVector>
        </gml:RectifiedGrid>
      </spatialDomain>
    </domainSet>
    <supportedCRSs>
      <nativeCRSs>${RADAR_CRS}</nativeCRSs>
    </supportedCRSs>
</CoverageOffering>
</CoverageDescription>`;

  const respondWith = (body: string, ok = true): ReturnType<typeof vi.fn> => {
    const fetchMock = vi.fn(() =>
      Promise.resolve({ ok, text: () => Promise.resolve(body) }),
    );
    vi.stubGlobal('fetch', fetchMock);
    return fetchMock;
  };

  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("asks the layer's service for its coverage, and reads the grid's edge from the answer", async () => {
    const fetchMock = respondWith(describeCoverageXml);

    const lonLats = await fetchFootprintLonLats(
      'https://example.com/adaguc?dataset=RADAR',
      'RAD NL25',
    );

    expect(fetchMock.mock.calls[0][0]).toBe(
      'https://example.com/adaguc?dataset=RADAR&SERVICE=WCS&REQUEST=DescribeCoverage&COVERAGE=RAD%20NL25',
    );
    const bounds = boundsOf(lonLats ?? []);
    expect(bounds.east).toBeCloseTo(10.856454, 3);
    expect(bounds.north).toBeCloseTo(55.973601, 3);
  });

  it('gives no edge for what a server other than an adaguc-server answers', async () => {
    const answers: [string, boolean][] = [
      // GeoServer: no such service at a WMS address.
      [
        '<?xml version="1.0"?><ows:ExceptionReport xmlns:ows="http://www.opengis.net/ows/1.1"><ows:Exception exceptionCode="InvalidParameterValue"><ows:ExceptionText>No service: ( WCS )</ows:ExceptionText></ows:Exception></ows:ExceptionReport>',
        true,
      ],
      [
        '<ServiceExceptionReport><ServiceException>Unknown service</ServiceException></ServiceExceptionReport>',
        false,
      ],
      // A WCS 1.0 answer in another dialect: prefixed element names.
      [
        '<wcs:CoverageDescription xmlns:wcs="http://www.opengis.net/wcs"><wcs:CoverageOffering><wcs:name>data</wcs:name></wcs:CoverageOffering></wcs:CoverageDescription>',
        true,
      ],
      ['WCS DescribeCoverage Request failed', true],
      ['<html><body>Not found</body></html>', false],
      ['', true],
    ];
    for (const [body, ok] of answers) {
      respondWith(body, ok);
      const lonLats = await fetchFootprintLonLats(
        'https://example.com/geoserver/wms',
        'data',
      );
      expect(lonLats).toBeNull();
    }
  });

  it("fails when the service can't be reached, so that it can be asked again later", async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.reject(new TypeError('Failed to fetch'))),
    );

    await expect(
      fetchFootprintLonLats('https://example.com/wms', 'data'),
    ).rejects.toThrow('Failed to fetch');
  });
});
