import { useState, useEffect } from "react";
import { BrutalButton, SectionLabel } from "./Primitives";
import { useWallet } from "../hooks/useWallet";
import {
  BRIDGE_SRC_CHAIN_ID,
  BRIDGE_SRC_DENOM,
  OP_BRIDGE_ID,
  buildInitiateTokenDepositMsg,
  toMicroAmount,
} from "../lib/op-bridge";
import { bech32ToHexLower, APPCHAIN_ID, NATIVE_SYMBOL, readNativeBalance } from "../lib/minibank";

const ELITE_CHAIN_ID = APPCHAIN_ID;
// Denom yang terdaftar di bridge untuk withdrawal — bukan NATIVE_DENOM env
// tapi denom L2 yang di-map dari uinit L1
const WITHDRAW_DENOM = (import.meta.env.VITE_WITHDRAW_DENOM ?? import.meta.env.VITE_NATIVE_DENOM ?? "ELT") as string;
const NATIVE_DECIMALS = Number(import.meta.env.VITE_NATIVE_DECIMALS ?? 18);
const BRIDGE_SRC_DECIMALS = Number(import.meta.env.VITE_BRIDGE_SRC_DECIMALS ?? 6);

function getL1ExplorerUrl(txHash: string) {
  return `https://scan.testnet.initia.xyz/initiation-2/txs/${txHash}`;
}
function getL2ExplorerUrl(txHash: string) {
  return `https://scan.testnet.initia.xyz/${ELITE_CHAIN_ID}/txs/${txHash}`;
}

function toBaseAmount(human: string, decimals: number): string {
  const [whole, frac = ""] = human.trim().split(".");
  const fracPadded = (frac + "0".repeat(decimals)).slice(0, decimals);
  const joined = `${whole}${fracPadded}`.replace(/^0+(?=\d)/, "");
  return joined === "" ? "0" : joined;
}

function fromBaseAmount(base: string, decimals: number): string {
  try {
    const n = BigInt(base);
    const s = n.toString().padStart(decimals + 1, "0");
    const head = s.slice(0, -decimals);
    const tail = s.slice(-decimals).replace(/0+$/, "");
    return tail ? `${head}.${tail}` : head;
  } catch { return "0"; }
}

// Fetch INIT balance di initiation-2
async function fetchInitBalance(address: string): Promise<string> {
  try {
    const res = await fetch(
      `https://rest.testnet.initia.xyz/cosmos/bank/v1beta1/balances/${address}/by_denom?denom=uinit`,
      { cache: "no-store" }
    );
    if (!res.ok) return "0";
    const json = await res.json() as { balance?: { amount?: string } };
    const amt = json.balance?.amount ?? "0";
    return fromBaseAmount(amt, 6);
  } catch { return "0"; }
}

// Fetch denom yang valid untuk withdrawal di elite-1
async function fetchWithdrawDenom(restUrl: string, address: string): Promise<string | null> {
  try {
    const res = await fetch(
      `${restUrl}/cosmos/bank/v1beta1/balances/${address}`,
      { cache: "no-store" }
    );
    if (!res.ok) return null;
    const json = await res.json() as { balances?: Array<{ denom: string; amount: string }> };
    // Cari denom yang bukan native gas — kemungkinan bridged uinit
    const balances = json.balances ?? [];
    // Return semua balance untuk ditampilkan
    return JSON.stringify(balances);
  } catch { return null; }
}

type Props = { onClose?: () => void; compact?: boolean };
type Direction = "deposit" | "withdraw";

