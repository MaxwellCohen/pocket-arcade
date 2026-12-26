import { globSync, readFileSync, readdirSync, writeFileSync } from "node:fs";

process.chdir("dist/client");
const home = readFileSync("index.html", "utf8");
const origin = home.match(/<link rel="canonical" href="([^"]+)"/)?.[1];
if (!origin) throw new Error("Missing home canonical URL");
if (!origin.endsWith("/")) throw new Error("Home canonical must end with /");
const pages = ["", "trophies", ...readdirSync("play").map(slug => "play/" + slug)];
writeFileSync("sitemap.xml", `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${pages.map(page => `  <url><loc>${origin}${page}</loc></url>`).join("\n")}
</urlset>
`);
const robots = readFileSync("robots.txt", "utf8").replace(/\n*Sitemap:.*$/gm, "").trimEnd() + "\n";
writeFileSync("robots.txt", `${robots}Sitemap: ${origin}sitemap.xml\n`);

// Everything the service worker keeps for offline play.
const files = [...pages, "manifest.webmanifest", ...globSync(["assets/*", "_pracht/state/**/*.json"])].map(file => "/" + file);
const build = JSON.stringify({ id: crypto.randomUUID(), files });
writeFileSync("sw.js", `self.BUILD = ${build};\n${readFileSync("sw.js", "utf8")}`);
