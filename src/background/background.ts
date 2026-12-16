import { createPlatform, getExtensionApi } from "../platform/browser/browser-adapter";
import { DEFAULT_SETTINGS, SETTINGS_KEY } from "../shared/constants";
import type { Settings } from "../shared/types";

const api = getExtensionApi();
const platform = createPlatform();

/** Seed default settings on first install so every surface has a baseline. */
async function ensureDefaults(): Promise<void> {
  const existing = await platform.storage.get<Settings>(SETTINGS_KEY);
  if (existing === undefined) {
    await platform.storage.set(SETTINGS_KEY, DEFAULT_SETTINGS);
  }
}

api.runtime.onInstalled.addListener(() => {
  void ensureDefaults();
});
