import type { Platform } from "../types";
import { createMessaging } from "./messaging";
import { createStorage } from "./storage";
import { createTabs } from "./tabs";

type ExtensionApi = typeof chrome;

/**
 * Resolve the WebExtension API namespace. Firefox exposes `browser` (and, in
 * MV3, `chrome` as well); Chrome exposes only `chrome`. Preferring `browser`
 * keeps a single code path that works on both once a Firefox build is added
 * (spec §24).
 */
export function getExtensionApi(): ExtensionApi {
  const scope = globalThis as unknown as { browser?: ExtensionApi; chrome?: ExtensionApi };
  const api = scope.browser ?? scope.chrome;
  if (!api) {
    throw new Error("BiDiFix: no WebExtension API (chrome/browser) available in this context");
  }
  return api;
}

/** Assemble the platform facade used by content/background/UI layers. */
export function createPlatform(): Platform {
  const api = getExtensionApi();
  return {
    storage: createStorage(api),
    messaging: createMessaging(api),
    tabs: createTabs(api),
  };
}
