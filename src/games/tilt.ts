/**
 * Tilt steering from the device's orientation sensor.
 *
 * Readings are in screen space (x right, y down), so they follow the screen
 * when it rotates. "Level" is whatever pose the device held at the first
 * reading or the last `recenter()`, so players need not hold it flat.
 */
export type Tilt = {
  /** Steering per axis in [-1, 1], or undefined until the sensor reports. */
  read(): { x: number; y: number } | undefined;
  /** Ask for sensor access where the browser requires it (iOS). Call from a user gesture. */
  ask(): void;
  /** Treat the current pose as level. */
  recenter(): void;
};

/** Degrees ignored around level, and degrees past that for full speed. */
const DEAD = 3, RANGE = 15;

function axis(v: number) {
  const m = Math.abs(v);
  return m < DEAD ? 0 : Math.sign(v) * Math.min(1, (m - DEAD) / RANGE);
}

export function tilt(signal: AbortSignal): Tilt {
  let now: { x: number; y: number } | undefined, base = { x: 0, y: 0 }, asked = false;
  window.addEventListener("deviceorientation", e => {
    if (e.beta === null || e.gamma === null) return;
    const a = ((screen.orientation?.angle ?? 0) % 360 + 360) % 360, b = e.beta, g = e.gamma;
    const x = a === 90 ? b : a === 270 ? -b : a === 180 ? -g : g;
    const y = a === 90 ? -g : a === 270 ? g : a === 180 ? -b : b;
    if (!now) base = { x, y };
    now = { x, y };
  }, { signal });
  return {
    read: () => now && { x: axis(now.x - base.x), y: axis(now.y - base.y) },
    ask() {
      if (asked) return;
      asked = true;
      const api = globalThis.DeviceOrientationEvent as unknown as { requestPermission?: () => Promise<string> } | undefined;
      api?.requestPermission?.().catch(() => "denied");
    },
    recenter() { if (now) base = { ...now }; },
  };
}
