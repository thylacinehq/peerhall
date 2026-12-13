/**
 * A tiny change signal for the demo chat. It lives in its own file so `demo.ts` can offer `subscribe('chat')`
 * without importing the chat itself, which loads on demand (it carries the moderation rules and seed chats).
 */
const listeners = new Set<() => void>();
export const onChatChange = (cb: () => void) => {
  listeners.add(cb);
  return () => void listeners.delete(cb);
};
export const emitChat = () => listeners.forEach((cb) => cb());
