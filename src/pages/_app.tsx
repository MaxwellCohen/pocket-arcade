import type { ShellProps } from "@pracht/core";
import "../styles.css";
import { IMAGE_ORIGIN, img } from "../images";

export function Shell({ children }: ShellProps) {
  return <main>{children}</main>;
}

export function head() {
  return {
    lang: "en",
    meta: [
      { content: "width=device-width, initial-scale=1, viewport-fit=cover", name: "viewport" },
      { content: "#0d0f1a", name: "theme-color" },
      { content: "yes", name: "mobile-web-app-capable" },
      { content: "yes", name: "apple-mobile-web-app-capable" },
      { content: "black-translucent", name: "apple-mobile-web-app-status-bar-style" },
      { content: "Arcade", name: "apple-mobile-web-app-title" },
    ],
    title: "Pocket Arcade",
    link: [
      { rel: "manifest", href: "/manifest.webmanifest" },
      { rel: "preconnect", href: IMAGE_ORIGIN },
      { rel: "icon", href: img("/favicon.png"), type: "image/png" },
      { rel: "apple-touch-icon", href: img("/apple-touch-icon.png") },
    ],
    script: [
      {
        children: `if ("serviceWorker" in navigator) addEventListener("load", () => navigator.serviceWorker.register("/sw.js"));`,
      },
    ],
  };
}
