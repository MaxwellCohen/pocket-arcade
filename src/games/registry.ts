import { img } from "../images";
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
  unlock: [number, number];
  /** Show the NEW tag on the home page. */
  isNew?: boolean;
  gesture?: "tap" | "swipe" | "drag" | "hold" | "tapCells";
  tip?: string;
  /** Widest play-area width/height on big screens (default 0.66). */
  aspect?: number;
}

export const games: GameInfo[] = [
  { slug: "jewels", name: "Gemquake", emoji: "💎", blurb: "Match gems, meet the goals, quake into a new board.", colors: ["#ff4fd8", "#7b5cff"], category: "puzzle", unlock: [6000, 20000], gesture: "drag", tip: "Drag to swap adjacent gems" },
  { slug: "invaders", name: "Saucer Siege", emoji: "👾", blurb: "Blast the descending alien fleet.", colors: ["#39ff88", "#00b3ff"], category: "action", unlock: [4000, 15000], gesture: "drag", tip: "Drag to steer your ship" },
  { slug: "gobble", name: "Noodle Noms", emoji: "🐛", blurb: "Eat food, grow longer, don't bite yourself.", colors: ["#b6ff3b", "#21c97a"], category: "action", unlock: [600, 2000], gesture: "swipe", tip: "Swipe to turn" },
  { slug: "rocks", name: "Meteor Mambo", emoji: "☄️", blurb: "Steer through the asteroid field.", colors: ["#ff9a3c", "#ff3c6e"], category: "action", unlock: [400, 1300], gesture: "drag", tip: "Drag to dodge rocks" },
  { slug: "bricks", name: "Wall Wrecker", emoji: "🧱", blurb: "Bounce the ball, smash every brick.", colors: ["#ff5f6d", "#ffc371"], category: "action", unlock: [500, 2500], gesture: "drag", tip: "Drag to move the paddle" },
  { slug: "flap", name: "Wing Wobble", emoji: "🐤", blurb: "Tap to flap through the gaps.", colors: ["#ffe259", "#ffa751"], category: "quick", unlock: [30, 100], gesture: "tap", tip: "Tap to flap" },
  { slug: "merge", name: "Number Smoosh", emoji: "🔢", blurb: "Swipe to merge numbered tiles.", colors: ["#f7b733", "#fc4a1a"], category: "puzzle", unlock: [1500, 8000], gesture: "swipe", tip: "Swipe to merge equal tiles" },
  { slug: "memory", name: "Flip Whiz", emoji: "🃏", blurb: "Flip cards and find the pairs.", colors: ["#a18cd1", "#fbc2eb"], category: "puzzle", unlock: [6000, 12000], gesture: "tapCells", tip: "Tap two cards to find a pair" },
  { slug: "bop", name: "Bonk-a-Burrow", emoji: "🔨", blurb: "Bop moles before they hide.", colors: ["#c79081", "#dfa579"], category: "quick", unlock: [150, 400], gesture: "tap", tip: "Tap the moles" },
  { slug: "mines", name: "Kaboom Field", emoji: "💣", blurb: "Clear the field without hitting a mine.", colors: ["#8e9eab", "#5d7ec9"], category: "puzzle", unlock: [500, 1400], gesture: "hold", tip: "Tap to reveal, hold to flag" },
  { slug: "tictac", name: "X Marks the Bot", emoji: "⭕", blurb: "Beat the computer at X and O.", colors: ["#00f2fe", "#4facfe"], category: "puzzle", unlock: [200, 500], gesture: "tapCells", tip: "Tap a square to place X" },
  { slug: "paddle", name: "Ping Showdown", emoji: "🏓", blurb: "Classic paddle tennis vs the CPU.", colors: ["#43e97b", "#38f9d7"], category: "quick", unlock: [600, 1800], gesture: "drag", tip: "Drag to move the paddle" },
  { slug: "stack", name: "Skyscraper Snap", emoji: "🏗️", blurb: "Drop sliding blocks into a tall tower.", colors: ["#fa709a", "#fee140"], category: "quick", unlock: [500, 3000], gesture: "tap", tip: "Tap to drop the block" },
  { slug: "runner", name: "Dash Pants", emoji: "🏃", blurb: "Tap to jump over obstacles.", colors: ["#f6d365", "#fda085"], category: "quick", unlock: [8000, 30000], gesture: "tap", tip: "Tap to jump", aspect: 1.6 },
  { slug: "simon", name: "Copycat Pads", emoji: "🟢", blurb: "Repeat the growing color pattern.", colors: ["#30cfd0", "#6a5cff"], category: "puzzle", unlock: [60, 150], gesture: "tapCells", tip: "Watch, then tap in order" },
  { slug: "lights", name: "Blackout Bulbs", emoji: "💡", blurb: "Turn every light off.", colors: ["#ffe000", "#ff8a00"], category: "puzzle", unlock: [4000, 15000], gesture: "tapCells", tip: "Tap to flip nearby bulbs" },
  { slug: "catch", name: "Basket Bonanza", emoji: "🍎", blurb: "Catch falling fruit, dodge bombs.", colors: ["#ff6a88", "#ff99ac"], category: "quick", unlock: [150, 500], gesture: "drag", tip: "Drag to catch fruit" },
  { slug: "pop", name: "Pop Rocket", emoji: "🎈", blurb: "Pop balloons before they float away.", colors: ["#ff9a9e", "#a18cff"], category: "quick", unlock: [800, 3000], gesture: "tap", tip: "Tap to pop balloons" },
  { slug: "slide", name: "Shuffle Shift", emoji: "🧩", blurb: "Slide tiles into order.", colors: ["#667eea", "#764ba2"], category: "puzzle", unlock: [1500, 4000], gesture: "tapCells", tip: "Tap a tile to slide it" },
  { slug: "hop", name: "Frog to the Moon", emoji: "🐸", blurb: "Bounce up platforms, tilt or drag to steer.", colors: ["#96fbc4", "#3ec9f5"], category: "quick", unlock: [5000, 30000], gesture: "hold", tip: "Hold either side to steer" },
  { slug: "gulp", name: "Glutton Glow", emoji: "🟣", blurb: "Drag or tilt to absorb smaller blobs, flee bigger ones.", colors: ["#c471f5", "#12c2e9"], category: "action", isNew: true, unlock: [300, 900], gesture: "drag", tip: "Drag or tilt to eat smaller blobs", aspect: 1.2 },
  { slug: "strike", name: "Starblaze Squadron", emoji: "🚀", blurb: "Fly up through enemy squadrons and bosses.", colors: ["#ff512f", "#6a5cff"], category: "action", isNew: true, unlock: [30000, 150000], gesture: "drag", tip: "Drag to fly" },
  { slug: "bloom", name: "Bloom Plots", emoji: "🌸", blurb: "One flower per garden plot. No two may touch.", colors: ["#ffb88c", "#de6fa1"], category: "puzzle", isNew: true, unlock: [900, 2200], gesture: "tap", tip: "Double-tap to plant" },
  { slug: "legion", name: "Legion Lanes", emoji: "⚔️", blurb: "Pick gates to grow your army, then topple the giant.", colors: ["#3d8bff", "#ff3c6e"], category: "action", isNew: true, unlock: [2500, 10000], gesture: "drag", tip: "Drag to steer your army" },
  { slug: "cross", name: "Poultry in Motion", emoji: "🐔", blurb: "Hop across roads, rivers and rails.", colors: ["#39e58c", "#ffb347"], category: "action", isNew: true, unlock: [500, 1500], gesture: "swipe", tip: "Tap to hop, swipe to turn" },
  { slug: "slice", name: "Sushi Slash", emoji: "🍣", blurb: "Slice flying sushi, spare the pufferfish.", colors: ["#ff8a5c", "#e8405f"], category: "quick", isNew: true, unlock: [600, 2000], gesture: "swipe", tip: "Swipe to slice the sushi" },
  { slug: "blocks", name: "Block Party", emoji: "🟨", blurb: "Fit the shapes, fill lines, keep the streak alive.", colors: ["#5a8dff", "#ff7ac8"], category: "puzzle", isNew: true, unlock: [1000, 4000], gesture: "drag", tip: "Drag shapes onto the board" },
  { slug: "vegland", name: "Vegland", emoji: "🥕", blurb: "Draw veggie cards and race to the Harvest Castle.", colors: ["#7be36a", "#ff9d2e"], category: "quick", isNew: true, unlock: [800, 1100], gesture: "tap", tip: "Tap a card to play it" },
  { slug: "bubbles", name: "Bubble Boogaloo", emoji: "🫧", blurb: "Aim, bounce and pop your way through 1,000 levels.", colors: ["#4cc9ff", "#4f6bff"], category: "puzzle", isNew: true, unlock: [15000, 75000], gesture: "drag", tip: "Drag to aim, let go to shoot" },
  { slug: "sort", name: "Marble Mixup", emoji: "🧪", blurb: "Sort marbles into tubes, one color each. Endless levels.", colors: ["#2ee6c8", "#7b5cff"], category: "puzzle", isNew: true, unlock: [1500, 5000], gesture: "tap", tip: "Tap a tube, then where it goes" },
  { slug: "picnic", name: "Picnic Panic", emoji: "🧺", blurb: "Build snack towers and guard the basket from bugs.", colors: ["#ffd84d", "#ff6b7a"], category: "action", isNew: true, unlock: [2000, 6000], gesture: "drag", tip: "Drag a tower next to the path" },
];

const modules = import.meta.glob<{ default: StartGame; meta: GameMeta }>("./g/*.ts");

/** Gameplay screenshots hosted on UploadThing (src/images.json), captured from the real games. */
const thumbs = new Set(["blocks", "bloom", "bop", "bricks", "bubbles", "catch", "cross", "flap", "gobble", "gulp", "hop", "invaders", "jewels", "legion", "lights", "memory", "merge", "mines", "paddle", "picnic", "pop", "rocks", "runner", "simon", "slice", "slide", "sort", "stack", "strike", "tictac", "vegland"]);

export function thumbUrl(slug: string) {
  return thumbs.has(slug) ? img(`/thumbs/${slug}.jpg`) : null;
}

export function getGame(slug: string) {
  return games.find((g) => g.slug === slug);
}

export async function loadGame(slug: string): Promise<{ start: StartGame; meta: GameMeta } | null> {
  const load = modules[`./g/${slug}.ts`];
  if (!load) return null;
  const mod = await load();
  return { start: mod.default, meta: mod.meta };
}
