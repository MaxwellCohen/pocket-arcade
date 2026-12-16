# 2026-12-16-i-want-to-build-a-2150d6af

This pracht starter is configured for Static export.

## Commands

- `npm install`
- `npm run dev`
- `npm run build`
- `npm run typecheck`
- `npm run preview`

`pracht build` writes the whole site to `dist/client`. Upload that directory to any static host — there is no server to run. Configure the host to serve `index.html` for directory URLs and to use `404.html` as its error document.

A static export runs no server, so API routes, middleware, and `ssr`/`isg` routes are build errors. Fetch live data from the browser instead, or switch to a serverful adapter.

## Files

- `src/pages/` contains your file-system routes.
- `src/pages/_app.tsx` is the app shell.
- `src/pages/index.tsx` is the home page.
- `src/pages/404.tsx` is the not-found page; pracht wires it automatically.

## Pages-router boundaries

**The pages router has no manifest.** Everything a manifest registers by name is registered by file instead: an `_app.tsx` per directory (the nearest one wraps that subtree), one root `_middleware.ts` applied to every page route, every module in `src/capabilities/`, and `agents` / `constraints` as named exports of `src/pages/_app.config.ts`. A `pages/404.tsx` file supplies the not-found page. Capability HTTP endpoints, WebMCP, remote MCP, typed clients, and `pracht eval` all work. What still needs a manifest: per-route middleware assignment, per-route shell overrides, `group({ pathPrefix })`, explicit route ids, and webhook ISG policies. Pure static exports have no request runtime, so `_middleware.ts` and capability endpoints do not apply there. To move over, eject with `generateRoutesFile` from `@pracht/vite-plugin/pages-router`, remove `pagesDir`, and customize the generated manifest.

Pages-router ISG supports time revalidation only: pair `export const RENDER_MODE = "isg"` with a positive integer such as `export const REVALIDATE = 3600`. Missing or misplaced policies fail `pracht build`, `doctor`, and `verify`. Webhook revalidation and combined policies require an explicit manifest.
- `tsconfig.json` — server-capable whole-project TypeScript checks.
- `tsconfig.client.json` — browser-conditioned checks for routes, shells, islands, and their imports.

## Navigating

Pracht navigates by route id, not by path: `<Link route="index">`, `href("index")`, `navigate({ route: "index" })`. Dynamic routes take their segments through `params`. The id survives a path change, and `pracht typegen` types both the id and its params — so `<Link href>` is a compile error. Use a plain `<a href>` for external and user-provided URLs.

## Checks

- The dev and typecheck scripts generate route, API, and capability types before running.
- `pracht verify` validates routes.
- `pracht plan --write` commits an app-graph snapshot to `.pracht/`; `pracht plan` diffs against it.
- `pracht report` prints a PR-ready summary of both.
