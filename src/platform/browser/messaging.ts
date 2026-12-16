import type { MessageHandler, PlatformMessaging } from "../types";

/** `chrome.runtime` / `chrome.tabs`-backed messaging. */
export function createMessaging(api: typeof chrome): PlatformMessaging {
  return {
    async sendToRuntime<R>(message: unknown): Promise<R> {
      return (await api.runtime.sendMessage(message)) as R;
    },

    async sendToTab<R>(tabId: number, message: unknown): Promise<R> {
      return (await api.tabs.sendMessage(tabId, message)) as R;
    },

    onMessage(handler: MessageHandler): () => void {
      const listener = (
        message: unknown,
        sender: chrome.runtime.MessageSender,
        sendResponse: (response?: unknown) => void,
      ): boolean => {
        const result = handler(message, sender);
        if (result instanceof Promise) {
          result
            .then((value) => sendResponse(value))
            .catch((error) => {
              console.error("[BiDiFix] async message handler failed", error);
              sendResponse(undefined);
            });
          return true; // keep the channel open for the async response
        }
        if (result !== undefined) {
          sendResponse(result);
        }
        return false;
      };
      api.runtime.onMessage.addListener(listener);
      return () => api.runtime.onMessage.removeListener(listener);
    },
  };
}
