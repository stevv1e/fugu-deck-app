export const CHAT_PAGE_SIZE = 80;
export const STREAM_FLUSH_MS = 50;
export const CHAT_END_THRESHOLD = 120;

export function isChatAtEnd(contentOffset: number): boolean {
  return contentOffset < CHAT_END_THRESHOLD;
}
