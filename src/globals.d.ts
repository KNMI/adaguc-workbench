/// <reference types="vitest/globals" />
// Vite's own asset imports - a stylesheet imported for its effect, say
// (`import './styles.css'`), which TypeScript otherwise has no module for.
/// <reference types="vite/client" />

declare let config: Config;

interface Config {
  wmsServiceUrl: string;
  wmsBaseLayerService: string;
}

// Defined at build time (see vite.config.ts) - an ISO 8601 timestamp of when
// this bundle was built. Named with the conventional double-underscore
// wrapping for a build-time constant (matches e.g. __DEV__), not a private
// member.
declare const __BUILD_DATE__: string;
