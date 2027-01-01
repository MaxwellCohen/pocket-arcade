/**
 * This oracle owns Pocket Arcade's application shell contracts: the game
 * registry and hosted image catalog (`src/games/registry.ts`, `src/images.ts`),
 * SEO metadata generation (`src/pages/_seo.ts#pageHead`), best-score storage
 * lookup (`src/components/record.ts#readBest`), and the `GameApi`
 * contract across every registered game: its lifecycle, the keys it leaves to
 * the page while paused, and touches on a scaled board.
 *
 * ```ts
 * getGame("jewels") // → GameInfo for Gemquake; undefined for unknown slugs
 * thumbUrl("jewels") // → hosted https://uezcely97u.ufs.sh/... URL; null for unknown slugs
 * img("/thumbs/jewels.jpg") // → hosted URL; throws Error for unmapped asset paths
 * pageHead(title, desc, "/play/jewels", imgPath) // → canonical, OpenGraph, and Twitter tags
 * readBest("jewels", { mode: "classic", difficulty: "normal" }) // → best score or 0
 * start(api) // → runs 10 frames with finite draws, freezes on pause, cleans up all RAFs & listeners
 * // → Space and Enter still press the focused button when paused
 * // → a touch lands on the same spot when the board is shown at another size
 * start(api).resize?.(w, h) // → the picture of a run started at w × h
 * start(api) // → never passes a negative radius to arc, arcTo, ellipse, roundRect, or createRadialGradient
 * ```
 *
 * Why does a newly added game break the home page, social previews, or mobile
 * restarts if any piece drifts? The registry drives static routes, sitemap,
 * responsive WebP thumbnails, unlock thresholds, and lazy imports; meanwhile
 * every game must honor `isPaused()` across background switches and detach all
 * listeners and frames on cleanup so restarts never double-fire inputs.
 *
 * Four moving parts govern the application shell: catalog integrity (registry
 * + UploadThing image map), SEO head generation (`pageHead`), best-score key
 * dispatch (`readBest`), and the every-game `GameApi` lifecycle harness.
 *
 * Laws:
 * - For every registered game and unknown slug, `getGame`, `thumbUrl`, `img`,
 *   and `loadGame` stay consistent: unique slugs, valid categories and card
 *   metadata, strictly increasing positive `unlock` pairs, throwing `img` on
 *   missing paths, and loadable `{ start, meta }` with non-empty unique modes
 *   and instructions. Every registered game gets a hosted thumbnail plus
 *   180/280/360 WebP URLs.
 * - For every title, description, path, and relative/absolute/default image,
 *   `pageHead` builds canonical URL `SITE_URL + path`, mirrors it to `og:url`,
 *   prefixes relative images with `SITE_URL` while keeping `http(s)` images
 *   verbatim, and emits all required OpenGraph and Twitter Card meta tags.
 * - For every game slug, mode, difficulty, optional daily date, and storage
 *   state, `readBest` reads `arcade:daily:<date>:<slug>` when `date` is set
 *   and `arcade:best:<slug>:<mode>:<difficulty>` otherwise, returning
 *   `Number(stored) || 0` and falling back to `0` if storage throws.
 * - For every game in the registry, `start(api)` runs frames
 *   without throwing or emitting non-finite canvas coordinates, freezes score,
 *   game-over, and haptics under pointer/keyboard input while `isPaused()` is
 *   true across a 60-second pause, resumes without instant death, and cancels
 *   every animation frame and event listener on `cleanup()`.
 * - For every game, Space and Enter press the focused button while paused. A
 *   browser presses the button itself unless the page cancels the key's
 *   `keydown` or `keyup`, so a game that cancels either one leaves Resume dead.
 * - For every game and board size, a touch does the same thing at the same
 *   spot of the picture. The player rescales a running board with a CSS
 *   transform, where `offsetX` stays in the board's own pixels and `clientX`
 *   does not.
 * - For every game that can lay itself out again, `resize(w, h)` gives the
 *   picture and the touches of a run started at that size, and turning back
 *   gives the first picture again. It draws at once, even while paused,
 *   because a canvas is blank after its size changes.
 * - For every game, no shape is drawn with a negative radius. A real canvas
 *   throws there, so a tile that shrinks to `roundRect(x, y, 2, 2, -0.76)` on
 *   its last frames ends the run; a mock that accepts the call hides it. The
 *   edge lives in clears, bursts, and fades, so this law plays each mode under
 *   seeded taps, drags, and keys, and restarts it whenever a run ends.
 *
 * Each model derives expected outputs directly from the catalog invariants,
 * URL rules, storage map, and `GameApi` contract in `src/games/types.ts`. The
 * touch law needs no model of any game: it plays one seeded run twice, on a
 * full-size and a rescaled board, and compares every draw call and score.
 * The resize law plays the same way: one seeded run is turned, another starts
 * there, and nothing may part them.
 * The radius law reads each call's radius arguments by the HTML Standard's rule.
 *
 * Limits: The lifecycle harness mocks Canvas2D, `Path2D`, `requestAnimationFrame`,
 * and DOM event targets in Node to verify lifecycle, pause isolation, finite
 * geometry, and cleanup; visual aesthetics and full playthrough win paths are
 * outside this headless harness. The radius law covers the states that its
 * seeded input reaches in a bounded run, not every state of every game.
 */

import fc from "fast-check";
import { differs, oracleProperty, pass, violation } from "@tanstack/oracles";
import { categories, games, getGame, loadGame, thumbUrl } from "../src/games/registry";
import imagesJson from "../src/images.json";
import { IMAGE_ORIGIN, img } from "../src/images";
import { createMemoryStorage, withStorage } from "./support/storage";
import { readBest } from "../src/components/record";
import { dailyRandom } from "../src/components/daily";
import type { Difficulty } from "../src/games/types";

// The radius arguments of a path call, by the HTML Standard's signatures. A
// canvas throws when any of them is negative.
function negativeRadius(call: string, args: ReadonlyArray<unknown>): boolean {
  const radii = (() => {
    switch (call) {
      case "arc":
        return [args[2]];
      case "arcTo":
        return [args[4]];
      case "ellipse":
        return [args[2], args[3]];
      case "createRadialGradient":
        return [args[2], args[5]];
      case "roundRect":
        // One radius or a list of them, each a number or an { x, y } point.
        return [args[4]].flat().flatMap((r) => (typeof r === "object" && r ? Object.values(r) : [r]));
      default:
        return [];
    }
  })();
  return radii.some((r) => typeof r === "number" && r < 0);
}

// Path2D is one global class, so its calls report to the harness that is
// playing now.
let onPathCall: (call: string, args: ReadonlyArray<unknown>) => void = () => {};

// Ensure Path2D exists in Node for games (such as gulp.ts) that instantiate
// static Path2D silhouettes at module load time.
if (typeof globalThis.Path2D === "undefined") {
  class MockPath2D {
    d?: string;
    constructor(d?: string | MockPath2D) {
      this.d = typeof d === "string" ? d : d?.d;
    }
    moveTo() {}
    lineTo() {}
    closePath() {}
    arc(...args: unknown[]) {
      onPathCall("arc", args);
    }
    arcTo(...args: unknown[]) {
      onPathCall("arcTo", args);
    }
    ellipse(...args: unknown[]) {
      onPathCall("ellipse", args);
    }
    rect() {}
    roundRect(...args: unknown[]) {
      onPathCall("roundRect", args);
    }
    bezierCurveTo() {}
    quadraticCurveTo() {}
    addPath() {}
  }
  (globalThis as unknown as { Path2D: unknown }).Path2D = MockPath2D;
}

