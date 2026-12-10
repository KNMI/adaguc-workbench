import { decodeStyleSheet } from '../testUtils/decodeStyleSheet';
import { encodeStyleSheet, getStyleSheetBytes } from './styleSheet';

describe('encodeStyleSheet', () => {
  it('compresses the XML as raw deflate, base64url encoded without padding', async () => {
    const xml = '<Style name="t"><Min>0</Min><Max>10</Max></Style>';

    const encoded = await encodeStyleSheet(xml);

    expect(encoded).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(await decodeStyleSheet(encoded)).toBe(xml);
  });

  it('keeps characters beyond ASCII', async () => {
    const xml = '<Style name="t"><ShadeInterval label="< 0 °C"/></Style>';

    const encoded = await encodeStyleSheet(xml);

    expect(await decodeStyleSheet(encoded)).toBe(xml);
  });
});

describe('getStyleSheetBytes', () => {
  it('counts bytes, not characters', () => {
    expect(getStyleSheetBytes('abc')).toBe(3);
    expect(getStyleSheetBytes('°')).toBe(2);
  });
});
