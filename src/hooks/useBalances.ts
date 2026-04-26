import { useEffect, useState } from "react";
import { readMyBalance, readNativeBalance } from "../lib/minibank";
import { useWallet } from "./useWallet";

export type Balances = {
  native: string | null;
  vault: string | null;
  error: string | null;
};

/**
 * Polls the wallet's native ELT balance and MiniBank vault balance every 10s.
 * Returns nulls when not connected or before the first read resolves.
 */
export function useBalances(): Balances {
  const { initiaAddress } = useWallet();
  const [state, setState] = useState<Balances>({ native: null, vault: null, error: null });

  useEffect(() => {
    if (!initiaAddress) {
      setState({ native: null, vault: null, error: null });
      return;
    }
    let cancelled = false;
    const load = async () => {
      try {
        const [n, v] = await Promise.all([
          readNativeBalance(initiaAddress),
          readMyBalance(initiaAddress).catch(() => "0"),
        ]);
        if (cancelled) return;
        setState({ native: n, vault: v, error: null });
      } catch (e) {
        if (cancelled) return;
        setState((s) => ({ ...s, error: (e as Error).message }));
      }
    };
    load();
    const id = setInterval(load, 10_000);
    return () => {
      cancelled = true;
      clearInterval(id);
    };
  }, [initiaAddress]);

  return state;
}
