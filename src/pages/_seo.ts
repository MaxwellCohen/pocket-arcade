import { img } from "../images";

const SITE_URL = new URL(import.meta.env.VITE_SITE_URL || "https://pocket-arcade-beta.vercel.app").origin;

export function pageHead(title: string, description: string, path: string, image = img("/og.png")) {
  const url = SITE_URL + path;
  const imageUrl = image.startsWith("http") ? image : SITE_URL + image;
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
      { property: "og:image", content: imageUrl },
      { property: "og:image:width", content: "1200" },
      { property: "og:image:height", content: "630" },
      { property: "og:image:alt", content: "Pocket Arcade" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:title", content: title },
      { name: "twitter:description", content: description },
      { name: "twitter:image", content: imageUrl },
    ],
  };
}
