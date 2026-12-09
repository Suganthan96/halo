/** In-app page for a HALO name (the ENS app can't see Base Sepolia names). */
export const nameHref = (name: string) => `/names/${encodeURIComponent(name)}`;
