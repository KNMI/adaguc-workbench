// A layer's own STYLESHEET: a <Style> (and its <Legend>s) the WMS server
// draws the layer with instead of a configured style, for the requests it
// comes with only. An adaguc-server feature, off unless the server enables
// it - see adaguc-server's tutorial "Send a custom style with STYLESHEET".
export interface LayerStyleSheet {
  // As written in the Style subtab.
  xml: string;
  // As it is sent: compressed and base64url encoded (see encodeStyleSheet).
  encoded: string;
}

// The largest stylesheet adaguc-server takes, uncompressed.
export const MAX_STYLESHEET_BYTES = 65536;
// How long a request line proxies in front of a server often allow - a
// STYLESHEET larger than this may be refused before it gets there.
export const PROXY_REQUEST_LINE_BYTES = 8192;

export const getStyleSheetBytes = (xml: string): number =>
  new TextEncoder().encode(xml).length;

// The stylesheet as adaguc-server reads a value that doesn't start with "<":
// raw deflate (RFC 1951), base64url encoded without padding. Some 4 to 7
// times shorter than the url encoded XML, and it passes the firewalls that
// refuse XML in a request - geoservices.knmi.nl's among them.
export const encodeStyleSheet = async (xml: string): Promise<string> => {
  const body = new Response(xml).body;
  if (!body) {
    return '';
  }
  const bytes = new Uint8Array(
    await new Response(
      body.pipeThrough(new CompressionStream('deflate-raw')),
    ).arrayBuffer(),
  );
  let binary = '';
  bytes.forEach((byte) => {
    binary += String.fromCharCode(byte);
  });
  return btoa(binary)
    .replace(/\+/g, '-')
    .replace(/\//g, '_')
    .replace(/=+$/, '');
};

// What the Style subtab starts from, for every layer.
export const DEFAULT_STYLESHEET = `<Style name="custom">
  <Legend>bluewhitered</Legend>
  <Min>0</Min>
  <Max>0.5</Max>
  <ShadeInterval>0.025</ShadeInterval>
  <ContourLine width="1" linecolor="#000000" textcolor="#000000" interval="5"/>
  <RenderSettings interpolationmethod="bilinear"/>
</Style>
`;
