import type { StartGame } from "./types";

export interface GameInfo {
  slug: string;
  name: string;
  emoji: string;
  blurb: string;
}

export const games: GameInfo[] = [
  { slug: "jewels", name: "Jewel Swap", emoji: "💎", blurb: "Swap gems to match 3 or more." },
  { slug: "invaders", name: "Star Invaders", emoji: "👾", blurb: "Blast the descending alien fleet." },
  { slug: "gobble", name: "Gobble", emoji: "🐛", blurb: "Eat food, grow longer, don't bite yourself." },
  { slug: "rocks", name: "Rock Dodge", emoji: "☄️", blurb: "Steer through the asteroid field." },
  { slug: "bricks", name: "Brick Breaker", emoji: "🧱", blurb: "Bounce the ball, smash every brick." },
  { slug: "flap", name: "Flap", emoji: "🐤", blurb: "Tap to flap through the gaps." },
  { slug: "merge", name: "Merge 2048", emoji: "🔢", blurb: "Swipe to merge numbered tiles." },
  { slug: "memory", name: "Memory", emoji: "🃏", blurb: "Flip cards and find the pairs." },
  { slug: "bop", name: "Mole Bop", emoji: "🔨", blurb: "Bop moles before they hide." },
  { slug: "mines", name: "Mines", emoji: "💣", blurb: "Clear the field without hitting a mine." },
  { slug: "tictac", name: "Tic Tac Toe", emoji: "⭕", blurb: "Beat the computer at X and O." },
  { slug: "paddle", name: "Paddle Duel", emoji: "🏓", blurb: "Classic paddle tennis vs the CPU." },
  { slug: "stack", name: "Stacker", emoji: "🏗️", blurb: "Drop sliding blocks into a tall tower." },
  { slug: "runner", name: "Runner", emoji: "🏃", blurb: "Tap to jump over obstacles." },
  { slug: "simon", name: "Echo", emoji: "🟢", blurb: "Repeat the growing color pattern." },
  { slug: "lights", name: "Lights Out", emoji: "💡", blurb: "Turn every light off." },
  { slug: "catch", name: "Fruit Catch", emoji: "🍎", blurb: "Catch falling fruit, dodge bombs." },
  { slug: "pop", name: "Balloon Pop", emoji: "🎈", blurb: "Pop balloons before they float away." },
  { slug: "slide", name: "Slide 15", emoji: "🧩", blurb: "Slide tiles into order." },
  { slug: "hop", name: "Sky Hop", emoji: "🐸", blurb: "Bounce up platforms, tilt or drag to steer." },
];

const modules = import.meta.glob<{ default: StartGame }>("./g/*.ts");

export function getGame(slug: string) {
  return games.find((g) => g.slug === slug);
}

export async function loadGame(slug: string): Promise<StartGame | null> {
  const load = modules[`./g/${slug}.ts`];
  return load ? (await load()).default : null;
}
