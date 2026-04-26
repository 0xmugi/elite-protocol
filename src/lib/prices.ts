/**
 * Lightweight USD price oracle.
 *
 * Initia testnet's indexer doesn't expose a public spot price endpoint, so we
 * proxy through CoinGecko's free `simple/price` API using each token's
 * coingecko_id. Results are batched, cached for 60s, and shared across
 * hook instances via a module-level Map.
 *
 * Fake testnet tokens (USDC, ETH, TIA on initiation-2) intentionally use
 * their mainnet coingecko_id — that's how the Initia registry models them
 * and matches the prices users see in the wallet UI.
 */

const COINGECKO_BASE = "https://api.coingecko.com/api/v3/simple/price";
const TTL_MS = 60_000;

type CacheEntry = { usd: number; at: number };

const cache = new Map<string, CacheEntry>();
let inFlight: Promise<void> | null = null;
const pendingIds = new Set<string>();

async function flush(): Promise<void> {
  if (pendingIds.size === 0) return;
  const ids = [...pendingIds];
  pendingIds.clear();
  try {
    const res = await fetch(
      `${COINGECKO_BASE}?ids=${encodeURIComponent(ids.join(","))}&vs_currencies=usd`,
      { headers: { accept: "application/json" } },
    );
    if (!res.ok) throw new Error(`coingecko ${res.status}`);
    const json = (await res.json()) as Record<string, { usd?: number }>;
    const now = Date.now();
    for (const id of ids) {
      const usd = json[id]?.usd;
      if (typeof usd === "number") cache.set(id, { usd, at: now });
    }
  } catch (e) {
    // network error → leave cache as-is so callers see stale or null
    console.warn("[prices] coingecko fetch failed:", (e as Error).message);
  }
}

/**
 * Get a USD price for a coingecko id. Returns the cached value if fresh,
 * otherwise schedules a batched fetch and returns null on the first call.
 * The hook layer re-renders when the cache fills.
 */
export function getCachedPrice(coingeckoId: string): number | null {
  const hit = cache.get(coingeckoId);
  if (hit && Date.now() - hit.at < TTL_MS) return hit.usd;
  return null;
}

/**
 * Ensure a price is loaded. Coalesces multiple concurrent calls into a
 * single batched HTTP request (microtask-deferred).
 */
export async function ensurePrice(coingeckoId: string): Promise<number | null> {
  const fresh = getCachedPrice(coingeckoId);
  if (fresh != null) return fresh;
  pendingIds.add(coingeckoId);
  if (!inFlight) {
    inFlight = Promise.resolve().then(async () => {
      await flush();
      inFlight = null;
    });
  }
  await inFlight;
  return getCachedPrice(coingeckoId);
}

/** Format a USD number for display: $1,234.56 / $0.0421 / <$0.01 */
export function formatUsd(n: number | null | undefined): string {
  if (n == null || !isFinite(n)) return "—";
  if (n === 0) return "$0.00";
  if (n < 0.01) return "<$0.01";
  if (n >= 1000) return `$${n.toLocaleString("en-US", { maximumFractionDigits: 2 })}`;
  if (n >= 1) return `$${n.toFixed(2)}`;
  return `$${n.toFixed(4)}`;
}
