/** In-app page for a HALO name (the ENS app can't see Base Sepolia names). */
export const nameHref = (name: string) => `/names/${encodeURIComponent(name)}`;

/** HALO name (x.halo.eth) → its public Basename on Base Sepolia (x.halo.basetest.eth). */
export const toBasename = (haloName: string) =>
  haloName === "halo.eth" ? "halo.basetest.eth" : haloName.replace(/\.halo\.eth$/, ".halo.basetest.eth");

/** Base's public profile page for a Basename. */
export const basenameUrl = (basename: string) => `https://www.base.org/name/${basename}`;
