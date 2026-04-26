import { useWallet } from "../hooks/useWallet";

export function ConnectButton({ className = "" }: { className?: string }) {
  const { isConnected, short, username, connect, openWallet } = useWallet();

  if (!isConnected) {
    return (
      <button
        onClick={connect}
        className={`px-3 py-2 text-[11px] uppercase tracking-[0.25em] panel-flat hover-invert ${className}`}
      >
        ▶ connect wallet
      </button>
    );
  }

  return (
    <button
      onClick={openWallet}
      className={`px-3 py-2 text-[11px] uppercase tracking-[0.25em] bg-foreground text-background flex items-center gap-2 ${className}`}
      title={short}
    >
      <span className="size-2 bg-background animate-blink" />
      {username ? `@${username}` : short}
    </button>
  );
}

/**
 * GatedAction — wraps a callback so it only fires when the wallet is connected.
 * If not connected, opens the connect modal instead.
 */
export function useGatedAction() {
  const { isConnected, connect } = useWallet();
  return <T extends unknown[]>(fn: (...args: T) => void) =>
    (...args: T) => {
      if (!isConnected) {
        connect();
        return;
      }
      fn(...args);
    };
}