// ============================================================================
// 1. Registry & Images integrity
// ============================================================================

interface RegistryCase {
  slug: string;
  known: boolean;
}

const KNOWN_SLUGS: ReadonlyArray<string> = [
  "jewels",
  "invaders",
  "gobble",
  "rocks",
  "bricks",
  "flap",
  "merge",
  "memory",
  "bop",
  "mines",
  "tictac",
  "paddle",
  "stack",
  "runner",
  "simon",
  "lights",
  "catch",
  "pop",
  "slide",
  "hop",
  "gulp",
  "strike",
  "bloom",
  "legion",
  "cross",
  "slice",
  "blocks",
  "vegland",
  "sort",
  "bubbles",
  "picnic",
];

const WIDE_ASPECT_SLUGS = new Set(["runner", "gulp"]);
const NEW_BADGE_SLUGS = new Set(["gulp", "strike", "bloom", "legion", "cross", "slice", "blocks", "vegland", "sort", "bubbles", "picnic"]);

const REGISTRY_CASES: ReadonlyArray<RegistryCase> = [
  ...KNOWN_SLUGS.map((slug) => ({ slug, known: true })),
  { slug: "nonexistent-game", known: false },
  { slug: "", known: false },
];

const CATEGORY_IDS = new Set(categories.map((c) => c.id));

oracleProperty({
  id: "registry-and-images-integrity",
  owns: [
    "src/games/registry.ts#getGame",
    "src/games/registry.ts#thumbUrl",
    "src/games/registry.ts#loadGame",
    "src/images.ts#img",
  ],
  law: {
    statement:
      "For every registered game and unknown slug, getGame, thumbUrl, img, and loadGame agree on existence, valid card metadata, category and unlock ordering, and loadable GameMeta + StartGame modules; every registered game gets hosted HTTPS artwork URLs (jpg + 180/280/360 webp).",
    authority:
      "README.md ('Add a game'), src/games/registry.ts, src/images.ts, src/pages/index.tsx:19-30; Decision by MaxwellCohen (GitHub MaxwellCohen), 2026-12-18: every registered game faces the catalog law, with its thumbnail art uploaded to match the other games.",
    limits:
      "Checks asset mapping in src/images.json and module loading; does not perform live network HTTP fetches against UploadThing.",
  },
  histories: {
    enumerated: REGISTRY_CASES,
    states: ["known-game", "unknown-slug"],
  },
  label: (h) => (h.known ? `game:${h.slug}` : `unknown:${h.slug || "empty"}`),
  model: (plan) => ({
    known: plan.known,
    slug: plan.slug,
  }),
  reached: (plan) => (plan.known ? ["known-game"] : ["unknown-slug"]),
  driver: async (plan, observe) => {
    try {
      const info = getGame(plan.slug);
      const thumb = thumbUrl(plan.slug);
      const loaded = await loadGame(plan.slug);

      if (!plan.known) {
        observe("found", info !== undefined);
        observe("thumb", thumb);
        observe("loaded", loaded !== null);
        let imgThrew = false;
        try {
          img(`/thumbs/${plan.slug || "missing"}.jpg`);
        } catch {
          imgThrew = true;
        }
        observe("unknownImgThrew", imgThrew);
        observe("error", null);
        return;
      }

      const validGestures = new Set(["tap", "swipe", "drag", "hold", "tapCells"]);
      observe("found", info !== undefined && info.slug === plan.slug);
      observe("uniqueSlug", games.filter((g) => g.slug === plan.slug).length === 1);
      observe("validCategory", info !== undefined && CATEGORY_IDS.has(info.category));
      observe(
        "validCardMetadata",
        info !== undefined &&
          typeof info.name === "string" &&
          info.name.length > 0 &&
          typeof info.emoji === "string" &&
          info.emoji.length > 0 &&
          typeof info.blurb === "string" &&
          info.blurb.length > 0 &&
          typeof info.tip === "string" &&
          info.tip.length > 0 &&
          info.gesture !== undefined &&
          validGestures.has(info.gesture) &&
          (WIDE_ASPECT_SLUGS.has(plan.slug)
            ? typeof info.aspect === "number" && info.aspect > 1
            : info.aspect === undefined) &&
          (NEW_BADGE_SLUGS.has(plan.slug) ? info.isNew === true : info.isNew === undefined),
      );
      observe(
        "validUnlock",
        info !== undefined && info.unlock[0] > 0 && info.unlock[1] > info.unlock[0],
      );
      // Artwork: all four image paths must resolve (img throws otherwise,
      // recorded as an error) to hosted URLs, and thumbUrl is the jpg.
      const jpg = img(`/thumbs/${plan.slug}.jpg`);
      const variants = [jpg, ...[180, 280, 360].map((px) => img(`/thumbs/${plan.slug}-${px}.webp`))];
      observe("thumbMatchesImg", thumb === jpg);
      observe("allUrlsHosted", variants.every((u) => u.startsWith(IMAGE_ORIGIN)));
      observe("loadedStartFn", loaded !== null && typeof loaded.start === "function");
      const modeIds = loaded?.meta.modes.map((m) => m.id) ?? [];
      observe(
        "validMeta",
        loaded !== null &&
          modeIds.length >= 1 &&
          new Set(modeIds).size === modeIds.length &&
          loaded.meta.howTo.length >= 1,
      );
      observe("error", null);
    } catch (err) {
      observe("error", err instanceof Error ? err.message : String(err));
    }
  },
  check: (_plan, observations, expected) => {
    const get = (cp: string) => observations.find((o) => o.checkpoint === cp)?.value;
    const errV = differs("error", "registry-and-images-integrity", get("error"), null);
    if (errV) return errV;

    if (!expected.known) {
      return (
        differs("found", "registry-and-images-integrity", get("found"), false) ??
        differs("thumb", "registry-and-images-integrity", get("thumb"), null) ??
        differs("loaded", "registry-and-images-integrity", get("loaded"), false) ??
        differs("unknownImgThrew", "registry-and-images-integrity", get("unknownImgThrew"), true) ??
        pass
      );
    }

    return (
      differs("found", "registry-and-images-integrity", get("found"), true) ??
      differs("uniqueSlug", "registry-and-images-integrity", get("uniqueSlug"), true) ??
      differs("validCategory", "registry-and-images-integrity", get("validCategory"), true) ??
      differs("validCardMetadata", "registry-and-images-integrity", get("validCardMetadata"), true) ??
      differs("validUnlock", "registry-and-images-integrity", get("validUnlock"), true) ??
      differs("thumbMatchesImg", "registry-and-images-integrity", get("thumbMatchesImg"), true) ??
      differs("allUrlsHosted", "registry-and-images-integrity", get("allUrlsHosted"), true) ??
      differs("loadedStartFn", "registry-and-images-integrity", get("loadedStartFn"), true) ??
      differs("validMeta", "registry-and-images-integrity", get("validMeta"), true) ??
      pass
    );
  },
  calibrations: [
    {
      name: "rejects missing thumbnail URL for a registered game",
      law: "registry-and-images-integrity",
      history: { enumerated: "game:jewels" },
      corrupt: (trace) =>
        trace.map((o) => (o.checkpoint === "thumbMatchesImg" ? { ...o, value: false } : o)),
    },
    {
      name: "rejects unmapped image path failing to throw",
      law: "registry-and-images-integrity",
      history: { enumerated: "unknown:nonexistent-game" },
      corrupt: (trace) =>
        trace.map((o) => (o.checkpoint === "unknownImgThrew" ? { ...o, value: false } : o)),
    },
  ],
});

