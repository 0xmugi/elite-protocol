/**
 * Tiny SSR-safe localStorage helpers for persisting agent chats.
 * Each surface (panel, console) uses its own key.
 */
export type StoredMsg = { role: "sys" | "user" | "agent"; text: string };

export function loadChat(key: string, fallback: StoredMsg[]): StoredMsg[] {
  if (typeof window === "undefined") return fallback;
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw) as StoredMsg[];
    if (!Array.isArray(parsed) || parsed.length === 0) return fallback;
    return parsed;
  } catch {
    return fallback;
  }
}

export function saveChat(key: string, msgs: StoredMsg[]) {
  if (typeof window === "undefined") return;
  try {
    // Cap stored history to keep localStorage small.
    const capped = msgs.slice(-80);
    window.localStorage.setItem(key, JSON.stringify(capped));
  } catch {
    /* quota or disabled — ignore */
  }
}

export function clearChat(key: string) {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.removeItem(key);
  } catch {
    /* ignore */
  }
}
