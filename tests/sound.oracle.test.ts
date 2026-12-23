/**
 * This oracle owns the promise that bad news never sounds like a reward. It
 * listens to the notes that a popup or a banner starts, and owns
 * `src/games/kit.ts#cue`, which picks their sound.
 *
 * ```ts
 * fx.popup(x, y, "+10", C.gold) // → one steady note
 * fx.popup(x, y, "MISSED!", C.bad) // → one falling note
 * fx.banner("LEVEL 2", C.ink) // → a rising tune
 * fx.banner("EATEN!", C.bad) // → one falling note, no tune
 * ```
 *
 * Why listen to the colour and not to the words? Games write their own
 * messages ("−1 ♥", "CPU SCORES", "BOMB"), and a list of bad ones would miss
 * the next. They already draw bad news in `C.bad`, so the colour is the one
 * thing every game says about a message.
 *
 * Three sounds take part (`src/games/sound.ts`). The point is a steady note,
 * the banner a rising tune, and the miss one note that falls.
 *
 * Law: for every popup or banner in the "bad" colour, the miss sound plays,
 * never the point or banner sound. The other colours keep the reward. When it
 * breaks, losing a life sounds like scoring.
 *
 * The model needs only the kind of message and whether its colour is bad.
 * Histories mix both kinds in every colour of the shared palette, a colour one
 * step from bad, and no colour at all. The driver replaces the browser's
 * speaker with one that writes down each note's start and end pitch.
 *
 * Limits: messages are two seconds apart. Closer ones may be silent, to keep
 * crowds clear, and quick points change their pitch. Pitch, length and
 * loudness are not promised, only the shapes above. Bad news drawn in another
 * colour, or `C.bad` written in another notation, counts as good news.
 */

import fc from "fast-check";
import { differs, oracleProperty, pass } from "@tanstack/oracles";
import { C, Fx } from "../src/games/kit";
import { unlockSound } from "../src/games/sound";

const COLORS = { ...C, almostBad: "#ff4d6e" };
type Color = keyof typeof COLORS;
const NAMES = [
  "bad", "bad", "bad", "almostBad", "bg", "bgDeep", "panel", "panelHi", "line", "ink", "muted", "dim",
  "good", "warn", "info", "gold", "violet", "night", "slate", "pink",
] as const satisfies readonly Color[];

interface Message {
  kind: "popup" | "banner";
  /** null leaves the colour out, as a plain message does. */
  color: Color | null;
}
interface SoundHistory {
  messages: Message[];
}

const kind = fc.constantFrom<Message["kind"]>("popup", "banner");
const soundArb: fc.Arbitrary<SoundHistory> = fc.record({
  messages: fc.array(
    fc.record({
      kind,
      color: fc.option(fc.constantFrom<Color>(...NAMES), { nil: null }),
    }),
    { minLength: 1, maxLength: 8 },
  ),
});

const modelSounds = (plan: SoundHistory) =>
  plan.messages.map(({ kind, color }) => (color === "bad" ? "falling" : kind === "popup" ? "steady" : "rising"));

interface Note {
  from: number;
  to: number;
}

/** The shape a listener hears; anything else is spelled out. */
function shape(notes: Note[]) {
  if (notes.length === 1) return notes[0].to < notes[0].from ? "falling" : "steady";
  const climbs = notes.length > 1 && notes.every((note, i) => note.from === note.to && (i === 0 || note.from > notes[i - 1].from));
  return climbs ? "rising" : JSON.stringify(notes);
}

// The browser's speaker. The sound module opens it once and keeps it, so its
// clock runs on through all histories.
let clock = 0;
let heard: Note[] = [];

