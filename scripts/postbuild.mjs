import { readFileSync, readdirSync, writeFileSync } from "node:fs";

process.chdir("dist/client");
const home = readFileSync("index.html", "utf8");
const origin = home.match(/<link rel="canonical" href="([^"]+)"/)?.[1];
if (!origin) throw new Error("Missing home canonical URL");
if (!origin.endsWith("/")) throw new Error("Home canonical must end with /");
const urls = [origin, origin + "trophies", ...readdirSync("play").map(slug => origin + "play/" + slug)];
writeFileSync("sitemap.xml", `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${urls.map(url => `  <url><loc>${url}</loc></url>`).join("\n")}
</urlset>
`);
const robots = readFileSync("robots.txt", "utf8").replace(/\n*Sitemap:.*$/gm, "").trimEnd() + "\n";
writeFileSync("robots.txt", `${robots}Sitemap: ${origin}sitemap.xml\n`);
const assets = [...new Set(home.match(/\/assets\/[^"]+?\.(?:js|css)"/g)?.map(path => path.slice(0, -1)))];
writeFileSync("sw.js", readFileSync("sw.js", "utf8")
  .replace("__BUILD_ID__", crypto.randomUUID())
  .replace("/* home assets */", JSON.stringify(assets).slice(1, -1)));