// ============================================================================
// 2. SEO pageHead
// ============================================================================

interface SeoHistory {
  title: string;
  description: string;
  path: string;
  imageKind: "default" | "relative" | "absolute";
  imagePath: string;
}

const SITE_ORIGIN = "https://pocket-arcade-beta.vercel.app";
const DEFAULT_OG_IMAGE = (imagesJson as Record<string, string>)["/og.png"]!;

const seoArb: fc.Arbitrary<SeoHistory> = fc.record({
  title: fc.string({ unit: "binary", minLength: 1, maxLength: 40 }),
  description: fc.string({ unit: "binary", minLength: 1, maxLength: 80 }),
  path: fc.constantFrom("/", "/trophies", "/play/jewels", "/play/bloom"),
  imageKind: fc.constantFrom<"default" | "relative" | "absolute">("default", "relative", "absolute"),
  imagePath: fc.constantFrom("/custom-og.png", "/thumbs/card.png"),
});

// Independent model of the SEO head contract.
function modelPageHead(h: SeoHistory) {
  const url = `${SITE_ORIGIN}${h.path}`;
  const imageUrl =
    h.imageKind === "default"
      ? DEFAULT_OG_IMAGE
      : h.imageKind === "absolute"
        ? `https://cdn.example.com${h.imagePath}`
        : `${SITE_ORIGIN}${h.imagePath}`;
  return {
    title: h.title,
    link: [{ rel: "canonical", href: url }],
    meta: [
      { name: "description", content: h.description },
      { property: "og:type", content: "website" },
      { property: "og:site_name", content: "Pocket Arcade" },
      { property: "og:title", content: h.title },
      { property: "og:description", content: h.description },
      { property: "og:url", content: url },
      { property: "og:image", content: imageUrl },
      { property: "og:image:width", content: "1200" },
      { property: "og:image:height", content: "630" },
      { property: "og:image:alt", content: "Pocket Arcade" },
      { name: "twitter:card", content: "summary_large_image" },
      { name: "twitter:title", content: h.title },
      { name: "twitter:description", content: h.description },
      { name: "twitter:image", content: imageUrl },
    ],
  };
}

oracleProperty({
  id: "seo-page-head",
  owns: ["src/pages/_seo.ts#pageHead"],
  law: {
    statement:
      "For every title, description, path, and optional relative or absolute image URL, pageHead emits canonical link SITE_URL + path, resolves relative images against SITE_URL while keeping absolute http(s) URLs intact, and populates all OpenGraph and Twitter meta tags.",
    authority: "src/pages/_seo.ts:5-27 and README.md ('canonical URLs, social previews')",
    limits: "Uses the default SITE_URL when VITE_SITE_URL is unset in the test environment.",
  },
  histories: {
    arbitrary: seoArb,
    runs: 80,
    fixedSeeds: [42],
    states: ["default-image", "relative-image", "absolute-image"],
    constructed: [
      {
        name: "default OG image uses hosted /og.png",
        enters: ["default-image"],
        build: (base): SeoHistory => ({ ...base, imageKind: "default", path: "/" }),
      },
      {
        name: "relative image path is prefixed with SITE_URL",
        enters: ["relative-image"],
        build: (base): SeoHistory => ({ ...base, imageKind: "relative", path: "/play/jewels" }),
      },
      {
        name: "absolute https image URL is kept verbatim",
        enters: ["absolute-image"],
        build: (base): SeoHistory => ({ ...base, imageKind: "absolute", path: "/trophies" }),
      },
    ],
  },
  model: (plan) => modelPageHead(plan),
  reached: (plan) => [`${plan.imageKind}-image`],
  driver: async (plan, observe) => {
    try {
      const { pageHead } = await import("../src/pages/_seo");
      const actual =
        plan.imageKind === "default"
          ? pageHead(plan.title, plan.description, plan.path)
          : plan.imageKind === "absolute"
            ? pageHead(plan.title, plan.description, plan.path, `https://cdn.example.com${plan.imagePath}`)
            : pageHead(plan.title, plan.description, plan.path, plan.imagePath);
      observe("head", actual);
      observe("error", null);
    } catch (err) {
      observe("error", err instanceof Error ? err.message : String(err));
    }
  },
  check: (_plan, observations, expected) => {
    const err = observations.find((o) => o.checkpoint === "error")?.value;
    const head = observations.find((o) => o.checkpoint === "head")?.value;
    return (
      differs("error", "seo-page-head", err, null) ??
      differs("head", "seo-page-head", head, expected) ??
      pass
    );
  },
  calibrations: [
    {
      name: "rejects failing to prefix relative image URL",
      law: "seo-page-head",
      history: { constructed: "relative image path is prefixed with SITE_URL" },
      corrupt: (trace) =>
        trace.map((o) => {
          if (o.checkpoint !== "head") return o;
          const v = o.value as ReturnType<typeof modelPageHead>;
          return {
            ...o,
            value: {
              ...v,
              meta: v.meta.map((m) => ("property" in m && m.property === "og:image" ? { ...m, content: "/custom-og.png" } : m)),
            },
          };
        }),
    },
  ],
});

// ============================================================================
// 3. readBest
// ============================================================================

interface ReadBestHistory {
  slug: string;
  mode: string;
  difficulty: Difficulty;
  date: string | null;
  storedNormal: string | null;
  storedDaily: string | null;
  throwing: boolean;
}

const scoreStrArb = fc.oneof(
  fc.constant(null),
  fc.constant("0"),
  fc.constant("corrupt"),
  fc.integer({ min: 1, max: 150000 }).map(String, (s: unknown) => {
    if (typeof s !== "string") throw new Error("not string");
    const n = Number(s);
    if (!Number.isInteger(n) || n < 1 || n > 150000 || String(n) !== s) throw new Error("bad int");
    return n;
  }),
);

const readBestArb: fc.Arbitrary<ReadBestHistory> = fc.record({
  slug: fc.constantFrom("jewels", "bricks", "bloom", "strike"),
  mode: fc.constantFrom("classic", "timed", "zen"),
  difficulty: fc.constantFrom<Difficulty>("easy", "normal", "hard"),
  date: fc.option(fc.constantFrom("2026-12-16", "2026-12-17"), { nil: null }),
  storedNormal: scoreStrArb,
  storedDaily: scoreStrArb,
  throwing: fc.boolean(),
});

function modelReadBest(h: ReadBestHistory): number {
  if (h.throwing) return 0;
  const raw = h.date !== null ? h.storedDaily : h.storedNormal;
  if (raw === null) return 0;
  return Number(raw) || 0;
}

