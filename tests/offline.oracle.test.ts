/**
 * This oracle owns offline play: the service worker in `public/sw.js`, which
 * keeps the site's files and answers for the network when there is none. A page
 * counts as opened when its own content, its scripts and its game all load.
 *
 * ```ts
 * open /play/stack online, go offline // → /play/stack opens
 * then /play/stack?daily=1 // → opens too
 * the site is updated, open a page online // → the new site opens
 * a picture seen online, offline // → still shows
 * ```
 *
 * Why not keep each page as it goes by? The page that installs the worker was
 * loaded before the worker existed, so the first game a player opens would be
 * the one that is missing. The worker therefore fetches every file of the
 * build when it installs, and a build's pages always meet their own scripts.
 *
 * Laws:
 * - For every game page opened online, that page and its Daily version open
 *   offline. This holds from the first visit, for pages opened by address or
 *   from a link, and after any number of site updates.
 * - For every page opened online, the player gets the site as it is deployed
 *   now, not a kept copy.
 * - For every page that opens offline, it comes from the newest site this
 *   browser has loaded: "A new build replaces the previous offline copy"
 *   (README.md). A page left open while the site is updated keeps working.
 * - For every picture loaded while the worker is in control, it shows offline
 *   too, site updates included. A picture that failed is asked for again.
 *
 * The model remembers which games were opened online, which pictures the worker
 * saw, and which build is deployed and which one was last loaded. It knows
 * nothing of caches. The driver runs
 * the real worker file against a small site that forgets old builds, as the
 * host does, and against a cache storage kept in memory.
 *
 * Limits: the worker finishes installing before the next page opens. The list
 * of files comes from `scripts/postbuild.mjs`, which this oracle does not run.
 * A browser that evicts the site's storage is not covered.
 */

import fc from "fast-check";
import { differs, oracleProperty, pass } from "@tanstack/oracles";
import { vi } from "vitest";
import { createSite, type Opened } from "./support/site";

vi.setConfig({ testTimeout: 30_000 });

const SLUGS = ["stack", "bloom", "merge"] as const;
type Slug = (typeof SLUGS)[number];

interface Step {
  do: "open" | "follow-link" | "deploy" | "lose-network" | "regain-network";
  slug: Slug;
  daily: boolean;
  /** The picture host fails during this step. */
  broken: boolean;
}

const stepArb: fc.Arbitrary<Step> = fc.record({
  do: fc.constantFrom<Step["do"]>("open", "open", "follow-link", "deploy", "lose-network", "regain-network"),
  slug: fc.constantFrom(...SLUGS),
  daily: fc.boolean(),
  broken: fc.boolean(),
});

const open = (slug: Slug, daily = false): Step => ({ do: "open", slug, daily, broken: false });
const link = (slug: Slug, daily = false): Step => ({ do: "follow-link", slug, daily, broken: false });
const event = (what: "deploy" | "lose-network" | "regain-network"): Step => ({ do: what, slug: "stack", daily: false, broken: false });

/** What each step shows; null where no law speaks. */
function model(steps: Step[]) {
  const opened = new Set<Slug>();
  const pictures = new Set<Slug>();
  let [online, build] = [true, 1];
  /** The build of the last page loaded online; links load no page. */
  let loaded: number | null = null;
  return steps.map((step): Opened | null => {
    if (step.do === "deploy") build++;
    else if (step.do === "lose-network") online = false;
    else if (step.do === "regain-network") online = true;
    else if (online) {
      // The first page is on screen before the worker takes over.
      const picture = !step.broken || pictures.has(step.slug);
      if (loaded !== null && !step.broken) pictures.add(step.slug);
      if (step.do === "open" || loaded === null) loaded = build;
      opened.add(step.slug);
      return { page: step.slug, build, picture };
    } else if (opened.has(step.slug)) {
      return { page: step.slug, build: loaded!, picture: pictures.has(step.slug) };
    }
    return null;
  });
}

