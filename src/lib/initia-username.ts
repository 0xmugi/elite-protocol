/**
 * Initia Usernames — resolve init1... ↔ @username.
 *
 * Uses the public Initia Usernames REST endpoint exposed by the Initia L1
 * indexer. We cache lookups in-memory because they're stable per session.
 *
 * Docs: https://docs.initia.xyz/general-info/initia-usernames
 */

// public testnet usernames endpoint — switch to mainnet if needed.
const USERNAMES_REST = (import.meta.env.VITE_USERNAMES_REST ??
  "https://rest.testnet.initia.xyz") as string;

const cacheAddr = new Map<string, string | null>(); // initia addr → username
const cacheName = new Map<string, string | null>(); // username → initia addr

/**
 * Resolve a username from an init1... address.
 * Returns null if no username is registered.
 */
export async function lookupUsernameByAddress(
  address: string,
  signal?: AbortSignal,
): Promise<string | null> {
  if (!address.startsWith("init1")) return null;
  if (cacheAddr.has(address)) return cacheAddr.get(address) ?? null;

  try {
    const res = await fetch(
      `${USERNAMES_REST}/initia/usernames/v1/usernames/${address}`,
      { signal },
    );
    if (!res.ok) {
      cacheAddr.set(address, null);
      return null;
    }
    const json = (await res.json()) as { username?: string };
    const name = json?.username ?? null;
    cacheAddr.set(address, name);
    if (name) cacheName.set(name.toLowerCase(), address);
    return name;
  } catch {
    return null;
  }
}

/**
 * Resolve an init1... address from a username (without leading @).
 * Returns null if the username is not registered.
 */
export async function lookupAddressByUsername(
  username: string,
  signal?: AbortSignal,
): Promise<string | null> {
  const key = username.replace(/^@/, "").toLowerCase();
  if (!key) return null;
  if (cacheName.has(key)) return cacheName.get(key) ?? null;

  try {
    const res = await fetch(
      `${USERNAMES_REST}/initia/usernames/v1/addresses/${key}`,
      { signal },
    );
    if (!res.ok) {
      cacheName.set(key, null);
      return null;
    }
    const json = (await res.json()) as { address?: string };
    const addr = json?.address ?? null;
    cacheName.set(key, addr);
    if (addr) cacheAddr.set(addr, key);
    return addr;
  } catch {
    return null;
  }
}

/** Format a recipient string — return @name if available, else short address. */
export function displayRecipient(addr: string | null, name: string | null): string {
  if (name) return `@${name}`;
  if (!addr) return "";
  return `${addr.slice(0, 8)}…${addr.slice(-4)}`;
}