oracleProperty({
  id: "read-best-lookup",
  owns: ["src/components/record.ts#readBest"],
  law: {
    statement:
      "For every slug, mode, difficulty, optional daily date, and storage state, readBest reads arcade:daily:<date>:<slug> when date is set and arcade:best:<slug>:<mode>:<difficulty> otherwise, returning Number(value) || 0 and 0 if storage throws.",
    authority: "src/components/record.ts (`bestKey`, `readBest`)",
    limits: "Covers finite non-negative integer scores, missing keys, non-numeric strings, and throwing storage.",
  },
  histories: {
    arbitrary: readBestArb,
    runs: 100,
    fixedSeeds: [42],
    states: ["normal-present", "daily-present", "missing", "corrupt", "throwing"],
    constructed: [
      {
        name: "normal mode reads mode+difficulty key instead of daily key",
        enters: ["normal-present"],
        build: (base): ReadBestHistory => ({
          ...base,
          date: null,
          storedNormal: "4200",
          storedDaily: "9900",
          throwing: false,
        }),
      },
      {
        name: "daily mode reads daily key instead of normal key",
        enters: ["daily-present"],
        build: (base): ReadBestHistory => ({
          ...base,
          date: "2026-12-17",
          storedNormal: "4200",
          storedDaily: "9900",
          throwing: false,
        }),
      },
      {
        name: "missing entry returns 0",
        enters: ["missing"],
        build: (base): ReadBestHistory => ({
          ...base,
          date: null,
          storedNormal: null,
          throwing: false,
        }),
      },
      {
        name: "non-numeric entry falls back to 0",
        enters: ["corrupt"],
        build: (base): ReadBestHistory => ({
          ...base,
          date: null,
          storedNormal: "corrupt",
          throwing: false,
        }),
      },
      {
        name: "throwing storage falls back to 0",
        enters: ["throwing"],
        build: (base): ReadBestHistory => ({
          ...base,
          date: null,
          storedNormal: "4200",
          throwing: true,
        }),
      },
    ],
  },
  model: (plan) => modelReadBest(plan),
  reached: (plan) => {
    if (plan.throwing) return ["throwing"];
    const raw = plan.date !== null ? plan.storedDaily : plan.storedNormal;
    if (raw === null) return ["missing"];
    if (raw === "corrupt") return ["corrupt"];
    return [plan.date !== null ? "daily-present" : "normal-present"];
  },
  driver: (plan, observe) => {
    const initial: Record<string, string> = {};
    if (plan.storedNormal !== null) {
      initial[`arcade:best:${plan.slug}:${plan.mode}:${plan.difficulty}`] = plan.storedNormal;
    }
    if (plan.date !== null && plan.storedDaily !== null) {
      initial[`arcade:daily:${plan.date}:${plan.slug}`] = plan.storedDaily;
    }
    const storage = createMemoryStorage(initial, plan.throwing);
    try {
      const settings =
        plan.date !== null
          ? { mode: plan.mode, difficulty: plan.difficulty, date: plan.date }
          : { mode: plan.mode, difficulty: plan.difficulty };
      const best = withStorage(storage, () => readBest(plan.slug, settings));
      observe("best", best);
      observe("error", null);
    } catch (err) {
      observe("error", err instanceof Error ? err.message : String(err));
    }
  },
  check: (_plan, observations, expected) => {
    const err = observations.find((o) => o.checkpoint === "error")?.value;
    const best = observations.find((o) => o.checkpoint === "best")?.value;
    return (
      differs("error", "read-best-lookup", err, null) ??
      differs("best", "read-best-lookup", best, expected) ??
      pass
    );
  },
  calibrations: [
    {
      name: "rejects reading normal key during daily challenge",
      law: "read-best-lookup",
      history: { constructed: "daily mode reads daily key instead of normal key" },
      corrupt: (trace) => trace.map((o) => (o.checkpoint === "best" ? { ...o, value: 4200 } : o)),
    },
  ],
});

// ============================================================================
// 4. Every registered game's GameApi lifecycle contract
// ============================================================================

/** How the board is shown: its CSS scale and the screen position of its corner. */
interface Shown {
  scale: number;
  left: number;
  top: number;
}
const FULL_SIZE: Shown = { scale: 1, left: 0, top: 0 };

// Calls that put pixels on the canvas.
const DRAW_CALLS = new Set(["fill", "stroke", "fillRect", "strokeRect", "fillText", "strokeText", "drawImage", "putImageData"]);

function createGameHarness(w = 390, h = 700, shown = FULL_SIZE) {
  let nowMs = 1000;
  let nextRafId = 1;
  const rafMap = new Map<number, FrameRequestCallback>();
  const nonFiniteCalls: string[] = [];
  const negativeRadiusCalls = new Set<string>();
  const checkRadius = (call: string, args: ReadonlyArray<unknown>) => {
    if (negativeRadius(call, args)) negativeRadiusCalls.add(call);
  };
  onPathCall = checkRadius;
  let drawCalls = 0;
  const drawn: string[] = [];
  let recording = false;

  type Listener = { target: string; type: string; fn: (e: unknown) => void; capture: boolean };
  const makeTarget = (targetName: string) => {
    const active: Listener[] = [];
    const remove = (type: string, fn: (e: unknown) => void, capture: boolean) => {
      const idx = active.findIndex((l) => l.type === type && l.fn === fn && l.capture === capture);
      if (idx >= 0) active.splice(idx, 1);
    };
    return {
      active,
      addEventListener(
        type: string,
        fn: (e: unknown) => void,
        opts?: boolean | { capture?: boolean; signal?: AbortSignal },
      ) {
        const capture = typeof opts === "boolean" ? opts : Boolean(opts?.capture);
        const signal = typeof opts === "object" && opts ? opts.signal : undefined;
        if (signal?.aborted) return;
        active.push({ target: targetName, type, fn, capture });
        if (signal) {
          signal.addEventListener("abort", () => remove(type, fn, capture), { once: true });
        }
      },
      removeEventListener(type: string, fn: (e: unknown) => void, opts?: boolean | { capture?: boolean }) {
        const capture = typeof opts === "boolean" ? opts : Boolean(opts?.capture);
        remove(type, fn, capture);
      },
      // One handler may serve several event types, so each event names its own.
      dispatch(type: string, event: object) {
        for (const l of [...active]) {
          if (l.type === type) l.fn({ ...event, type });
        }
      },
    };
  };

  const winL = makeTarget("window");
  const docL = makeTarget("document");
  const cvsL = makeTarget("canvas");

  const gradient = () => ({ addColorStop() {} });
  const makeCtx = (): CanvasRenderingContext2D =>
    new Proxy(
      {
        canvas: null,
        createLinearGradient: (...args: unknown[]) => {
          if (args.some((a) => typeof a === "number" && !Number.isFinite(a))) {
            nonFiniteCalls.push("createLinearGradient");
          }
          return gradient();
        },
        createRadialGradient: (...args: unknown[]) => {
          if (args.some((a) => typeof a === "number" && !Number.isFinite(a))) {
            nonFiniteCalls.push("createRadialGradient");
          }
          checkRadius("createRadialGradient", args);
          return gradient();
        },
        createPattern: () => ({}),
        measureText: (t: string) => ({ width: String(t).length * 8 }),
        getImageData: () => ({ data: new Uint8ClampedArray(4) }),
      } as Record<string, unknown>,
      {
        get(target, prop) {
          if (prop in target) return target[prop as string];
          return (...args: unknown[]) => {
            if (DRAW_CALLS.has(String(prop))) drawCalls++;
            // Every call, paths and transforms included: they carry the positions.
            if (recording) drawn.push(`${String(prop)} ${args.map((a) => (typeof a === "number" ? a.toFixed(6) : typeof a)).join(" ")}`);
            if (args.some((a) => typeof a === "number" && !Number.isFinite(a))) {
              nonFiniteCalls.push(String(prop));
            }
            checkRadius(String(prop), args);
          };
        },
        set(target, prop, val) {
          // A canvas silently ignores a non-finite number or a NaN color/font,
          // so the frame draws with stale state instead of failing.
          if (
            (typeof val === "number" && !Number.isFinite(val)) ||
            (typeof val === "string" && /NaN|Infinity|undefined/.test(val))
          ) {
            nonFiniteCalls.push(`set ${String(prop)}=${String(val)}`);
          }
          target[prop as string] = val;
          return true;
        },
      },
    ) as unknown as CanvasRenderingContext2D;

  const canvas = {
    width: w,
    height: h,
    style: {},
    setPointerCapture() {},
    releasePointerCapture() {},
    hasPointerCapture: () => false,
    getBoundingClientRect: () => {
      const { scale, left, top } = shown;
      const [width, height] = [w * scale, h * scale];
      return { left, top, x: left, y: top, width, height, right: left + width, bottom: top + height };
    },
    getContext: () => makeCtx(),
    ...cvsL,
  } as unknown as HTMLCanvasElement;
  const ctx = makeCtx();

  const g = globalThis as Record<string, unknown>;
  const saved = {
    window: g.window,
    document: g.document,
    requestAnimationFrame: g.requestAnimationFrame,
    cancelAnimationFrame: g.cancelAnimationFrame,
    performance: g.performance,
    devicePixelRatio: g.devicePixelRatio,
    HTMLButtonElement: g.HTMLButtonElement,
    HTMLAnchorElement: g.HTMLAnchorElement,
  };

  const raf = (cb: FrameRequestCallback) => {
    const id = nextRafId++;
    rafMap.set(id, cb);
    return id;
  };
  const caf = (id: number) => {
    rafMap.delete(id);
  };

  g.devicePixelRatio = 2;
  g.performance = { now: () => nowMs };
  // Games ask whether a key press belongs to a focused button or link.
  g.HTMLButtonElement = class {};
  g.HTMLAnchorElement = class {};
  g.requestAnimationFrame = raf;
  g.cancelAnimationFrame = caf;
  g.document = {
    hidden: false,
    createElement: () => ({
      width: w,
      height: h,
      style: {},
      getContext: () => makeCtx(),
      addEventListener() {},
      removeEventListener() {},
    }),
    ...docL,
  };
  g.window = {
    devicePixelRatio: 2,
    innerWidth: w,
    innerHeight: h,
    matchMedia: () => ({ matches: false, addEventListener() {}, removeEventListener() {} }),
    requestAnimationFrame: raf,
    cancelAnimationFrame: caf,
    setTimeout: globalThis.setTimeout,
    clearTimeout: globalThis.clearTimeout,
    ...winL,
  };

  return {
    canvas,
    ctx,
    winL,
    cvsL,
    nonFiniteCalls,
    negativeRadiusCalls,
    drawCalls: () => drawCalls,
    drawn,
    /** Steps one frame and adds its picture to `drawn`. */
    recordFrame() {
      recording = true;
      this.stepFrame();
      recording = false;
    },
    stepFrame(dtMs = 16.666) {
      nowMs += dtMs;
      const entries = Array.from(rafMap.entries());
      rafMap.clear();
      for (const [, cb] of entries) cb(nowMs);
    },
    advanceTime(ms: number) {
      nowMs += ms;
    },
    activeRafs: () => rafMap.size,
    leakedListeners: () =>
      [...winL.active, ...docL.active, ...cvsL.active].map((l) => `${l.target}:${l.type}`),
    restore() {
      onPathCall = () => {};
      for (const [k, v] of Object.entries(saved)) {
        if (v === undefined) delete g[k];
        else g[k] = v;
      }
    },
  };
}

