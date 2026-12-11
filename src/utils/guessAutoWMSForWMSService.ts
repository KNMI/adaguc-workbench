import { resolveAutoWMSUrl } from './resolveAutoWMSUrl';

// What an adaguc-server WMS url serves: a configured dataset
// (`dataset=...`) or a single file (`source=...`), as given in it.
export interface WMSServiceDataReference {
  key: 'dataset' | 'source';
  value: string;
}

const parseUrl = (url: string): URL | undefined => {
  try {
    return new URL(url);
  } catch {
    return undefined;
  }
};

// The url's `dataset=` or `source=` value (in any case), if it has one.
export const getWMSServiceDataReference = (
  url: string,
): WMSServiceDataReference | undefined => {
  const parsed = parseUrl(url);
  if (!parsed) {
    return undefined;
  }
  for (const [key, value] of parsed.searchParams) {
    const lowerCaseKey = key.toLowerCase();
    if ((lowerCaseKey === 'dataset' || lowerCaseKey === 'source') && value) {
      return { key: lowerCaseKey, value };
    }
  }
  return undefined;
};

// Where the AutoWMS explorer lists what the url serves: its datasets
// folder for a dataset, or the folder of its file for a source - the
// explorer's root for anything else.
export const getAutoWMSPathForWMSService = (url: string): string => {
  const reference = getWMSServiceDataReference(url);
  if (reference?.key === 'dataset') {
    return '/adaguc::datasets';
  }
  if (reference?.key === 'source') {
    const folder = reference.value
      .split('/')
      .filter((segment) => segment.length > 0)
      .slice(0, -1)
      .join('/');
    return folder ? `/adaguc::data/${folder}` : '/adaguc::data';
  }
  return '';
};

// The urls an AutoWMS of the same server could be under: the folder the
// WMS is served from (e.g. ".../adaguc-services" for
// ".../adaguc-services/wms.cgi"), then the host itself. Each is tried
// with the common AutoWMS mount points (see resolveAutoWMSUrl).
export const getAutoWMSBaseGuesses = (url: string): string[] => {
  const parsed = parseUrl(url);
  if (!parsed || !parsed.protocol.startsWith('http')) {
    return [];
  }
  const folder = parsed.pathname.split('/').slice(0, -1).join('/');
  const guesses = [`${parsed.origin}${folder}`, parsed.origin];
  return guesses.filter((guess, index) => guesses.indexOf(guess) === index);
};

// The AutoWMS explorer of the server behind an adaguc-server WMS url, and
// the folder of it that lists what the url serves - undefined when no
// AutoWMS is found there.
export const guessAutoWMSForWMSService = async (
  url: string,
): Promise<{ service: string; path: string } | undefined> => {
  for (const base of getAutoWMSBaseGuesses(url)) {
    const service = await resolveAutoWMSUrl(base);
    if (service) {
      return { service, path: getAutoWMSPathForWMSService(url) };
    }
  }
  return undefined;
};
