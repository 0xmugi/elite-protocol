import { useEffect, useRef } from "react";
import { useWallet } from "./useWallet";

export function useAutoConnectPrompt(enabled = true) {
  const { isConnected, connect } = useWallet();
  const promptedRef = useRef(false);

  useEffect(() => {
    if (!enabled || isConnected || promptedRef.current) return;
    promptedRef.current = true;
    const id = window.setTimeout(() => connect(), 150);
    return () => window.clearTimeout(id);
  }, [enabled, isConnected, connect]);
}