oracleProperty({
  id: "offline-play",
  owns: ["public/sw.js"],
  law: {
    statement: "For every game page opened online, that page and its Daily version open offline.",
    authority:
      "Decision by MaxwellCohen (GitHub MaxwellCohen), 2026-12-21: for every game page opened online, that page and its Daily version open offline. public/sw.js, opening comment: pages come from the network while there is one. README.md: 'A new build replaces the previous offline copy.'",
    limits:
      "The worker installs before the next page opens; the build's file list and evicted storage are not covered.",
  },
  histories: {
    arbitrary: fc.array(stepArb, { minLength: 1, maxLength: 10 }),
    runs: 50,
    fixedSeeds: [42],
    states: ["first-visit", "daily", "link", "updated", "picture", "not-opened", "open-during-update", "broken-picture"],
    constructed: [
      {
        name: "the first page ever opened, then its Daily version",
        enters: ["first-visit", "daily"],
        build: (): Step[] => [open("stack"), event("lose-network"), open("stack"), open("stack", true)],
      },
      {
        name: "a game opened from a link",
        enters: ["link"],
        build: (): Step[] => [open("stack"), link("bloom"), event("lose-network"), link("bloom", true), open("bloom")],
      },
      {
        name: "a site update between two visits",
        enters: ["updated"],
        build: (): Step[] => [
          open("stack"), open("bloom"), event("deploy"), open("merge"), open("merge"), event("lose-network"),
          open("stack"), open("bloom"), open("merge"),
        ],
      },
      {
        name: "a picture seen on the second visit",
        enters: ["picture"],
        build: (): Step[] => [open("stack"), open("stack"), event("lose-network"), open("stack")],
      },
      {
        name: "a link on a page left open during an update",
        enters: ["open-during-update"],
        build: (): Step[] => [
          open("stack"), event("deploy"), link("bloom"), event("lose-network"), link("bloom"), open("bloom"),
        ],
      },
      {
        name: "a picture that fails, then loads",
        enters: ["broken-picture"],
        build: (): Step[] => [
          open("stack"), { ...open("bloom"), broken: true }, open("bloom"), event("lose-network"), open("bloom"),
        ],
      },
      {
        name: "a game never opened",
        enters: ["not-opened"],
        build: (): Step[] => [event("lose-network"), open("merge")],
      },
    ],
  },
  model,
  reached: (steps) => {
    const entered = new Set<string>();
    let online = true;
    model(steps).forEach((shown, i) => {
      const { do: what, daily, broken } = steps[i]!;
      if (what === "lose-network") online = false;
      if (what === "regain-network") online = true;
      if (what !== "open" && what !== "follow-link") return;
      if (!shown) return entered.add("not-opened");
      const before = steps.slice(0, i);
      if (online && what === "follow-link" && steps[i - 1]?.do === "deploy" && before.some((s) => s.do === "open")) {
        entered.add("open-during-update");
      }
      if (online && broken) entered.add("broken-picture");
      if (online) return;
      if (before.filter((s) => s.do === "open" || s.do === "follow-link").length === 1) entered.add("first-visit");
      if (daily) entered.add("daily");
      if (what === "follow-link") entered.add("link");
      if (before.some((s) => s.do === "deploy")) entered.add("updated");
      if (shown.picture) entered.add("picture");
    });
    return entered;
  },
  driver: async (steps, observe) => {
    const site = createSite(SLUGS);
    try {
      const shown: (Opened | null)[] = [];
      for (const { do: what, slug, daily, broken } of steps) {
        site.picturesBroken = broken;
        if (what === "deploy") site.deploy();
        else if (what === "lose-network") site.online = false;
        else if (what === "regain-network") site.online = true;
        shown.push(what === "open" || what === "follow-link" ? await site.open(slug, daily, what === "follow-link") : null);
      }
      observe("shown", shown);
    } finally {
      site.close();
    }
  },
  check: (_steps, observations, expected) => {
    const shown = observations.find((o) => o.checkpoint === "shown")?.value as (Opened | null)[];
    // No law promises a picture that the worker has not seen load, or a page never opened.
    const promised = shown.map((s, i) => {
      const want = expected[i];
      return want ? s && { ...s, picture: want.picture && s.picture } : null;
    });
    return differs("shown", "offline-play", promised, expected) ?? pass;
  },
  calibrations: [
    {
      name: "a Daily version that falls back to another page",
      law: "offline-play",
      history: { constructed: "the first page ever opened, then its Daily version" },
      corrupt: (trace) =>
        trace.map((o) => ({
          ...o,
          value: (o.value as Opened[]).map((s, i) => (i === 3 ? { ...s, page: "home" } : s)),
        })),
    },
    {
      name: "a kept copy shown while online",
      law: "offline-play",
      history: { constructed: "a site update between two visits" },
      corrupt: (trace) =>
        trace.map((o) => ({ ...o, value: (o.value as (Opened | null)[]).map((s) => s && { ...s, build: 1 }) })),
    },
  ],
});
