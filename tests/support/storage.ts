// Test-free helpers shared by the oracle files: an in-memory `Storage` that
// can be told to throw on every access, and a scope that installs it as
// `globalThis.localStorage` for one call.

export function createMemoryStorage(initial: Record<string, string> = {}, throwing = false): Storage {
  const map = new Map<string, string>(Object.entries(initial));
  const fail = () => {
    throw new Error("storage unavailable");
  };
  return {
    get length() {
      if (throwing) fail();
      return map.size;
    },
    key(index: number) {
      if (throwing) fail();
      return Array.from(map.keys())[index] ?? null;
    },
    getItem(k: string) {
      if (throwing) fail();
      return map.has(k) ? map.get(k)! : null;
    },
    setItem(k: string, v: string) {
      if (throwing) fail();
      map.set(String(k), String(v));
    },
    removeItem(k: string) {
      if (throwing) fail();
      map.delete(k);
    },
    clear() {
      if (throwing) fail();
      map.clear();
    },
  };
}

export function withStorage<T>(storage: Storage, fn: () => T): T {
  const had = "localStorage" in globalThis;
  const prev = (globalThis as { localStorage?: Storage }).localStorage;
  Object.defineProperty(globalThis, "localStorage", {
    value: storage,
    configurable: true,
    writable: true,
  });
  try {
    return fn();
  } finally {
    if (had) {
      Object.defineProperty(globalThis, "localStorage", {
        value: prev,
        configurable: true,
        writable: true,
      });
    } else {
      delete (globalThis as { localStorage?: Storage }).localStorage;
    }
  }
}
