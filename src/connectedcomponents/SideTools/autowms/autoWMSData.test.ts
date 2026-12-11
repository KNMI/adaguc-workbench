import { capabilitiesUrl, getWMSServiceBase } from './autoWMSData';

const PASTED_LINK =
  'https://geoservices.knmi.nl/adagucserver?dataset=10-minute-in-situ-meteorological-observations&SERVICE=WMS&REQUEST=GetCapabilities';
const SERVICE =
  'https://geoservices.knmi.nl/adagucserver?dataset=10-minute-in-situ-meteorological-observations&';

describe('getWMSServiceBase', () => {
  it("leaves out a request's SERVICE, REQUEST and VERSION, in any case", () => {
    expect(getWMSServiceBase(PASTED_LINK)).toBe(SERVICE);
    expect(
      getWMSServiceBase(
        'https://example.com/wms?service=wms&version=1.3.0&request=GetMap&source=a%2Fb.nc',
      ),
    ).toBe('https://example.com/wms?source=a%2Fb.nc&');
  });

  it('keeps a service url as it is, and gives one without a query a "?"', () => {
    expect(getWMSServiceBase(SERVICE)).toBe(SERVICE);
    expect(getWMSServiceBase('https://example.com/wms?')).toBe(
      'https://example.com/wms?',
    );
    expect(getWMSServiceBase('https://example.com/wms')).toBe(
      'https://example.com/wms?',
    );
  });
});

describe('capabilitiesUrl', () => {
  it('asks for GetCapabilities once, also for a pasted GetCapabilities link', () => {
    const expected = `${SERVICE}SERVICE=WMS&REQUEST=GetCapabilities`;

    expect(capabilitiesUrl(SERVICE)).toBe(expected);
    expect(capabilitiesUrl(PASTED_LINK)).toBe(expected);
  });
});
