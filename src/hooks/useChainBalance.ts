import { useEffect, useRef, useState } from "react";
import { readChainBalance } from "../lib/chain-balance";
import { useWallet } from "./useWallet";
import type { ChainOption } from "../lib/skip-swap";


export function useChainBalance(
  option: ChainOption | null,
  balanceKey = 0,
): {
  balance: string | null;
  loading: boolean;
} {
  const { initiaAddress, address } = useWallet();
  const [balance, setBalance] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const prevBalanceRef = useRef<string | null>(null);
  const prevKeyRef     = useRef(0);
  const aggressiveRef  = useRef(false);

  useEffect(() => {
    if (!option || !initiaAddress) {
      setBalance(null);
      return;
    }


    if (balanceKey > prevKeyRef.current) {
      prevBalanceRef.current = balance; 
      aggressiveRef.current  = true;
    }
    prevKeyRef.current = balanceKey;

    let cancelled = false;
    const ctrl = new AbortController();
    let timerId: ReturnType<typeof setTimeout> | null = null;

    const scheduleNext = (delayMs: number) => {
      if (cancelled) return;
      timerId = setTimeout(poll, delayMs);
    };

    const poll = async () => {
      if (cancelled) return;
      setLoading(true);

      const b = await readChainBalance({
        chainId:      option.chainId,
        denom:        option.denom,
        decimals:     option.decimals,
        initiaAddress,
        hexAddress:   address,
        signal:       ctrl.signal,
      });

      if (cancelled) return;
      setBalance(b);
      setLoading(false);

      if (aggressiveRef.current) {
        const changed = b !== prevBalanceRef.current;
        if (changed) {
          // Balance sudah update — kembali ke polling normal
          aggressiveRef.current  = false;
          prevBalanceRef.current = null;
          scheduleNext(15_000);
        } else {
          // Belum berubah — poll lagi 2s kemudian (max ~60s = 30 retries)
          scheduleNext(2_000);
        }
      } else {
        scheduleNext(15_000);
      }
    };

    // Jalankan segera
    poll();

    return () => {
      cancelled = true;
      ctrl.abort();
      if (timerId !== null) clearTimeout(timerId);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [option?.chainId, option?.denom, initiaAddress, address, balanceKey]);

  return { balance, loading };
}