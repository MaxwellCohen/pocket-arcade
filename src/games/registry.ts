import type { GameMeta, StartGame } from "./types";

export type Category = "action" | "quick" | "puzzle";

export const categories: { id: Category; name: string }[] = [
  { id: "action", name: "Action" },
  { id: "quick", name: "Quick Play" },
  { id: "puzzle", name: "Puzzle" },
];

export interface GameInfo {
  slug: string;
  name: string;
  emoji: string;
  blurb: string;
  /** Two CSS colors for the card gradient. */
  colors: [string, string];
  category: Category;
  /** Show the NEW tag on the home page. */
  isNew?: boolean;
}

export const games: GameInfo[] = [
  { slug: "jewels", name: "Gemquake", emoji: "💎", blurb: "Swap gems to match 3 or more.", colors: ["#ff4fd8", "#7b5cff"], category: "puzzle" },
  { slug: "invaders", name: "Saucer Siege", emoji: "👾", blurb: "Blast the descending alien fleet.", colors: ["#39ff88", "#00b3ff"], category: "action" },
  { slug: "gobble", name: "Noodle Noms", emoji: "🐛", blurb: "Eat food, grow longer, don't bite yourself.", colors: ["#b6ff3b", "#21c97a"], category: "action" },
  { slug: "rocks", name: "Meteor Mambo", emoji: "☄️", blurb: "Steer through the asteroid field.", colors: ["#ff9a3c", "#ff3c6e"], category: "action" },
  { slug: "bricks", name: "Wall Wrecker", emoji: "🧱", blurb: "Bounce the ball, smash every brick.", colors: ["#ff5f6d", "#ffc371"], category: "action" },
  { slug: "flap", name: "Wing Wobble", emoji: "🐤", blurb: "Tap to flap through the gaps.", colors: ["#ffe259", "#ffa751"], category: "quick" },
  { slug: "merge", name: "Number Smoosh", emoji: "🔢", blurb: "Swipe to merge numbered tiles.", colors: ["#f7b733", "#fc4a1a"], category: "puzzle" },
  { slug: "memory", name: "Flip Whiz", emoji: "🃏", blurb: "Flip cards and find the pairs.", colors: ["#a18cd1", "#fbc2eb"], category: "puzzle" },
  { slug: "bop", name: "Bonk-a-Burrow", emoji: "🔨", blurb: "Bop moles before they hide.", colors: ["#c79081", "#dfa579"], category: "quick" },
  { slug: "mines", name: "Kaboom Field", emoji: "💣", blurb: "Clear the field without hitting a mine.", colors: ["#8e9eab", "#5d7ec9"], category: "puzzle" },
  { slug: "tictac", name: "X Marks the Bot", emoji: "⭕", blurb: "Beat the computer at X and O.", colors: ["#00f2fe", "#4facfe"], category: "puzzle" },
  { slug: "paddle", name: "Ping Showdown", emoji: "🏓", blurb: "Classic paddle tennis vs the CPU.", colors: ["#43e97b", "#38f9d7"], category: "quick" },
  { slug: "stack", name: "Skyscraper Snap", emoji: "🏗️", blurb: "Drop sliding blocks into a tall tower.", colors: ["#fa709a", "#fee140"], category: "quick" },
  { slug: "runner", name: "Dash Pants", emoji: "🏃", blurb: "Tap to jump over obstacles.", colors: ["#f6d365", "#fda085"], category: "quick" },
  { slug: "simon", name: "Copycat Pads", emoji: "🟢", blurb: "Repeat the growing color pattern.", colors: ["#30cfd0", "#6a5cff"], category: "puzzle" },
  { slug: "lights", name: "Blackout Bulbs", emoji: "💡", blurb: "Turn every light off.", colors: ["#ffe000", "#ff8a00"], category: "puzzle" },
  { slug: "catch", name: "Basket Bonanza", emoji: "🍎", blurb: "Catch falling fruit, dodge bombs.", colors: ["#ff6a88", "#ff99ac"], category: "quick" },
  { slug: "pop", name: "Pop Rocket", emoji: "🎈", blurb: "Pop balloons before they float away.", colors: ["#ff9a9e", "#a18cff"], category: "quick" },
  { slug: "slide", name: "Shuffle Shift", emoji: "🧩", blurb: "Slide tiles into order.", colors: ["#667eea", "#764ba2"], category: "puzzle" },
  { slug: "hop", name: "Frog to the Moon", emoji: "🐸", blurb: "Bounce up platforms, tilt or drag to steer.", colors: ["#96fbc4", "#3ec9f5"], category: "quick" },
  { slug: "gulp", name: "Glutton Glow", emoji: "🟣", blurb: "Absorb smaller energy blobs, flee bigger ones.", colors: ["#c471f5", "#12c2e9"], category: "action", isNew: true },
  { slug: "strike", name: "Starblaze Squadron", emoji: "🚀", blurb: "Fly up through enemy squadrons and bosses.", colors: ["#ff512f", "#6a5cff"], category: "action", isNew: true },
  { slug: "bloom", name: "Bloom Plots", emoji: "🌸", blurb: "One flower per garden plot. No two may touch.", colors: ["#ffb88c", "#de6fa1"], category: "puzzle", isNew: true },
];

const modules = import.meta.glob<{ default: StartGame; meta?: GameMeta }>("./g/*.ts");

const fallbackMeta: GameMeta = { modes: [{ id: "classic", name: "Classic", desc: "" }], howTo: [] };

/** Gameplay screenshots in public/thumbs, captured from the real games. */
const thumbs = new Set(["bloom", "bop", "bricks", "catch", "flap", "gobble", "gulp", "hop", "invaders", "jewels", "lights", "memory", "merge", "mines", "paddle", "pop", "rocks", "runner", "simon", "slide", "stack", "strike", "tictac"]);

export function thumbUrl(slug: string) {
  return thumbs.has(slug) ? `/thumbs/${slug}.jpg` : null;
}

export function getGame(slug: string) {
  return games.find((g) => g.slug === slug);
}

export async function loadGame(slug: string): Promise<{ start: StartGame; meta: GameMeta } | null> {
  const load = modules[`./g/${slug}.ts`];
  if (!load) return null;
  const mod = await load();
  return { start: mod.default, meta: mod.meta ?? fallbackMeta };
}
