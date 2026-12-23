/**
 * Synthesized sound effects: no files to download, so they work offline.
 * Every call is safe without Web Audio (tests, old browsers) and while muted.
 */
const KEY = "arcade:muted";

/** Major pentatonic steps, so any run of quick points sounds like a tune. */
const SCALE = [0, 2, 4, 7, 9, 12, 14, 16, 19, 21, 24];

let audio: AudioContext | undefined;
let out: AudioNode | undefined;
let muted: boolean | undefined;
const last: Record<string, number> = {};
let rung = 0;

export function isMuted() {
  if (muted === undefined) {
    try {
      muted = localStorage.getItem(KEY) === "1";
    } catch {
      muted = false;
    }
  }
  return muted;
}

export function setMuted(value: boolean) {
  muted = value;
  try {
    localStorage.setItem(KEY, value ? "1" : "0");
  } catch {}
}

/** Call from a tap or key press: browsers only start audio inside one. */
export function unlockSound() {
  if (typeof AudioContext === "undefined" || isMuted()) return;
  try {
    if (!audio) {
      audio = new AudioContext();
      const gain = audio.createGain(), limiter = audio.createDynamicsCompressor();
      gain.gain.value = 0.5;
      gain.connect(limiter).connect(audio.destination);
      out = gain;
    }
    if (audio.state !== "running") audio.resume().catch(() => {});
  } catch {}
}

/** One note that fades out; `to` slides the pitch. */
export function tone(freq: number, seconds = 0.12, volume = 0.2, type: OscillatorType = "triangle", delay = 0, to = freq) {
  if (!audio || !out || audio.state !== "running" || isMuted()) return;
  const at = audio.currentTime + delay, osc = audio.createOscillator(), gain = audio.createGain();
  osc.type = type;
  osc.frequency.setValueAtTime(freq, at);
  if (to !== freq) osc.frequency.exponentialRampToValueAtTime(Math.max(20, to), at + seconds);
  gain.gain.setValueAtTime(0.0001, at);
  gain.gain.exponentialRampToValueAtTime(volume, at + 0.006);
  gain.gain.exponentialRampToValueAtTime(0.0001, at + seconds);
  osc.connect(gain).connect(out);
  osc.start(at);
  osc.stop(at + seconds + 0.02);
}

const note = (step: number, base = 392) => base * 2 ** (step / 12);
const tune = (steps: number[], gap: number, seconds: number, volume: number, base?: number) =>
  steps.forEach((s, i) => tone(note(s, base), seconds, volume, "triangle", i * gap));

export type Sound = "tap" | "point" | "miss" | "thud" | "power" | "banner" | "best" | "over";

/** Shortest time between two plays of one sound, in ms, so crowds stay clear. */
const GAP: Record<Sound, number> = { tap: 45, point: 55, miss: 90, thud: 90, power: 200, banner: 350, best: 0, over: 0 };

export function play(name: Sound) {
  if (!audio || isMuted()) return;
  const now = audio.currentTime * 1000, since = now - (last[name] ?? -1e9);
  if (since < GAP[name]) return;
  last[name] = now;
  switch (name) {
    case "tap":
      return tone(300, 0.05, 0.07, "sine", 0, 220);
    case "point":
      // Points in quick succession run up and down the scale; a pause or a miss starts it over.
      rung = since < 1300 ? (rung + 1) % (2 * SCALE.length - 2) : 0;
      return tone(note(SCALE[Math.min(rung, 2 * SCALE.length - 2 - rung)]), 0.16, 0.13);
    case "miss":
      last.point = -1e9;
      return tone(233, 0.22, 0.16, "triangle", 0, 116);
    case "thud":
      return tone(170, 0.2, 0.3, "sine", 0, 45);
    case "power":
      return tune([0, 7, 12, 16], 0.05, 0.16, 0.13, 523);
    case "banner":
      return tune([0, 4, 7], 0.07, 0.2, 0.1);
    case "best":
      return tune([0, 4, 7, 12, 16], 0.09, 0.3, 0.16, 523);
    case "over":
      return tune([7, 4, 0, -5], 0.13, 0.3, 0.14, 330);
  }
}
