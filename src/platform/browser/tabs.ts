import type { PlatformTabs } from "../types";

/** `chrome.tabs`-backed implementation of {@link PlatformTabs}. */
export function createTabs(api: typeof chrome): PlatformTabs {
  return {
    async getActive(): Promise<{ id: number; url: string } | undefined> {
      const [tab] = await api.tabs.query({ active: true, currentWindow: true });
      if (!tab || tab.id === undefined || !tab.url) return undefined;
      return { id: tab.id, url: tab.url };
    },
  };
}