// The known catalog plus every other slug in the registry. A newly added game
// faces the lifecycle law the moment it is registered, whether or not its
// artwork is hosted yet, and a known game that drops out of the registry is
// still played here, so its missing module fails the law instead of
// silently leaving the domain.
const ALL_SLUGS: ReadonlyArray<string> = [...new Set([...KNOWN_SLUGS, ...games.map((g) => g.slug)])];

oracleProperty({
  id: "all-games-contract",
  owns: ["src/games/registry.ts#loadGame"],
  law: {
    statement:
      "For every game in the Pocket Arcade registry, starting the game on every mode renders finite canvas frames, freezes score, game-over, and haptics under input during a 60-second pause, resumes without instant death, and leaks zero RAF handles or event listeners after cleanup().",
    authority:
      "src/games/types.ts:23-61 (GameApi contract: draw in CSS pixels, honor mode/difficulty/isPaused, reset timing after pauses, cleanup stops frames and removes listeners)",
    limits:
      "Headless Canvas2D/DOM mock verifies contract invariants across every registered game; visual quality and full gameplay balance require browser testing.",
  },
  histories: {
    enumerated: ALL_SLUGS,
    states: ["action", "quick", "puzzle"],
  },
  label: (slug) => `play:${slug}`,
  model: () => ({
    nonFiniteDraws: [] as string[],
    blankModes: [] as string[],
    pausedViolations: 0,
    resumeGameOver: false,
    leakedRafs: 0,
    leakedListeners: [] as string[],
  }),
  reached: (slug) => {
    const info = getGame(slug);
    return info ? [info.category] : [];
  },
  driver: async (slug, observe) => {
    const info = getGame(slug);
    if (!info) {
      observe("error", `getGame(${slug}) returned undefined`);
      return;
    }
    const loaded = await loadGame(slug);
    if (!loaded) {
      observe("error", `loadGame(${slug}) returned null`);
      return;
    }
    const { start, meta } = loaded;
    const nonFinite: string[] = [];
    const blankModes: string[] = [];
    let pausedViolations = 0;
    let resumeGameOver = false;
    let totalLeakedRafs = 0;
    const allLeakedListeners: string[] = [];

    try {
      for (let mIdx = 0; mIdx < meta.modes.length; mIdx++) {
        const mode = meta.modes[mIdx]!;
        const harness = createGameHarness(390, 700);
        let paused = false;
        let ended = false;
        try {
          const cleanup = start({
            ctx: harness.ctx,
            canvas: harness.canvas,
            w: 390,
            h: 700,
            theme: { a: info.colors[0], b: info.colors[1] },
            mode: mode.id,
            difficulty: "normal",
            haptic() {
              if (paused) pausedViolations++;
            },
            isPaused: () => paused,
            daily: true,
            random: dailyRandom(`2026-12-17:${slug}`),
            skin: mIdx % 3,
            setScore() {
              if (paused) pausedViolations++;
            },
            gameOver() {
              ended = true;
              if (paused) pausedViolations++;
            },
          });

          // Active frames
          for (let f = 0; f < 10; f++) harness.stepFrame(16.666);
          if (harness.drawCalls() === 0) blankModes.push(mode.id);

          // Pause for 60s and send pointer + keyboard input
          const endedBeforePause = ended;
          paused = true;
          for (let f = 0; f < 5; f++) harness.stepFrame(100);
          const fakePtr = {
            clientX: 195,
            clientY: 350,
            pointerId: 1,
            button: 0,
            buttons: 1,
            preventDefault() {},
          };
          const fakeKey = { key: "ArrowRight", code: "ArrowRight", repeat: false, preventDefault() {} };
          harness.cvsL.dispatch("pointerdown", fakePtr);
          harness.cvsL.dispatch("pointermove", { ...fakePtr, clientX: 235 });
          harness.cvsL.dispatch("pointerup", fakePtr);
          harness.winL.dispatch("keydown", fakeKey);
          harness.winL.dispatch("keydown", { ...fakeKey, key: " ", code: "Space" });
          harness.advanceTime(60000);
          harness.stepFrame(16.666);

          // Resume after 60s pause
          paused = false;
          harness.stepFrame(16.666);
          harness.stepFrame(16.666);
          if (!endedBeforePause && ended) resumeGameOver = true;

          // Cleanup must stop all RAF loops and remove all event listeners
          cleanup();
          nonFinite.push(...harness.nonFiniteCalls.map((call) => `${mode.id}: ${call}`));
          totalLeakedRafs += harness.activeRafs();
          allLeakedListeners.push(...harness.leakedListeners());
        } finally {
          harness.restore();
        }
      }
      observe("lifecycle", {
        nonFiniteDraws: [...new Set(nonFinite)].slice(0, 5),
        blankModes,
        pausedViolations,
        resumeGameOver,
        leakedRafs: totalLeakedRafs,
        leakedListeners: allLeakedListeners,
      });
      observe("error", null);
    } catch (err) {
      observe("error", err instanceof Error ? err.message : String(err));
    }
  },
  check: (_plan, observations, expected) => {
    const err = observations.find((o) => o.checkpoint === "error")?.value;
    const errV = differs("error", "all-games-contract", err, null);
    if (errV) return errV;
    const lifecycle = observations.find((o) => o.checkpoint === "lifecycle")?.value;
    if (!lifecycle) {
      return violation("lifecycle", "missing lifecycle observation", "all-games-contract");
    }
    return differs("lifecycle", "all-games-contract", lifecycle, expected) ?? pass;
  },
  calibrations: [
    {
      name: "rejects leaked event listener after cleanup",
      law: "all-games-contract",
      history: { enumerated: "play:jewels" },
      corrupt: (trace) =>
        trace.map((o) => {
          if (o.checkpoint !== "lifecycle") return o;
          const v = o.value as {
            nonFiniteDraws: string[];
            blankModes: string[];
            pausedViolations: number;
            resumeGameOver: boolean;
            leakedRafs: number;
            leakedListeners: string[];
          };
          return { ...o, value: { ...v, leakedListeners: ["window:keydown"] } };
        }),
    },
    {
      name: "a mode whose frames draw nothing",
      law: "all-games-contract",
      history: { enumerated: "play:bloom" },
      corrupt: (trace) =>
        trace.map((o) =>
          o.checkpoint === "lifecycle" ? { ...o, value: { ...(o.value as object), blankModes: ["zen"] } } : o,
        ),
    },
    {
      name: "a NaN alpha written to the context",
      law: "all-games-contract",
      history: { enumerated: "play:flap" },
      corrupt: (trace) =>
        trace.map((o) =>
          o.checkpoint === "lifecycle"
            ? { ...o, value: { ...(o.value as object), nonFiniteDraws: ["classic: set globalAlpha=NaN"] } }
            : o,
        ),
    },
  ],
});

