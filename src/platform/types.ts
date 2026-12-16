/**
 * Browser-agnostic platform interfaces. The core never imports these; only the
 * content/background/UI layers do. Concrete implementations live under
 * `platform/browser` and are the single place allowed to touch `chrome.*` /
 * `browser.*` (spec §2.1, §24).
 */

export interface PlatformStorage {
  get<T>(key: string): Promise<T | undefined>;
  set<T>(key: string, value: T): Promise<void>;
  remove(key: string): Promise<void>;
  /** Subscribe to external changes; returns an unsubscribe function. */
  onChanged<T>(key: string, listener: (value: T | undefined) => void): () => void;
}

export type MessageHandler = (
  message: unknown,
  sender: unknown,
) => void | Promise<unknown> | unknown;

export interface PlatformMessaging {
  sendToRuntime<R = unknown>(message: unknown): Promise<R>;
  sendToTab<R = unknown>(tabId: number, message: unknown): Promise<R>;
  /** Register a message handler; returns an unregister function. */
  onMessage(handler: MessageHandler): () => void;
}

export interface PlatformTabs {
  getActive(): Promise<{ id: number; url: string } | undefined>;
}

export interface Platform {
  storage: PlatformStorage;
  messaging: PlatformMessaging;
  tabs: PlatformTabs;
}
