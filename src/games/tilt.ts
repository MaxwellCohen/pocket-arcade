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
  let now: { x: number; y: number } | undefined, base = { x: 0, y: 0 }, asking = false;
  window.addEventListener("deviceorientation", e => {
    if (e.beta === null || e.gamma === null) return;
    const turn = screen.orientation?.angle ?? (window as { orientation?: number }).orientation ?? 0;
    const a = (turn % 360 + 360) % 360, b = e.beta, g = e.gamma;
    const x = a === 90 ? b : a === 270 ? -b : a === 180 ? -g : g;
    const y = a === 90 ? -g : a === 270 ? g : a === 180 ? -b : b;
    if (!now) base = { x, y };
    now = { x, y };
  }, { signal });
  // iOS only grants sensor access from a completed tap (touchend or click, not
  // pointerdown). Once the player answers, later calls resolve without a
  // prompt; a call without a gesture rejects, so the next tap asks again.
  const request = (globalThis.DeviceOrientationEvent as unknown as { requestPermission?: () => Promise<string> } | undefined)?.requestPermission;
  if (request) {
    const ask = () => {
      if (asking) return;
      asking = true;
      // Called as a method: WebKit's requestPermission needs its receiver.
      request.call(DeviceOrientationEvent).catch(() => { asking = false; });
    };
    window.addEventListener("touchend", ask, { signal });
    window.addEventListener("click", ask, { signal });
  }
  return {
    read: () => now && { x: axis(now.x - base.x), y: axis(now.y - base.y) },
    recenter() { if (now) base = { ...now }; },
  };
}
