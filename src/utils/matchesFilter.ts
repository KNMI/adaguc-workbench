// Splits a filter into words, each of which has to appear somewhere in the
// searched text - so "air press sea" finds "Air Pressure at Mean Sea
// Level", even though "press sea" never appears contiguously in it.
export const matchesFilter = (filter: string, searchableText: string) => {
  const tokens = filter.trim().toLowerCase().split(/\s+/).filter(Boolean);
  const text = searchableText.toLowerCase();
  return tokens.every((token) => text.includes(token));
};