// ============================================================================
// 5. Keys that belong to the page while a game is paused
// ============================================================================

const BUTTON_KEYS = [
  { key: " ", code: "Space" },
  { key: "Enter", code: "Enter" },
] as const;

interface PausedKeyCase {
  slug: string;
  key: (typeof BUTTON_KEYS)[number];
}

const PAUSED_KEY_CASES: ReadonlyArray<PausedKeyCase> = ALL_SLUGS.flatMap((slug) =>
  BUTTON_KEYS.map((key) => ({ slug, key })),
);

oracleProperty({
  id: "paused-keys-press-buttons",
  owns: ["src/games/registry.ts#loadGame"],
  law: {
    statement: "For every game, Space and Enter press the focused button while paused.",
    authority:
      "Decision by MaxwellCohen (GitHub MaxwellCohen), 2026-12-21: for every game, Space and Enter press the focused button while paused.",
    limits:
      "Checks that no game cancels the key's keydown or keyup in any mode; the browser's own button press is not simulated.",
  },
  histories: {
    enumerated: PAUSED_KEY_CASES,
    states: ["Space", "Enter"],
  },
  label: (plan) => `paused:${plan.slug}:${plan.key.code}`,
  // The browser presses the button only when nobody cancelled either event.
  model: () => [] as string[],
  reached: (plan) => [plan.key.code],
  driver: async ({ slug, key }, observe) => {
    const { start, meta } = (await loadGame(slug))!;
    const cancelled: string[] = [];
    for (const mode of meta.modes) {
      const harness = createGameHarness();
      let paused = false;
      try {
        const cleanup = start({
          ctx: harness.ctx,
          canvas: harness.canvas,
          w: 390,
          h: 700,
          theme: { a: "#ff8a00", b: "#6a5cff" },
          mode: mode.id,
          difficulty: "normal",
          haptic() {},
          isPaused: () => paused,
          daily: true,
          random: dailyRandom(`2026-12-21:${slug}`),
          skin: 0,
          setScore() {},
          gameOver() {},
        });
        for (let f = 0; f < 10; f++) harness.stepFrame();
        paused = true;
        harness.stepFrame();
        for (const type of ["keydown", "keyup"]) {
          harness.winL.dispatch(type, {
            ...key,
            type,
            repeat: false,
            preventDefault: () => cancelled.push(`${mode.id}: ${type}`),
          });
        }
        cleanup();
      } finally {
        harness.restore();
      }
    }
    observe("cancelled", cancelled);
  },
  check: (_plan, observations, expected) =>
    differs(
      "cancelled",
      "paused-keys-press-buttons",
      observations.find((o) => o.checkpoint === "cancelled")?.value,
      expected,
    ) ?? pass,
  calibrations: [
    {
      name: "a game that cancels Space on keyup only",
      law: "paused-keys-press-buttons",
      history: { enumerated: "paused:bricks:Space" },
      corrupt: (trace) => trace.map((o) => ({ ...o, value: ["classic: keyup"] })),
    },
  ],
});

// ============================================================================
// 6. Touches on a board shown at another size
// ============================================================================

// Powers of two and whole pixels, so the screen coordinates are exact.
const RESCALED: ReadonlyArray<Shown> = [
  { scale: 0.5, left: 96, top: 64 },
  { scale: 2, left: 16, top: 128 },
];

const TOUCH_CASES = ALL_SLUGS.flatMap((slug) => RESCALED.map((shown) => ({ slug, shown })));

// Where fingers go down and lift, in board pixels: drags just long enough or
// too short to be a swipe, taps over the whole board, then long drags. The short
// drags come first, because a tap may arm a power that swallows a swipe.
const GESTURES: ReadonlyArray<readonly [x: number, y: number, toX: number, toY: number]> = [
  [130, 420, 146, 420],
  [130, 420, 114, 420],
  [195, 350, 195, 380],
  [195, 350, 195, 334],
  [195, 350, 195, 362],
  ...[90, 200, 300].flatMap((x) => [130, 260, 350, 440, 560].map((y) => [x, y, x, y] as const)),
  [195, 350, 325, 350],
  [195, 350, 65, 350],
  [195, 350, 195, 230],
  [195, 350, 195, 470],
];

