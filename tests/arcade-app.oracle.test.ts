/**
 * This oracle owns Pocket Arcade's application shell contracts: the game
 * registry and hosted image catalog (`src/games/registry.ts`, `src/images.ts`),
 * SEO metadata generation (`src/pages/_seo.ts#pageHead`), best-score storage
 * lookup (`src/components/GamePlayer.tsx#readBest`), and the `GameApi`
 * lifecycle contract across every registered game.
 *
 * ```ts
 * getGame("jewels") // → GameInfo for Gemquake; undefined for unknown slugs
 * thumbUrl("jewels") // → hosted https://uezcely97u.ufs.sh/... URL; null for unknown slugs
 * thumbUrl("legion") // → null while its artwork is not hosted, so the card shows its emoji
 * img("/thumbs/jewels.jpg") // → hosted URL; throws Error for unmapped asset paths
 * pageHead(title, desc, "/play/jewels", imgPath) // → canonical, OpenGraph, and Twitter tags
 * readBest("jewels", { mode: "classic", difficulty: "normal" }) // → best score or 0
 * start(api) // → runs 10 frames with finite draws, freezes on pause, cleans up all RAFs & listeners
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
 *   and instructions. A game whose artwork is hosted gets a hosted thumbnail
 *   plus 180/280/360 WebP URLs; a game whose artwork is pending (today
 *   `legion`) gets `thumbUrl → null`, which the home page turns into its emoji.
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
 *
 * Each model derives expected outputs directly from the catalog invariants,
 * URL rules, storage map, and `GameApi` contract in `src/games/types.ts`.
 *
 * Limits: The lifecycle harness mocks Canvas2D, `Path2D`, `requestAnimationFrame`,
 * and DOM event targets in Node to verify lifecycle, pause isolation, finite
 * geometry, and cleanup; visual aesthetics and full playthrough win paths are
 * outside this headless harness.
 */

import fc from "fast-check";
import { differs, oracleProperty, pass, violation } from "@tanstack/oracles";
import { categories, games, getGame, loadGame, thumbUrl } from "../src/games/registry";
import imagesJson from "../src/images.json";
import { IMAGE_ORIGIN, img } from "../src/images";
import { createMemoryStorage, withStorage } from "./support/storage";
import { readBest } from "../src/components/GamePlayer";
import { dailyRandom } from "../src/components/daily";
import type { Difficulty } from "../src/games/types";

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
    arc() {}
    ellipse() {}
    rect() {}
    roundRect() {}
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
  // Model-only: whether the catalog promises hosted artwork for this game.
  hostedArt: boolean;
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
];

// Registered games whose thumbnail is not uploaded yet. When art for one is
// hosted, remove it here; the `art-pending` state and its calibration go with
// the last entry.
const ART_PENDING_SLUGS = new Set(["legion"]);

const WIDE_ASPECT_SLUGS = new Set(["runner", "gulp"]);
const NEW_BADGE_SLUGS = new Set(["gulp", "strike", "bloom", "legion"]);

