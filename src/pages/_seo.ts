const SITE_URL = new URL(import.meta.env.VITE_SITE_URL || "https://pocket-arcade.example").origin;

export function pageHead(title: string, description: string, path: string, image: string) {
  const url = SITE_URL + path;
  return {
    title,
    link: [{ rel: "canonical", href: url }],
    meta: [
      { name: "description", content: description },
      { property: "og:type", content: "website" },
      { property: "og:site_name", content: "Pocket Arcade" },
      { property: "og:title", content: title },
      { property: "og:description", content: description },
      { property: "og:url", content: url },
      { property: "og:image", content: SITE_URL + image },
      { name: "twitter:card", content: path === "/" ? "summary_large_image" : "summary" },
      { name: "twitter:title", content: title },
      { name: "twitter:description", content: description },
      { name: "twitter:image", content: SITE_URL + image },
    ],
  };
}
