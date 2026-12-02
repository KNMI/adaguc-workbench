import { isPermalink, parseBbox, parsePermalinkLayers } from './permalinkView';

describe('parseBbox', () => {
  it('reads left,bottom,right,top, and nothing else', () => {
    expect(parseBbox('0,1.5,-2,3')).toEqual({
      left: 0,
      bottom: 1.5,
      right: -2,
      top: 3,
    });
    expect(parseBbox('0,1,2')).toBeUndefined();
    expect(parseBbox('0,1,2,x')).toBeUndefined();
    expect(parseBbox(null)).toBeUndefined();
  });
});

describe('parsePermalinkLayers', () => {
  it('reads each layer entry with its service, skipping malformed ones but keeping their positions', () => {
    const params = new URLSearchParams(
      `service=${encodeURIComponent('https://a.nl/wms?,https://b.nl/wms?')}` +
        '&layer=one$image%2Fpng$false$s%2Fx$0$1,broken$1,three$image%2Fpng$true$$garbled$0,four$image%2Fpng$true$$1$9',
    );

    expect(parsePermalinkLayers(params)).toEqual([
      {
        name: 'one',
        format: 'image/png',
        enabled: false,
        style: 's/x',
        opacity: 0,
        service: 'https://b.nl/wms?',
        urlIndex: 0,
      },
      {
        name: 'three',
        format: 'image/png',
        enabled: true,
        style: '',
        opacity: 1,
        service: 'https://a.nl/wms?',
        urlIndex: 2,
      },
    ]);
  });
});

describe('isPermalink', () => {
  it("tells a permalink to this app, wherever it's served, from a service url", () => {
    expect(
      isPermalink(
        'https://example.org/explorer/?srs=EPSG%3A3857&bbox=0,0,1,1&service=https%3A%2F%2Fa.nl%2Fwms%3F&layer=x$image%2Fpng$true$$1$0',
      ),
    ).toBe(true);
    expect(
      isPermalink(
        'https://geoservices.knmi.nl/adagucserver?dataset=RADAR&SERVICE=WMS&layer=x',
      ),
    ).toBe(false);
    expect(isPermalink('https://geoservices.knmi.nl/autowms')).toBe(false);
    expect(isPermalink('not a url')).toBe(false);
  });
});