async function playGestures(slug: string, shown: Shown, touching: boolean) {
  const { start, meta } = (await loadGame(slug))!;
  const harness = createGameHarness(390, 700, shown);
  const scores: number[] = [];
  // Cosmetic effects may use Math.random, so both runs get the same stream.
  const { random } = Math;
  Math.random = dailyRandom("cosmetic");
  try {
    const cleanup = start({
      ctx: harness.ctx,
      canvas: harness.canvas,
      w: 390,
      h: 700,
      theme: { a: "#ff8a00", b: "#6a5cff" },
      mode: meta.modes[0]!.id,
      difficulty: "easy",
      haptic() {},
      isPaused: () => false,
      daily: true,
      random: dailyRandom(`2026-12-21:${slug}`),
      skin: 0,
      setScore: (score) => scores.push(score),
      gameOver: () => scores.push(-1),
    });
    const touch = (type: string, x: number, y: number) => {
      if (!touching) return;
      harness.cvsL.dispatch(type, {
        type,
        offsetX: x,
        offsetY: y,
        clientX: shown.left + x * shown.scale,
        clientY: shown.top + y * shown.scale,
        pointerId: 1,
        pointerType: "touch",
        isPrimary: true,
        button: 0,
        buttons: type === "pointerup" ? 0 : 1,
        preventDefault() {},
      });
    };
    // "READY" lasts a little over a second.
    for (let f = 0; f < 80; f++) harness.stepFrame();
    for (const [x, y, toX, toY] of GESTURES) {
      const dragged = toX !== x || toY !== y;
      touch("pointerdown", x, y);
      harness.stepFrame();
      if (dragged) {
        for (const t of [0.25, 0.5, 0.75, 1]) {
          touch("pointermove", x + (toX - x) * t, y + (toY - y) * t);
          harness.stepFrame();
        }
      }
      harness.recordFrame();
      touch("pointerup", toX, toY);
      // A drag gets the time of a whole jump before the next one.
      for (let f = 0; f < (dragged ? 45 : 10); f++) harness.stepFrame();
      harness.recordFrame();
    }
    cleanup();
  } finally {
    Math.random = random;
    harness.restore();
  }
  return [...harness.drawn, `scores ${scores.join(" ")}`];
}

/** The first line where two runs part, or null when they are the same run. */
function parting(a: string[], b: string[]) {
  const at = a.findIndex((line, i) => line !== b[i]);
  return at < 0 && a.length === b.length ? null : `${a[at]} / ${b[at]}`;
}

oracleProperty({
  id: "rescaled-board-touch",
  owns: ["src/games/registry.ts#loadGame"],
  law: {
    statement:
      "For every game and size the board is shown at, a touch does the same thing at the same spot of the picture.",
    authority:
      "Decision by MaxwellCohen (GitHub MaxwellCohen), 2026-12-21: for every resize or rotation, the current run survives, and the picture is scaled to fit; src/games/types.ts (the playfield size is fixed for the life of one run).",
    limits:
      "Plays the first mode of each game with taps and drags at half and double size; multi-touch and mouse hover are not covered.",
  },
  histories: {
    enumerated: TOUCH_CASES,
    states: ["smaller", "larger"],
  },
  label: ({ slug, shown }) => `touch:${slug}:x${shown.scale}`,
  // The same run at full size is the reference, so nothing may part from it.
  model: () => ({ parts: null, feelsTouch: true }),
  reached: ({ shown }) => [shown.scale < 1 ? "smaller" : "larger"],
  driver: async ({ slug, shown }, observe) => {
    const full = await playGestures(slug, FULL_SIZE, true);
    observe("touch", {
      parts: parting(full, await playGestures(slug, shown, true)),
      // Without this, a game that ignored every gesture would pass unseen.
      feelsTouch: parting(full, await playGestures(slug, FULL_SIZE, false)) !== null,
    });
  },
  check: (_plan, observations, expected) =>
    differs(
      "touch",
      "rescaled-board-touch",
      observations.find((o) => o.checkpoint === "touch")?.value,
      expected,
    ) ?? pass,
  calibrations: [
    {
      name: "a paddle that follows the finger at half speed",
      law: "rescaled-board-touch",
      history: { enumerated: "touch:paddle:x0.5" },
      corrupt: (trace) =>
        trace.map((o) => ({ ...o, value: { parts: "moveTo 1.000000 / moveTo 0.500000", feelsTouch: true } })),
    },
  ],
});

// ============================================================================
// 7. Games that lay themselves out again
// ============================================================================

/** Games that return `resize`. The others are scaled by the player. */
const RELAID_SLUGS = new Set(["picnic"]);
const UPRIGHT = [390, 788] as const, SIDEWAYS = [480, 334] as const, WIDE = [528, 800] as const;

interface TurnCase {
  slug: string;
  name: string;
  /** Sizes the board takes, the starting one first. */
  through: ReadonlyArray<readonly [w: number, h: number]>;
}

const TURN_CASES: ReadonlyArray<TurnCase> = ALL_SLUGS.flatMap((slug) => [
  { slug, name: "sideways-to-upright", through: [SIDEWAYS, UPRIGHT] },
  { slug, name: "upright-to-sideways", through: [UPRIGHT, SIDEWAYS] },
  { slug, name: "turned-and-back", through: [WIDE, SIDEWAYS, WIDE] },
]);

async function playTurned({ slug }: TurnCase, through: TurnCase["through"]) {
  const { start, meta } = (await loadGame(slug))!;
  const [[w, h], ...turns] = through as [readonly [number, number], ...(readonly [number, number])[]];
  const harness = createGameHarness(w, h);
  const scores: number[] = [];
  const { random } = Math;
  Math.random = dailyRandom("cosmetic");
  let paused = false;
  let blank = false;
  try {
    const stop = start({
      ctx: harness.ctx,
      canvas: harness.canvas,
      w,
      h,
      theme: { a: "#ff8a00", b: "#6a5cff" },
      mode: meta.modes[0]!.id,
      difficulty: "easy",
      haptic() {},
      isPaused: () => paused,
      daily: true,
      random: dailyRandom(`2026-12-31:${slug}`),
      skin: 0,
      setScore: (score) => scores.push(score),
      gameOver: () => scores.push(-1),
    });
    const offers = "resize" in stop && typeof stop.resize === "function";
    if (!offers) {
      stop();
      return { offers, blank, drawn: [] as string[] };
    }
    const resize = stop.resize as (w: number, h: number) => void;
    for (let f = 0; f < 80; f++) harness.stepFrame();
    // The player pauses a run while its board moves.
    paused = true;
    for (const [nextW, nextH] of turns) {
      const before = harness.drawCalls();
      resize(nextW, nextH);
      if (harness.drawCalls() === before) blank = true;
    }
    paused = false;
    // Both runs draw the same cosmetic effects from here on.
    Math.random = dailyRandom("after the turn");
    const [endW, endH] = through.at(-1)!;
    const touch = (type: string, x: number, y: number) =>
      harness.cvsL.dispatch(type, {
        type, offsetX: x, offsetY: y, clientX: x, clientY: y, pointerId: 1, pointerType: "touch",
        isPrimary: true, button: 0, buttons: type === "pointerup" ? 0 : 1, preventDefault() {},
      });
    harness.recordFrame();
    // Drags from the tray to the field, then taps over the whole board.
    const at = (x: number, y: number) => [endW * x, endH * y] as const;
    for (const [from, to] of [
      [at(0.1, 1) , at(0.4, 0.4)], [at(0.9, 1), at(0.6, 0.6)],
      ...[0.2, 0.4, 0.6, 0.8].flatMap((x) => [0.3, 0.45, 0.6, 0.75].map((y) => [at(x, y), at(x, y)] as const)),
    ] as const) {
      // Thumb tools sit a fixed distance above the bottom edge.
      const y0 = Math.min(from[1], endH - 30);
      touch("pointerdown", from[0], y0);
      harness.stepFrame();
      touch("pointermove", to[0], Math.min(to[1], endH - 30));
      harness.recordFrame();
      touch("pointerup", to[0], Math.min(to[1], endH - 30));
      for (let f = 0; f < 20; f++) harness.stepFrame();
      harness.recordFrame();
    }
    stop();
    return { offers, blank, drawn: [...harness.drawn, `scores ${scores.join(" ")}`] };
  } finally {
    Math.random = random;
    harness.restore();
  }
}

