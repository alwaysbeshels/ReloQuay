import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "ReloQuay",
    short_name: "ReloQuay",
    description:
      "Compare cost of living, take-home pay, and the paperwork between two cities. Comparez le coût de la vie, le salaire net et les démarches entre deux villes.",
    start_url: "/",
    display: "standalone",
    background_color: "#f3efe6",
    theme_color: "#0c2955",
    icons: [
      { src: "/favicon.ico", sizes: "16x16 32x32 48x48", type: "image/x-icon" },
      { src: "/favicon-16.png", sizes: "16x16", type: "image/png" },
      { src: "/favicon-32.png", sizes: "32x32", type: "image/png" },
      { src: "/favicon-48.png", sizes: "48x48", type: "image/png" },
      { src: "/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icon-512.png", sizes: "512x512", type: "image/png" },
    ],
  };
}