class Param {
  value = 0;
  end = 0;
  setValueAtTime(v: number) {
    this.value = this.end = v;
  }
  exponentialRampToValueAtTime(v: number) {
    this.end = v;
  }
}
class Node {
  gain = new Param();
  frequency = new Param();
  type = "";
  connect<T>(next: T) {
    return next;
  }
  start() {
    heard.push({ from: this.frequency.value, to: this.frequency.end });
  }
  stop() {}
}
class Speaker {
  state = "running";
  destination = new Node();
  get currentTime() {
    return clock;
  }
  createGain = () => new Node();
  createOscillator = () => new Node();
  createDynamicsCompressor = () => new Node();
}

oracleProperty({
  id: "bad-news-sounds-bad",
  owns: ["src/games/kit.ts#cue"],
  law: {
    statement:
      'For every popup or banner in the "bad" colour, the miss sound plays, never the point or banner sound.',
    authority:
      'Decision by MaxwellCohen (GitHub MaxwellCohen), 2026-12-23: for every popup or banner in the "bad" colour, the miss sound plays, never the point or banner sound.',
    limits:
      "Messages two seconds apart, with sound on. Pitch, length and loudness are not judged, and only C.bad as the kit writes it is bad.",
  },
  histories: {
    arbitrary: soundArb,
    runs: 100,
    fixedSeeds: [42],
    states: ["bad-popup", "bad-banner", "good-popup", "good-banner", "no-color", "almost-bad"],
    constructed: [
      {
        name: "each kind in bad and in gold",
        enters: ["bad-popup", "bad-banner", "good-popup", "good-banner"],
        build: (): SoundHistory => ({
          messages: [
            { kind: "popup", color: "gold" },
            { kind: "popup", color: "bad" },
            { kind: "banner", color: "gold" },
            { kind: "banner", color: "bad" },
          ],
        }),
      },
      {
        name: "messages without a colour",
        enters: ["no-color"],
        build: (): SoundHistory => ({ messages: [{ kind: "popup", color: null }, { kind: "banner", color: null }] }),
      },
      {
        name: "one step from bad is not bad",
        enters: ["almost-bad"],
        build: (): SoundHistory => ({ messages: [{ kind: "popup", color: "almostBad" }, { kind: "banner", color: "almostBad" }] }),
      },
    ],
  },
  model: modelSounds,
  reached: (plan) =>
    plan.messages.flatMap(({ kind, color }) => [
      `${color === "bad" ? "bad" : "good"}-${kind}`,
      ...(color === null ? ["no-color"] : []),
      ...(color === "almostBad" ? ["almost-bad"] : []),
    ]),
  driver: (plan, observe) => {
    const before = Object.getOwnPropertyDescriptor(globalThis, "AudioContext");
    Object.defineProperty(globalThis, "AudioContext", { configurable: true, value: Speaker });
    try {
      unlockSound();
      const fx = new Fx();
      const sounds = plan.messages.map(({ kind, color }) => {
        clock += 2;
        heard = [];
        const paint = color === null ? undefined : COLORS[color];
        if (kind === "popup") fx.popup(0, 0, "message", paint);
        else fx.banner("message", paint);
        return shape(heard);
      });
      observe("sounds", sounds);
    } catch (error) {
      observe("crash", String(error));
    } finally {
      if (before) Object.defineProperty(globalThis, "AudioContext", before);
      else delete (globalThis as { AudioContext?: unknown }).AudioContext;
    }
  },
  check: (_plan, observations, expected) => {
    const get = (cp: string) => observations.find((o) => o.checkpoint === cp)?.value;
    return (
      differs("crash", "bad-news-sounds-bad", get("crash"), undefined) ??
      differs("sounds", "bad-news-sounds-bad", get("sounds"), expected) ??
      pass
    );
  },
  calibrations: [
    {
      name: "a lost life that sounds like a point",
      law: "bad-news-sounds-bad",
      history: { constructed: "each kind in bad and in gold" },
      corrupt: (trace) => trace.map((o) => ({ ...o, value: ["steady", "steady", "rising", "falling"] })),
    },
  ],
});
