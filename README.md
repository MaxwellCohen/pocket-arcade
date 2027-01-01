# Pocket Arcade

A mobile-first collection of 31 canvas games. Pracht and Preact generate static pages. Each game loads on demand. Scores, recent games and settings stay in local storage. There is no tracking or backend.

- **Action** — Saucer Siege, Noodle Noms, Meteor Mambo, Wall Wrecker, Glutton Glow, Starblaze Squadron, Legion Lanes, Poultry in Motion, Picnic Panic
- **Quick Play** — Wing Wobble, Bonk-a-Burrow, Ping Showdown, Skyscraper Snap, Dash Pants, Basket Bonanza, Pop Rocket, Frog to the Moon, Sushi Slash, Vegland
- **Puzzle** — Gemquake, Number Smoosh, Flip Whiz, Kaboom Field, X Marks the Bot, Copycat Pads, Blackout Bulbs, Shuffle Shift, Bloom Plots, Block Party, Bubble Boogaloo, Marble Mixup

## Develop

Use Node.js 22.18+ and npm.

```sh
npm ci
npm run dev
npm run typecheck
npm run build
npm run preview
```

## Deploy

Set `VITE_SITE_URL` to the public HTTPS origin before building, for example `https://arcade.example.org`. It defaults to `https://pocket-arcade-beta.vercel.app`. Rebuild after changing it so canonical URLs, social previews and the sitemap use the new origin.

Serve **dist/client** at the domain root. Use `npm run build` so the postbuild step writes the sitemap, updates robots.txt and lists the files the service worker keeps. Preserve directory indexes and the generated 404.html. Avoid a catch-all rewrite to the home page.

- **Netlify** — Import the repo, set the build command and publish directory above, and add the origin under environment variables.
- **Vercel** — Select Other, override the build command and output directory as above, and set the origin for Production.
- **Cloudflare Pages** — Connect the repo, choose no framework preset, and use the same build command, output directory and environment variable.
- **GitHub Pages** — Use a user or organization site or a custom domain. Project subpaths are unsupported. Select GitHub Actions as the Pages source. Run npm ci and the build with the origin in the job environment, upload dist/client with actions/upload-pages-artifact and publish with actions/deploy-pages. Grant the job contents read, pages write and id-token write permissions.

Use HTTPS and let browsers revalidate /sw.js. Hashed assets can be cached indefinitely. The first visit keeps the whole site, so after one online visit every game opens offline, its Daily version included. A new build replaces the previous offline copy.

## Add a game

1. Create `src/games/g/<slug>.ts` following `src/games/types.ts`. Export a named `meta: GameMeta` with at least one mode (first is default) and short howTo instructions. Default-export a `StartGame` function.
2. Draw in CSS pixels using the supplied context and dimensions; they stay the same for the whole run, because the page scales the picture when the screen changes. A game that can lay itself out again may return `resize(w, h)` with its cleanup to get the new size instead (see `src/games/types.ts`). Read touches from offsetX and offsetY, which follow that scale. While paused, leave Space and Enter to the focused button. Honor mode, difficulty and isPaused(), reset timing after pauses, report scores with setScore() and finish with gameOver(). Return cleanup that stops frames and removes listeners. Build the picture from `src/games/kit.ts` so games match: `backdrop` fills the whole canvas, `hud` goes on top, `tray` and `powerRow` show power-ups, and `block`, `ball`, `coin`, `star`, `bomb` and `board` are the shared materials.
3. Add a GameInfo entry in `src/games/registry.ts` with the matching slug, name, emoji, blurb, color pair and category. Add the slug to thumbs and save a 4∶5 screenshot as `<dir>/thumbs/<slug>.jpg` (plus `-180/-280/-360.webp` sizes) and run `npm run upload-images -- <dir>` (reads `UPLOADTHING_SECRET` from the gitignored `.env.local`). Images are hosted on UploadThing, not in `public/`.
4. Run typecheck and build. Check the card, /play/<slug>, pause, restart and score persistence. Routes, sitemap and lazy imports are generated automatically.
