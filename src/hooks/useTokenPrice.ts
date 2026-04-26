import { useEffect, useState } from "react";
import { ensurePrice, getCachedPrice } from "../lib/prices";

/**
 * Subscribes to a CoinGecko USD price. Re-fetches every 60s while mounted.
 * Returns null while loading or when no coingecko id is provided.
 */
export function useTokenPrice(coingeckoId: string | undefined | null): number | null {
  const [price, setPrice] = useState<number | null>(() =>
    coingeckoId ? getCachedPrice(coingeckoId) : null,
  );

  useEffect(() => {
    if (!coingeckoId) {
      setPrice(null);
      return;
    }
    let cancelled = false;
    const load = async () => {
      const p = await ensurePrice(coingeckoId);
      if (!cancelled) setPrice(p);
    };
    load();
    const id = setInterval(load, 60_000);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, [coingeckoId]);

  return price;
}
