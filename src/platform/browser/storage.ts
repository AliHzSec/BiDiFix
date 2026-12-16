import type { PlatformStorage } from "../types";

/** `chrome.storage.local`-backed implementation of {@link PlatformStorage}. */
export function createStorage(api: typeof chrome): PlatformStorage {
  return {
    async get<T>(key: string): Promise<T | undefined> {
      const result = await api.storage.local.get(key);
      return result[key] as T | undefined;
    },

    async set<T>(key: string, value: T): Promise<void> {
      await api.storage.local.set({ [key]: value });
    },

    async remove(key: string): Promise<void> {
      await api.storage.local.remove(key);
    },

    onChanged<T>(key: string, listener: (value: T | undefined) => void): () => void {
      const handler = (
        changes: Record<string, chrome.storage.StorageChange>,
        areaName: string,
      ): void => {
        if (areaName !== "local") return;
        if (Object.prototype.hasOwnProperty.call(changes, key)) {
          listener(changes[key]!.newValue as T | undefined);
        }
      };
      api.storage.onChanged.addListener(handler);
      return () => api.storage.onChanged.removeListener(handler);
    },
  };
}