oracleProperty({
  id: "relaid-board-picture",
  owns: ["src/games/registry.ts#loadGame"],
  law: {
    statement:
      "For every game that can lay itself out again, a run resized to a new area plays and looks like a run started there, and draws at once even while paused.",
    authority:
      "Decision by MaxwellCohen (GitHub MaxwellCohen), 2026-12-31: for every resize or rotation, a game that can lay itself out again fills the new area instead of being scaled.",
    limits:
      "Turns the first mode of each game in its opening seconds, between three board sizes. Sparks already in the air may keep their old place.",
  },
  histories: {
    enumerated: TURN_CASES,
    states: ["laid-out-again", "scaled"],
  },
  label: ({ slug, name }) => `turn:${slug}:${name}`,
  model: ({ slug }) => ({ offers: RELAID_SLUGS.has(slug), blank: false, parts: null }),
  reached: ({ slug }) => [RELAID_SLUGS.has(slug) ? "laid-out-again" : "scaled"],
  driver: async (plan, observe) => {
    const turned = await playTurned(plan, plan.through);
    const fresh = await playTurned(plan, [plan.through.at(-1)!]);
    observe("turn", { offers: turned.offers, blank: turned.blank, parts: parting(turned.drawn, fresh.drawn) });
  },
  check: (_plan, observations, expected) =>
    differs("turn", "relaid-board-picture", observations.find((o) => o.checkpoint === "turn")?.value, expected) ?? pass,
  calibrations: [
    {
      name: "a game that keeps its sideways layout upright",
      law: "relaid-board-picture",
      history: { enumerated: "turn:picnic:sideways-to-upright" },
      corrupt: (trace) =>
        trace.map((o) => ({ ...o, value: { offers: true, blank: false, parts: "fillRect 0 0 480 334 / fillRect 0 0 390 788" } })),
    },
  ],
});

// ============================================================================
// 8. Shapes a canvas accepts
// ============================================================================

// Seeded play, long enough that clears, bursts, and fades run to their last
// frame. One gesture spans several frames, as a finger does. Half the drags
// start low on the screen, where games keep the pieces and tools a thumb picks
// up. Frames alternate between 60 Hz and 120 Hz steps.
const PLAY_FRAMES = 3600;
const PLAY_KEYS = ["ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown", " ", "Enter"];

function playGesture(harness: ReturnType<typeof createGameHarness>, roll: () => number): number {
  const step = () => harness.stepFrame(roll() < 0.5 ? 16.666 : 8.333);
  if (roll() < 0.2) {
    const key = PLAY_KEYS[Math.floor(roll() * PLAY_KEYS.length)]!;
    const event = {
      key,
      code: key === " " ? "Space" : key,
      repeat: false,
      target: harness.canvas,
      preventDefault() {},
      stopPropagation() {},
    };
    harness.winL.dispatch("keydown", event);
    step();
    harness.winL.dispatch("keyup", event);
    return 1;
  }
  const from = { x: roll() * 390, y: roll() < 0.5 ? roll() * 700 : 500 + roll() * 200 };
  const to = { x: roll() * 390, y: roll() * 700 };
  const steps = 1 + Math.floor(roll() * 6);
  // A pointer event on the canvas bubbles to the window.
  const send = (type: string, at: number) => {
    const x = from.x + (to.x - from.x) * at;
    const y = from.y + (to.y - from.y) * at;
    const event = {
      clientX: x,
      clientY: y,
      offsetX: x,
      offsetY: y,
      target: harness.canvas,
      pointerId: 1,
      pointerType: "touch",
      isPrimary: true,
      button: 0,
      buttons: type === "pointerup" ? 0 : 1,
      preventDefault() {},
      stopPropagation() {},
    };
    harness.cvsL.dispatch(type, event);
    harness.winL.dispatch(type, event);
  };
  send("pointerdown", 0);
  for (let move = 1; move <= steps; move++) {
    step();
    send("pointermove", move / steps);
  }
  send("pointerup", 1);
  step();
  return steps + 1;
}

oracleProperty({
  id: "all-games-radii",
  owns: ["src/games/registry.ts#loadGame"],
  law: {
    statement: "For every game, no shape is drawn with a negative radius.",
    authority:
      "HTML Standard, Canvas 2D paths and gradients (arc, arcTo, ellipse, and createRadialGradient throw IndexSizeError, and roundRect throws RangeError, on a negative radius); src/games/types.ts:24 (games draw on that context)",
    limits:
      "Each mode plays for 3600 frames of 8 or 17 ms on normal difficulty in a 390x700 field, under one seeded stream of taps, drags, and keys. A shape that only other states draw is not covered.",
  },
  histories: {
    enumerated: ALL_SLUGS,
    states: ["action", "quick", "puzzle"],
  },
  label: (slug) => `radii:${slug}`,
  // A canvas accepts every radius from zero up, so the only allowed list of
  // rejected calls is the empty one.
  model: () => [] as string[],
  reached: (slug) => {
    const info = getGame(slug);
    return info ? [info.category] : [];
  },
  driver: async (slug, observe) => {
    const info = getGame(slug);
    const loaded = await loadGame(slug);
    if (!info || !loaded) {
      observe("error", `${slug} is not a loadable game`);
      return;
    }
    const rejected: string[] = [];
    // Cosmetic effects may use Math.random; seed it so a failure replays.
    const savedRandom = Math.random;
    try {
      for (const mode of loaded.meta.modes) {
        const roll = dailyRandom(`radii:${slug}:${mode.id}`);
        Math.random = dailyRandom(`cosmetic:${slug}:${mode.id}`);
        const harness = createGameHarness();
        try {
          for (let frame = 0, run = 0; frame < PLAY_FRAMES; run++) {
            let ended = false;
            const cleanup = loaded.start({
              ctx: harness.ctx,
              canvas: harness.canvas,
              w: 390,
              h: 700,
              theme: { a: info.colors[0], b: info.colors[1] },
              mode: mode.id,
              difficulty: "normal",
              haptic() {},
              isPaused: () => false,
              daily: true,
              random: dailyRandom(`play:${slug}:${mode.id}:${run}`),
              skin: run % 3,
              setScore() {},
              gameOver() {
                ended = true;
              },
            });
            while (!ended && frame < PLAY_FRAMES) frame += playGesture(harness, roll);
            // The end of a run animates too.
            for (let f = 0; f < 60; f++, frame++) harness.stepFrame();
            cleanup();
          }
          rejected.push(...[...harness.negativeRadiusCalls].map((call) => `${mode.id}: ${call}`));
        } finally {
          harness.restore();
        }
      }
      observe("radii", rejected);
      observe("error", null);
    } catch (err) {
      observe("error", err instanceof Error ? err.message : String(err));
    } finally {
      Math.random = savedRandom;
    }
  },
  check: (_plan, observations, expected) =>
    differs("error", "all-games-radii", observations.find((o) => o.checkpoint === "error")?.value, null) ??
    differs("radii", "all-games-radii", observations.find((o) => o.checkpoint === "radii")?.value, expected) ??
    pass,
  calibrations: [
    {
      name: "a cleared block that shrinks past its own corner radius",
      law: "all-games-radii",
      history: { enumerated: "radii:blocks" },
      corrupt: (trace) =>
        trace.map((o) => (o.checkpoint === "radii" ? { ...o, value: ["classic: roundRect"] } : o)),
    },
  ],
});
