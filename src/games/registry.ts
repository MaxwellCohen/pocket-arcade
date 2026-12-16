import type { StartGame } from "./types";

export interface GameInfo {
  slug: string;
  name: string;
  emoji: string;
  blurb: string;
  /** Two CSS colors for the card gradient. */
  colors: [string, string];
}

export const games: GameInfo[] = [
  { slug: "jewels", name: "Jewel Swap", emoji: "💎", blurb: "Swap gems to match 3 or more.", colors: ["#ff4fd8", "#7b5cff"] },
  { slug: "invaders", name: "Star Invaders", emoji: "👾", blurb: "Blast the descending alien fleet.", colors: ["#39ff88", "#00b3ff"] },
  { slug: "gobble", name: "Gobble", emoji: "🐛", blurb: "Eat food, grow longer, don't bite yourself.", colors: ["#b6ff3b", "#21c97a"] },
  { slug: "rocks", name: "Rock Dodge", emoji: "☄️", blurb: "Steer through the asteroid field.", colors: ["#ff9a3c", "#ff3c6e"] },
  { slug: "bricks", name: "Brick Breaker", emoji: "🧱", blurb: "Bounce the ball, smash every brick.", colors: ["#ff5f6d", "#ffc371"] },
  { slug: "flap", name: "Flap", emoji: "🐤", blurb: "Tap to flap through the gaps.", colors: ["#ffe259", "#ffa751"] },
  { slug: "merge", name: "Merge 2048", emoji: "🔢", blurb: "Swipe to merge numbered tiles.", colors: ["#f7b733", "#fc4a1a"] },
  { slug: "memory", name: "Memory", emoji: "🃏", blurb: "Flip cards and find the pairs.", colors: ["#a18cd1", "#fbc2eb"] },
  { slug: "bop", name: "Mole Bop", emoji: "🔨", blurb: "Bop moles before they hide.", colors: ["#c79081", "#dfa579"] },
  { slug: "mines", name: "Mines", emoji: "💣", blurb: "Clear the field without hitting a mine.", colors: ["#8e9eab", "#5d7ec9"] },
  { slug: "tictac", name: "Tic Tac Toe", emoji: "⭕", blurb: "Beat the computer at X and O.", colors: ["#00f2fe", "#4facfe"] },
  { slug: "paddle", name: "Paddle Duel", emoji: "🏓", blurb: "Classic paddle tennis vs the CPU.", colors: ["#43e97b", "#38f9d7"] },
  { slug: "stack", name: "Stacker", emoji: "🏗️", blurb: "Drop sliding blocks into a tall tower.", colors: ["#fa709a", "#fee140"] },
  { slug: "runner", name: "Runner", emoji: "🏃", blurb: "Tap to jump over obstacles.", colors: ["#f6d365", "#fda085"] },
  { slug: "simon", name: "Echo", emoji: "🟢", blurb: "Repeat the growing color pattern.", colors: ["#30cfd0", "#6a5cff"] },
  { slug: "lights", name: "Lights Out", emoji: "💡", blurb: "Turn every light off.", colors: ["#ffe000", "#ff8a00"] },
  { slug: "catch", name: "Fruit Catch", emoji: "🍎", blurb: "Catch falling fruit, dodge bombs.", colors: ["#ff6a88", "#ff99ac"] },
  { slug: "pop", name: "Balloon Pop", emoji: "🎈", blurb: "Pop balloons before they float away.", colors: ["#ff9a9e", "#a18cff"] },
  { slug: "slide", name: "Slide 15", emoji: "🧩", blurb: "Slide tiles into order.", colors: ["#667eea", "#764ba2"] },
  { slug: "hop", name: "Sky Hop", emoji: "🐸", blurb: "Bounce up platforms, tilt or drag to steer.", colors: ["#96fbc4", "#3ec9f5"] },
  { slug: "gulp", name: "Glow Gulp", emoji: "🟣", blurb: "Absorb smaller energy blobs, flee bigger ones.", colors: ["#c471f5", "#12c2e9"] },
  { slug: "strike", name: "Nova Strike", emoji: "🚀", blurb: "Fly up through enemy squadrons and bosses.", colors: ["#ff512f", "#6a5cff"] },
];

const modules = import.meta.glob<{ default: StartGame }>("./g/*.ts");

export function getGame(slug: string) {
  return games.find((g) => g.slug === slug);
}

export async function loadGame(slug: string): Promise<StartGame | null> {
  const load = modules[`./g/${slug}.ts`];
  return load ? (await load()).default : null;
}
