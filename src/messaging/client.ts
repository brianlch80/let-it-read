import { browser } from 'wxt/browser';
import type {
  BackgroundResult,
  ClientToBackgroundMessage,
} from '../core/message-protocol';

export interface Messenger {
  send<T extends ClientToBackgroundMessage>(message: T): Promise<BackgroundResult>;
}

export const extensionMessenger: Messenger = {
  async send(message) {
    return (await browser.runtime.sendMessage(message)) as BackgroundResult;
  },
};

export function newRequestId(): string {
  if (typeof crypto !== 'undefined' && crypto.randomUUID) {
    return crypto.randomUUID();
  }
  return `${Date.now().toString(16)}${Math.random().toString(16).slice(2)}`;
}