export function OpBridgePanel({ onClose, compact = false }: Props) {
  const { isConnected, connect, initiaAddress, requestTxBlock } = useWallet();
  const [direction, setDirection] = useState<Direction>("deposit");
  const [amount, setAmount] = useState("1");
  const [pending, setPending] = useState(false);
  const [lastTxHash, setLastTxHash] = useState<string | null>(null);
  const [lastChain, setLastChain] = useState<Direction | null>(null);
  const [log, setLog] = useState<string[]>([
    `> op-bridge ready · bridge_id=${OP_BRIDGE_ID}`,
  ]);

  // Balances
  const [eliteBalance, setEliteBalance] = useState<string | null>(null);
  const [initBalance, setInitBalance] = useState<string | null>(null);
  const [loadingBal, setLoadingBal] = useState(false);

  const append = (line: string) => setLog((l) => [...l.slice(-40), line]);

  const REST_URL = (import.meta.env.VITE_REST_URL ?? "http://localhost:1317") as string;

  async function refreshBalances() {
    if (!initiaAddress) return;
    setLoadingBal(true);
    const [elite, init] = await Promise.all([
      readNativeBalance(initiaAddress).catch(() => "0"),
      fetchInitBalance(initiaAddress).catch(() => "0"),
    ]);
    setEliteBalance(elite);
    setInitBalance(init);
    setLoadingBal(false);
  }

  useEffect(() => {
    if (isConnected && initiaAddress) refreshBalances();
  }, [isConnected, initiaAddress]);

  const handleDeposit = async () => {
    if (!isConnected || !initiaAddress) { connect(); return; }
    const trimmed = amount.trim();
    if (!trimmed || Number(trimmed) <= 0) { append("> err: enter amount > 0"); return; }

    setPending(true);
    setLastTxHash(null);
    try {
      const micro = toMicroAmount(trimmed);
      const toHex = bech32ToHexLower(initiaAddress);
      append(`> deposit · ${trimmed} INIT → ${NATIVE_SYMBOL} on elite-1`);
      const msg = buildInitiateTokenDepositMsg(initiaAddress, toHex, micro);
      append(`> sign + broadcast on ${BRIDGE_SRC_CHAIN_ID}…`);
      const result = (await requestTxBlock({
        chainId: BRIDGE_SRC_CHAIN_ID,
        messages: [msg],
      })) as { transactionHash?: string };
      const hash = result?.transactionHash ?? "";
      setLastTxHash(hash || null);
      setLastChain("deposit");
      append(`> ✓ submitted · ${hash.slice(0, 10)}…${hash.slice(-6)}`);
      append(`> executor mints ${NATIVE_SYMBOL} on elite-1 within ~30s`);
      setTimeout(refreshBalances, 35000);
    } catch (e) {
      append(`> err: ${(e as Error).message?.slice(0, 140)}`);
    } finally {
      setPending(false);
    }
  };

  const handleWithdraw = async () => {
    if (!isConnected || !initiaAddress) { connect(); return; }
    const trimmed = amount.trim();
    if (!trimmed || Number(trimmed) <= 0) { append("> err: enter amount > 0"); return; }
  
    setPending(true);
    setLastTxHash(null);
  
    try {
      // Fetch actual balances untuk dapat denom yang valid
      const res = await fetch(
        `${REST_URL}/cosmos/bank/v1beta1/balances/${initiaAddress}`,
        { cache: "no-store" }
      );
      const json = await res.json() as { balances?: Array<{ denom: string; amount: string }> };
      const balances = json.balances ?? [];
      
      // Ambil denom pertama yang bukan "uinit" — itu native token rollup
      const nativeBal = balances.find(b => b.denom !== "uinit");
      const withdrawDenom = nativeBal?.denom ?? "ELT";
      
      const baseAmount = toBaseAmount(trimmed, NATIVE_DECIMALS);
      append(`> withdraw · ${trimmed} (denom: ${withdrawDenom}) → INIT on initiation-2`);
      append(`> sign + broadcast on ${ELITE_CHAIN_ID}…`);
  
      const result = (await requestTxBlock({
        chainId: ELITE_CHAIN_ID,
        messages: [{
          typeUrl: "/opinit.opchild.v1.MsgInitiateTokenWithdrawal",
          value: {
            sender: initiaAddress,
            to: initiaAddress,
            amount: { denom: withdrawDenom, amount: baseAmount },
          },
        }],
      })) as { transactionHash?: string };
  
      const hash = result?.transactionHash ?? "";
      setLastTxHash(hash || null);
      setLastChain("withdraw");
      append(`> ✓ submitted · ${hash.slice(0, 10)}…${hash.slice(-6)}`);
      append(`> funds on initiation-2 after finalization (~1h testnet)`);
      setTimeout(refreshBalances, 5000);
    } catch (e) {
      append(`> err: ${(e as Error).message?.slice(0, 140)}`);
    } finally {
      setPending(false);
    }
  };

  const isDeposit = direction === "deposit";

  return (
    <div className={compact ? "panel p-5" : "panel p-6"}>
      <div className="flex items-center justify-between">
        <SectionLabel index="op.bridge" title={isDeposit ? "initiation-2 → elite-1" : "elite-1 → initiation-2"} />
        {onClose && (
          <button onClick={onClose} className="text-[10px] uppercase tracking-[0.3em] text-muted-foreground hover:text-foreground">
            ✕ close
          </button>
        )}
      </div>

      {/* Direction toggle */}
      <div className="mt-4 flex gap-1 panel-flat p-1">
        <button
          onClick={() => { setDirection("deposit"); setLastTxHash(null); }}
          className={`flex-1 px-3 py-2 text-[10px] uppercase tracking-[0.25em] transition-colors duration-150 ${
            isDeposit ? "bg-foreground text-background" : "text-muted-foreground hover:text-foreground"
          }`}
        >▼ deposit</button>
        <button
          onClick={() => { setDirection("withdraw"); setLastTxHash(null); }}
          className={`flex-1 px-3 py-2 text-[10px] uppercase tracking-[0.25em] transition-colors duration-150 ${
            !isDeposit ? "bg-foreground text-background" : "text-muted-foreground hover:text-foreground"
          }`}
        >▲ withdraw</button>
      </div>

      {/* Balance display */}
      {isConnected && (
        <div className="mt-4 panel-flat p-3 space-y-1.5 text-[11px] font-mono">
          <div className="flex justify-between">
            <span className="text-muted-foreground">elite-1 balance</span>
            <span>{loadingBal ? "…" : eliteBalance !== null ? `${eliteBalance} ${NATIVE_SYMBOL}` : "—"}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-muted-foreground">initiation-2 balance</span>
            <span>{loadingBal ? "…" : initBalance !== null ? `${initBalance} INIT` : "—"}</span>
          </div>
          <button
            onClick={refreshBalances}
            disabled={loadingBal}
            className="text-[10px] uppercase tracking-[0.2em] text-muted-foreground hover:text-foreground transition-colors"
          >
            {loadingBal ? "refreshing…" : "↻ refresh"}
          </button>
        </div>
      )}

      {/* Info */}
      <div className="mt-3 space-y-1.5 text-xs">
        <div className="flex justify-between">
          <span className="text-muted-foreground">from</span>
          <span>{isDeposit ? BRIDGE_SRC_CHAIN_ID : ELITE_CHAIN_ID}</span>
        </div>
        <div className="flex justify-between">
          <span className="text-muted-foreground">to</span>
          <span>{isDeposit ? ELITE_CHAIN_ID : BRIDGE_SRC_CHAIN_ID}</span>
        </div>
        <div className="flex justify-between">
          <span className="text-muted-foreground">token</span>
          <span>{isDeposit ? `INIT → ${NATIVE_SYMBOL}` : `${NATIVE_SYMBOL} → INIT`}</span>
        </div>
        {!isDeposit && (
          <div className="flex justify-between">
            <span className="text-muted-foreground">settlement</span>
            <span>~1h (finalization)</span>
          </div>
        )}
      </div>

      {/* Amount */}
      <div className="panel-inset p-3 mt-3">
        <div className="flex justify-between text-[10px] uppercase tracking-[0.3em] text-muted-foreground mb-1">
          <span>amount</span>
          {isDeposit
            ? initBalance && (
              <button onClick={() => setAmount(initBalance)} className="underline hover:opacity-70">
                max {initBalance} INIT
              </button>
            )
            : eliteBalance && (
              <button onClick={() => setAmount(eliteBalance)} className="underline hover:opacity-70">
                max {eliteBalance} {NATIVE_SYMBOL}
              </button>
            )
          }
        </div>
        <div className="flex items-center gap-3">
          <input
            value={amount}
            onChange={(e) => setAmount(e.target.value.replace(/[^\d.]/g, ""))}
            placeholder="0.0"
            disabled={pending}
            className="bg-transparent outline-none font-display text-3xl w-full placeholder:text-muted-foreground/40"
          />
          <span className="text-[10px] uppercase tracking-[0.25em] text-muted-foreground">
            {isDeposit ? "INIT" : NATIVE_SYMBOL}
          </span>
        </div>
      </div>

      <BrutalButton
        variant="invert"
        onClick={isDeposit ? handleDeposit : handleWithdraw}
        disabled={pending}
        className="w-full justify-center mt-4"
      >
        {pending ? "⧗ broadcasting…"
          : !isConnected ? "▶ connect to bridge"
          : isDeposit ? "▼ deposit to elite-1"
          : "▲ withdraw to initiation-2"}
      </BrutalButton>

      {/* TX link */}
      {lastTxHash && (
        <div className="mt-3 panel-flat p-3 font-mono text-[11px] flex items-center justify-between gap-2"
          style={{ animation: "sp-fade-in 200ms ease both" }}>
<span className="text-muted-foreground truncate">
  L1 tx · {lastTxHash.slice(0, 10)}…{lastTxHash.slice(-6)}
</span>

<a
  href={getL1ExplorerUrl(lastTxHash)}
  target="_blank"
  rel="noopener noreferrer"
  className="shrink-0 px-2 py-1 bg-foreground text-background text-[10px] uppercase tracking-[0.2em] hover-invert transition-colors"
>
  view ↗
</a>
        </div>
      )}

      {/* Log */}
      <div className="panel-inset p-3 mt-4 max-h-[160px] overflow-y-auto font-mono text-[11px] space-y-1">
        {log.map((line, i) => (
          <div key={i} className={
            line.startsWith("> err") ? "text-destructive"
            : line.includes("✓") ? "text-foreground"
            : "text-muted-foreground"
          }>{line}</div>
        ))}
      </div>

      <p className="text-[10px] text-muted-foreground mt-3 leading-relaxed">
        {isDeposit
          ? `// deposit uinit on ${BRIDGE_SRC_CHAIN_ID} · executor mints ${NATIVE_SYMBOL} on ${ELITE_CHAIN_ID}`
          : `// withdraw ${NATIVE_SYMBOL} on ${ELITE_CHAIN_ID} · arrives as INIT on ${BRIDGE_SRC_CHAIN_ID} after ~1h`}
      </p>
    </div>
  );
}