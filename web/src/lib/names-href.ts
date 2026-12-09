/** In-app page for a HALO name (the ENS app can't see Base Sepolia names). */
export const nameHref = (name: string) => `/names/${encodeURIComponent(name)}`;

/**
 * HALO name → its public Basename on Base Sepolia: halo.eth → halo.basetest.eth, calliope.halo.eth →
 * calliope.basetest.eth, alice.halo.eth → alice.basetest.eth, d1.alice.halo.eth → d1.alice.basetest.eth.
 */
export const toBasename = (haloName: string) =>
  haloName === "halo.eth" ? "halo.basetest.eth" : haloName.replace(/\.halo\.eth$/, ".basetest.eth");

/** base.org profile pages exist for top-level Basenames (name.basetest.eth) only. */
export const hasBaseProfile = (basename: string) => basename.split(".").length === 3;

/** Base's public profile page for a Basename. */
export const basenameUrl = (basename: string) => `https://www.base.org/name/${basename}`;
