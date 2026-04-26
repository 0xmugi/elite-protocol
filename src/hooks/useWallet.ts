import { useContext } from "react";
import { WalletContext } from "../context/wallet-context";

/**
 * SSR-safe wallet hook.
 *
 * This hook must not import InterwovenKit or wagmi directly, otherwise the
 * server bundle/dev SSR will resolve those packages and hit the broken
 * extensionless `@initia/initia.proto/*` imports.
 */
export function useWallet() {
  return useContext(WalletContext);
}
