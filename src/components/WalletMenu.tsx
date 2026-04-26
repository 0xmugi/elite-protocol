import { useEffect, useRef, useState } from "react";
import { useWallet } from "../hooks/useWallet";
import { useNavigate } from "@tanstack/react-router";

const APPCHAIN_ID = (import.meta.env.VITE_APPCHAIN_ID ?? "elite-1") as string;
const BRIDGE_SRC_CHAIN_ID = (import.meta.env.VITE_BRIDGE_SRC_CHAIN_ID ?? "initiation-2") as string;

// Only elite-1 — other chains use MsgExecuteContract which does not exist
// on elite-1 (minievm/no CosmWasm), causing grant tx to fail.
const AUTOSIGN_CHAINS: Array<{ id: string; label: string }> = [
  { id: APPCHAIN_ID,       label: APPCHAIN_ID },
  { id: "initiation-2",   label: "initia" },
  { id: "inertiation-13", label: "inertiation" },
  { id: "echelon-1",      label: "echelon" },
  { id: "evm-1",           label: "evm" },
  { id: "move-1",          label: "move" },
  { id: "strat-testnet-1", label: "strat" },
  { id: "wasm-1",          label: "wasm" },
];

export function WalletMenu({ className = "", onOpenAgent }: { className?: string; onOpenAgent?: () => void }) {
  const { isConnected, short, username, connect, disconnect, autoSign, openWallet } = useWallet();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<string | null>(null);
  // Per-chain error shown inline under the toggle row
  const [toggleError, setToggleError] = useState<string | null>(null);
  const ref = useRef<HTMLDivElement>(null);
  const navigate = useNavigate();

  useEffect(() => {
    if (!open) return;
    const onDoc = (e: MouseEvent) => {
      if (!ref.current?.contains(e.target as Node)) setOpen(false);
    };
    document.addEventListener("mousedown", onDoc);
    return () => document.removeEventListener("mousedown", onDoc);
  }, [open]);

  // Clear error when menu is closed
  useEffect(() => {
    if (!open) setToggleError(null);
  }, [open]);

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

  const anyEnabled = Object.values(autoSign.isEnabledByChain).some(Boolean);

  const toggle = async (chainId: string) => {
    setBusy(chainId);
    setToggleError(null);
    try {
      if (autoSign.isEnabledByChain[chainId]) {
        await autoSign.disable(chainId);
      } else {
        await autoSign.enable(chainId);
      }
    } catch (e: unknown) {
      console.error("[autosign] toggle failed:", e);
      const msg = e instanceof Error ? e.message : String(e);

      // Surface a human-readable error inline in the menu
      if (msg.includes("out of gas")) {
        setToggleError("Gas too low for autosign setup — retrying automatically. Try again in a moment.");
      } else if (msg.includes("account sequence mismatch")) {
        setToggleError("Sequence mismatch — please wait a block and try again.");
      } else if (msg.includes("AUTOSIGN_UNAVAILABLE")) {
        setToggleError("Autosign not available for this wallet.");
      } else {
        setToggleError("Toggle failed. Check console for details.");
      }
    } finally {
      setBusy(null);
    }
  };

  return (
    <div ref={ref} className={`relative ${className}`}>
      <button
        onClick={() => setOpen((v) => !v)}
        className="px-3 py-2 text-[11px] uppercase tracking-[0.25em] bg-foreground text-background flex items-center gap-2"
        title={short}
      >
        <span
          className={`size-2 ${anyEnabled ? "bg-emerald-400" : "bg-background animate-blink"}`}
          title={anyEnabled ? "autosign active" : "no autosign"}
        />
        {username ? `@${username}` : short}
        <span className="opacity-70">▾</span>
      </button>

      {open ? (
        <div className="absolute right-0 mt-2 w-72 z-50 panel-flat bg-background text-foreground text-[11px] uppercase tracking-[0.2em]">
          <div className="px-3 py-2 border-b border-border flex items-center justify-between">
            <span className="opacity-60">wallet</span>
            <span>{username ? `@${username}` : short}</span>
          </div>

          <div className="px-3 py-2 border-b border-border">
            <div className="opacity-60 mb-2">autosign per chain</div>
            <ul className="space-y-1">
              {AUTOSIGN_CHAINS.map((c) => {
                const on = !!autoSign.isEnabledByChain[c.id];
                const isBusy = busy === c.id || autoSign.isLoading;
                return (
                  <li key={c.id} className="flex items-center justify-between gap-2">
                    <span className="flex items-center gap-2 truncate">
                      <span className={`size-2 shrink-0 ${on ? "bg-emerald-400" : "bg-muted-foreground/40"}`} />
                      <span className="truncate normal-case tracking-normal">{c.label}</span>
                    </span>
                    <button
                      disabled={isBusy}
                      onClick={() => toggle(c.id)}
                      className={`px-2 py-1 text-[10px] tracking-[0.2em] ${
                        on ? "bg-foreground text-background" : "panel-flat hover-invert"
                      } ${isBusy ? "opacity-50" : ""}`}
                    >
                      {isBusy ? "…" : on ? "on" : "off"}
                    </button>
                  </li>
                );
              })}
            </ul>

            {/* Inline error banner — only shown after a failed toggle */}
            {toggleError ? (
              <p className="mt-2 text-[10px] normal-case tracking-normal text-destructive leading-snug">
                ⚠ {toggleError}
              </p>
            ) : null}
          </div>

          {onOpenAgent ? (
            <button
              onClick={() => {
                setOpen(false);
                onOpenAgent();
              }}
              className="w-full text-left px-3 py-2 hover-invert border-b border-border"
            >
              ▸ open agent
            </button>
          ) : null}

          <button
            onClick={() => {
              setOpen(false);
              openWallet();
            }}
            className="w-full text-left px-3 py-2 hover-invert border-b border-border"
          >
            ▸ open wallet drawer
          </button>

          <button
  onClick={() => {
    setOpen(false);
    void navigate({ to: "/docs" });
  }}
  className="w-full text-left px-3 py-2 hover-invert border-b border-border"
>
  ▸ reference
</button>

          <button
            onClick={async () => {
              setOpen(false);
              try {
                await disconnect();
              } catch (e) {
                console.error("[wallet] disconnect failed:", e);
              }
            }}
            className="w-full text-left px-3 py-2 hover-invert text-destructive"
          >
            ▸ disconnect
          </button>
        </div>
      ) : null}
    </div>
  );
}