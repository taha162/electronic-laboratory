/** A browser-like localStorage for the store tests, which can be made to fail. */
export const storage = { mem: new Map<string, string>(), full: false };
(globalThis as { localStorage?: unknown }).localStorage = {
  getItem: (k: string) => storage.mem.get(k) ?? null,
  setItem: (k: string, v: string) => {
    if (storage.full) throw new DOMException("full", "QuotaExceededError");
    storage.mem.set(k, v);
  },
  removeItem: (k: string) => storage.mem.delete(k),
};
