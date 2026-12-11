import {
  getAutoWMSBaseGuesses,
  getAutoWMSPathForWMSService,
  getWMSServiceDataReference,
  guessAutoWMSForWMSService,
} from './guessAutoWMSForWMSService';

const DATASET_URL =
  'https://geoservices.knmi.nl/adagucserver?dataset=10-minute-in-situ-meteorological-observations&SERVICE=WMS&REQUEST=GetCapabilities';
const SOURCE_URL =
  'https://geoservices.knmi.nl/adagucserver?source=AHN%2Fmv100.nc&SERVICE=WMS&';

describe('getWMSServiceDataReference', () => {
  it('gives the dataset or source the url names, in any case', () => {
    expect(getWMSServiceDataReference(DATASET_URL)).toEqual({
      key: 'dataset',
      value: '10-minute-in-situ-meteorological-observations',
    });
    expect(getWMSServiceDataReference(SOURCE_URL)).toEqual({
      key: 'source',
      value: 'AHN/mv100.nc',
    });
    expect(
      getWMSServiceDataReference('https://example.com/wms?DATASET=radar&'),
    ).toEqual({ key: 'dataset', value: 'radar' });
  });

  it('gives nothing for a url without one, or no url at all', () => {
    expect(
      getWMSServiceDataReference('https://example.com/wms?SERVICE=WMS&'),
    ).toBeUndefined();
    expect(
      getWMSServiceDataReference('https://example.com/wms?dataset=&'),
    ).toBeUndefined();
    expect(getWMSServiceDataReference('not a url')).toBeUndefined();
  });
});

describe('getAutoWMSPathForWMSService', () => {
  it("is the datasets folder for a dataset, and the file's folder for a source", () => {
    expect(getAutoWMSPathForWMSService(DATASET_URL)).toBe('/adaguc::datasets');
    expect(getAutoWMSPathForWMSService(SOURCE_URL)).toBe('/adaguc::data/AHN');
    expect(
      getAutoWMSPathForWMSService('https://example.com/wms?source=a.nc&'),
    ).toBe('/adaguc::data');
  });

  it('is the root for anything else', () => {
    expect(getAutoWMSPathForWMSService('https://example.com/wms?')).toBe('');
  });
});

describe('getAutoWMSBaseGuesses', () => {
  it('tries the folder the WMS is served from, then the host', () => {
    expect(getAutoWMSBaseGuesses(DATASET_URL)).toEqual([
      'https://geoservices.knmi.nl',
    ]);
    expect(
      getAutoWMSBaseGuesses('http://localhost:8080/adaguc-services/wms.cgi?'),
    ).toEqual([
      'http://localhost:8080/adaguc-services',
      'http://localhost:8080',
    ]);
  });

  it('has no guess for a url it cannot read', () => {
    expect(getAutoWMSBaseGuesses('not a url')).toEqual([]);
  });
});

describe('guessAutoWMSForWMSService', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("finds the server's AutoWMS, and the folder listing the dataset", async () => {
    const fetchMock = vi.fn((url: string) =>
      Promise.resolve(
        new Response(
          JSON.stringify(
            url === 'https://geoservices.knmi.nl/autowms?request=getfiles&path='
              ? { result: [] }
              : { detail: 'Not Found' },
          ),
        ),
      ),
    );
    vi.stubGlobal('fetch', fetchMock);

    expect(await guessAutoWMSForWMSService(DATASET_URL)).toEqual({
      service: 'https://geoservices.knmi.nl/autowms',
      path: '/adaguc::datasets',
    });
  });

  it('gives nothing when the server has no AutoWMS', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(() => Promise.resolve(new Response('<html/>'))),
    );

    expect(await guessAutoWMSForWMSService(DATASET_URL)).toBeUndefined();
  });
});
