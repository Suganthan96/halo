import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "HALO",
    short_name: "HALO",
    description:
      "Two AI agents in your ear that grow, borrow against and protect your stocks on Base.",
    start_url: "/app",
    display: "standalone",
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
