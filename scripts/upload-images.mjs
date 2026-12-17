// Upload images to UploadThing and record their URLs in src/images.json.
// Usage: npm run upload-images -- <dir> [file …]  (UPLOADTHING_SECRET from env or .env.local)
// Files are named by their path inside <dir>, e.g. thumbs/jewels-280.webp → "/thumbs/jewels-280.webp".
import { readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
import { join, relative } from "node:path";
import { UTApi, UTFile } from "uploadthing/server";

const apiKey = process.env.UPLOADTHING_SECRET;
if (!apiKey) throw new Error("Set UPLOADTHING_SECRET");
const [dir, ...only] = process.argv.slice(2);
if (!dir) throw new Error("Usage: upload-images <dir> [file …]");

const info = await fetch("https://api.uploadthing.com/v7/getAppInfo", {
  method: "POST", headers: { "x-uploadthing-api-key": apiKey, "content-type": "application/json" }, body: "{}",
}).then(r => r.json());
const token = Buffer.from(JSON.stringify({ apiKey, appId: info.appId, regions: ["sea1"] })).toString("base64");
const utapi = new UTApi({ token, logLevel: "Error" });

const types = { png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", webp: "image/webp", svg: "image/svg+xml" };
const walk = d => readdirSync(d).flatMap(f => statSync(join(d, f)).isDirectory() ? walk(join(d, f)) : [join(d, f)]);
const paths = (only.length ? only.map(f => join(dir, f)) : walk(dir))
  .map(p => relative(dir, p))
  .filter(p => types[p.split(".").pop().toLowerCase()]);

const mapFile = "src/images.json";
const map = JSON.parse(readFileSync(mapFile, "utf8"));
for (let i = 0; i < paths.length; i += 10) {
  const batch = paths.slice(i, i + 10);
  const files = batch.map(p => new UTFile([readFileSync(join(dir, p))], p.replaceAll("/", "-"),
    { type: types[p.split(".").pop().toLowerCase()] }));
  const res = await utapi.uploadFiles(files);
  res.forEach((r, j) => {
    if (r.error) throw new Error(`${batch[j]}: ${r.error.message}`);
    map["/" + batch[j]] = r.data.ufsUrl;
  });
  console.log(`${Math.min(i + 10, paths.length)} / ${paths.length}`);
}
writeFileSync(mapFile, JSON.stringify(Object.fromEntries(Object.entries(map).sort()), null, 2) + "\n");
