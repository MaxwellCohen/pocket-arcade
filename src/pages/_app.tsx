import type { ShellProps } from "@pracht/core";
import "../styles.css";

export function Shell({ children }: ShellProps) {
  return <main>{children}</main>;
}

export function head() {
  return {
    lang: "en",
    meta: [
      { content: "width=device-width, initial-scale=1, viewport-fit=cover, user-scalable=no", name: "viewport" },
      { content: "#0d0f1a", name: "theme-color" },
      { content: "yes", name: "mobile-web-app-capable" },
    ],
    title: "Pocket Arcade",
  };
}