const REGISTRY_CASES: ReadonlyArray<RegistryCase> = [
  ...KNOWN_SLUGS.map((slug) => ({ slug, known: true, hostedArt: !ART_PENDING_SLUGS.has(slug) })),
  { slug: "nonexistent-game", known: false, hostedArt: false },
  { slug: "", known: false, hostedArt: false },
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
      "For every registered game and unknown slug, getGame, thumbUrl, img, and loadGame agree on existence, valid card metadata, category and unlock ordering, and loadable GameMeta + StartGame modules; a game with hosted artwork gets hosted HTTPS artwork URLs (jpg + 180/280/360 webp), and a game whose artwork is pending gets thumbUrl null.",
    authority:
      "README.md ('Add a game'), src/games/registry.ts, src/images.ts, src/pages/index.tsx:19-30 and :66 (emoji fallback when thumbUrl is null); Decision by MaxwellCohen (GitHub MaxwellCohen), 2026-12-18: every registered game faces the catalog law, and a game without uploaded art returns thumbUrl null.",
    limits:
      "Checks asset mapping in src/images.json and module loading; does not perform live network HTTP fetches against UploadThing.",
  },
  histories: {
    enumerated: REGISTRY_CASES,
    states: ["known-game", "unknown-slug", "art-pending"],
  },
  label: (h) => (h.known ? `game:${h.slug}` : `unknown:${h.slug || "empty"}`),
  model: (plan) => ({
    known: plan.known,
    hostedArt: plan.hostedArt,
    slug: plan.slug,
  }),
  reached: (plan) =>
    !plan.known ? ["unknown-slug"] : plan.hostedArt ? ["known-game"] : ["known-game", "art-pending"],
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
      // Artwork: a game with hosted art must resolve all four image paths
      // (img throws otherwise, recorded as an error); a pending one exposes
      // only its thumbUrl, which the check expects to be null.
      if (plan.hostedArt) {
        const jpg = img(`/thumbs/${plan.slug}.jpg`);
        const variants = [jpg, ...[180, 280, 360].map((px) => img(`/thumbs/${plan.slug}-${px}.webp`))];
        observe("thumbMatchesImg", thumb === jpg);
        observe("allUrlsHosted", variants.every((u) => u.startsWith(IMAGE_ORIGIN)));
      } else {
        observe("thumb", thumb);
      }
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

    const art = expected.hostedArt
      ? (differs("thumbMatchesImg", "registry-and-images-integrity", get("thumbMatchesImg"), true) ??
        differs("allUrlsHosted", "registry-and-images-integrity", get("allUrlsHosted"), true))
      : differs("thumb", "registry-and-images-integrity", get("thumb"), null);

    return (
      differs("found", "registry-and-images-integrity", get("found"), true) ??
      differs("uniqueSlug", "registry-and-images-integrity", get("uniqueSlug"), true) ??
      differs("validCategory", "registry-and-images-integrity", get("validCategory"), true) ??
      differs("validCardMetadata", "registry-and-images-integrity", get("validCardMetadata"), true) ??
      differs("validUnlock", "registry-and-images-integrity", get("validUnlock"), true) ??
      art ??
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
      name: "rejects a hosted thumbnail claimed for a game whose art is pending",
      law: "registry-and-images-integrity",
      history: { enumerated: "game:legion" },
      corrupt: (trace) =>
        trace.map((o) => (o.checkpoint === "thumb" ? { ...o, value: `${IMAGE_ORIGIN}/f/fake` } : o)),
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
// 3. GamePlayer readBest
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
  owns: ["src/components/GamePlayer.tsx#readBest"],
  law: {
    statement:
      "For every slug, mode, difficulty, optional daily date, and storage state, readBest reads arcade:daily:<date>:<slug> when date is set and arcade:best:<slug>:<mode>:<difficulty> otherwise, returning Number(value) || 0 and 0 if storage throws.",
    authority: "src/components/GamePlayer.tsx:22-30",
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

// Calls that put pixels on the canvas.
const DRAW_CALLS = new Set(["fill", "stroke", "fillRect", "strokeRect", "fillText", "strokeText", "drawImage", "putImageData"]);

function createGameHarness(w = 390, h = 700) {
  let nowMs = 1000;
  let nextRafId = 1;
  const rafMap = new Map<number, FrameRequestCallback>();
  const nonFiniteCalls: string[] = [];
  let drawCalls = 0;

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
      dispatch(type: string, event: unknown) {
        for (const l of [...active]) {
          if (l.type === type) l.fn(event);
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
            if (args.some((a) => typeof a === "number" && !Number.isFinite(a))) {
              nonFiniteCalls.push(String(prop));
            }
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
    getBoundingClientRect: () => ({ left: 0, top: 0, width: w, height: h, right: w, bottom: h }),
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
    drawCalls: () => drawCalls,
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
