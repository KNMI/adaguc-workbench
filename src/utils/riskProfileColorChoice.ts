import {
  DEFAULT_RISK_PROFILE_COLOR_SCHEME,
  RISK_PROFILE_COLOR_SCHEMES,
  RiskProfileColorScheme,
} from './riskProfiles';

// The RiskProfiles charts' colour scheme is this browser's own choice, like
// the app's (see appTheme) - the first of them until one is picked, or when
// storage is blocked.
const COLOR_SCHEME_STORAGE_KEY = 'awb-risk-profile-colors';

export const findRiskProfileColorScheme = (
  id: string | null | undefined,
): RiskProfileColorScheme | undefined =>
  RISK_PROFILE_COLOR_SCHEMES.find((scheme) => scheme.id === id);

export const readStoredColorScheme = (): RiskProfileColorScheme => {
  try {
    return (
      findRiskProfileColorScheme(
        window.localStorage.getItem(COLOR_SCHEME_STORAGE_KEY),
      ) ?? DEFAULT_RISK_PROFILE_COLOR_SCHEME
    );
  } catch {
    return DEFAULT_RISK_PROFILE_COLOR_SCHEME;
  }
};

export const storeColorScheme = (scheme: RiskProfileColorScheme): void => {
  try {
    window.localStorage.setItem(COLOR_SCHEME_STORAGE_KEY, scheme.id);
  } catch {
    // Not remembered then - it still applies until the page is reloaded.
  }
};
