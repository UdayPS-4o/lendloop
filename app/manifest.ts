import type { MetadataRoute } from "next";

/** Installable on a phone's home screen: the board is something you check from the garage. */
export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "LendLoop — neighbourhood tool library",
    short_name: "LendLoop",
    description: "Borrow what you need. Lend what you don't.",
    start_url: "/board",
    scope: "/",
    display: "standalone",
    background_color: "#ffffff",
    theme_color: "#0f766e",
    categories: ["lifestyle", "social"],
    icons: [
      { src: "/icons/icon-192.png", sizes: "192x192", type: "image/png" },
      { src: "/icons/icon-512.png", sizes: "512x512", type: "image/png" },
      { src: "/icons/maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
    ],
    shortcuts: [
      { name: "Lend a tool", url: "/listings?new=1" },
      { name: "My requests", url: "/requests" },
      { name: "Incoming requests", url: "/incoming" },
    ],
  };
}
