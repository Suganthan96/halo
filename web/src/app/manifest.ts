import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "HALO",
    short_name: "HALO",
    description:
      "Trade tokenized stocks on Base with your voice. Calliope proposes, Selene checks, nothing moves without your yes.",
    id: "/app",
    start_url: "/app",
    scope: "/",
    lang: "en",
    categories: ["finance"],
    shortcuts: [
      { name: "Talk to Calliope", url: "/app", icons: [{ src: "/icon-192.png", sizes: "192x192" }] },
      { name: "Stocks", url: "/app/stocks", icons: [{ src: "/icon-192.png", sizes: "192x192" }] },
      { name: "Decisions", url: "/app/log", icons: [{ src: "/icon-192.png", sizes: "192x192" }] },
    ],
    display: "standalone",
    // Reopening the app (or a link into it) focuses the open window instead of starting a second one.
    launch_handler: { client_mode: ["focus-existing", "auto"] },
    background_color: "#ffffff",
    theme_color: "#0000ff",
    orientation: "portrait",
    icons: [
      { src: "/icon.svg", sizes: "any", type: "image/svg+xml" },
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
      {
        src: "/icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "maskable",
      },
    ],
  };
}
