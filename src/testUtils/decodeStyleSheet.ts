// The other way round from utils/styleSheet's encodeStyleSheet, as the
// server does it: base64url, then raw inflate - for tests to read back what
// would be sent.
export const decodeStyleSheet = async (encoded: string): Promise<string> => {
  const binary = atob(encoded.replace(/-/g, '+').replace(/_/g, '/'));
  const bytes = Uint8Array.from(binary, (char) => char.charCodeAt(0));
  const body = new Response(bytes).body;
  if (!body) {
    return '';
  }
  return new Response(
    body.pipeThrough(new DecompressionStream('deflate-raw')),
  ).text();
};
