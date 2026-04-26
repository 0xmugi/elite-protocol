import { createFileRoute, Link } from "@tanstack/react-router";
import { useEffect, useState, useCallback } from "react";
import { SectionLabel, KeyValue, BrutalButton } from "../components/Primitives";
import { PageHeader } from "../components/PageHeader";
import { useWallet } from "../hooks/useWallet";
import { useBalances } from "../hooks/useBalances";
import {
  readMiniBankHistory,
  NATIVE_SYMBOL,
  type MiniBankEvent,
} from "../lib/minibank";
import {
  fetchBridgeDeposits,
  EXECUTOR_URL,
  OP_BRIDGE_ID,
  type BridgeDeposit,
} from "../lib/op-executor";
import { readChainBalance } from "../lib/chain-balance";

export const Route = createFileRoute("/portfolio")({
  head: () => ({
    meta: [
      { title: "ELITE // portfolio — positions & risk" },
      {
        name: "description",
        content:
          "Every position, every payment, every risk vector. No dashboards, just data.",
      },
      { property: "og:title", content: "ELITE // portfolio" },
      {
        property: "og:description",
        content: "Monitor positions, debt, and exposure on Initia.",
      },
    ],
  }),
  component: PortfolioPage,
});

// ─── Chain registry ───────────────────────────────────────────────────────────
interface ChainDef {
  id: string;
  label: string;
  tag: string;
  denom: string;
  symbol: string;
  decimals: number;
  color: string; // CSS color token name for accent
}

const CHAINS: ChainDef[] = [
  {
    id: "elite-1",
    label: "Elite",
    tag: "minievm",
    denom: "uelt",
    symbol: NATIVE_SYMBOL,
    decimals: 6,
    color: "foreground",
  },
  {
    id: "initiation-2",
    label: "Initia",
    tag: "l1",
    denom: "uinit",
    symbol: "INIT",
    decimals: 6,
    color: "foreground",
  },
  {
    id: "inertiation-13",
    label: "Inertia",
    tag: "move",
    denom: "uinrt",
    symbol: "INRT",
    decimals: 6,
    color: "foreground",
  },
  {
    id: "echelon-1",
    label: "Echelon",
    tag: "wasm",
    denom: "uechelon",
    symbol: "ECH",
    decimals: 6,
    color: "foreground",
  },
  {
    id: "evm-1",
    label: "Minievm",
    tag: "evm",
    denom: "umin",
    symbol: "MIN",
    decimals: 6,
    color: "foreground",
  },
  {
    id: "move-1",
    label: "Movevm",
    tag: "move",
    denom: "umove",
    symbol: "MOVE",
    decimals: 6,
    color: "foreground",
  },
  {
    id: "wasm-1",
    label: "Wasm",
    tag: "wasm",
    denom: "uwasm",
    symbol: "WASM",
    decimals: 6,
    color: "foreground",
  },
  {
    id: "strat-testnet-1",
    label: "Strat",
    tag: "evm",
    denom: "ustrat",
    symbol: "STRAT",
    decimals: 6,
    color: "foreground",
  },
];

// ─── ERC-20 extras on elite-1 ────────────────────────────────────────────────
const ETH_CONTRACT =
  (import.meta.env.VITE_MOCK_ETH_CONTRACT as string | undefined) ??
  "0x653C9927c24AD6Fc3E8794a4a9e3B901202b9413";
const USDC_CONTRACT =
  (import.meta.env.VITE_MOCK_USDC_CONTRACT as string | undefined) ??
  "0x652De0008E725B787a88b1Ff9441d57fF430b32b";

// ─── Styles ───────────────────────────────────────────────────────────────────
const PAGE_STYLES = `
  @keyframes pf-fade-up {
    from { opacity: 0; transform: translateY(14px); }
    to   { opacity: 1; transform: translateY(0); }
  }
  @keyframes pf-fade-in {
    from { opacity: 0; }
    to   { opacity: 1; }
  }
  @keyframes pf-slide-right {
    from { opacity: 0; transform: translateX(-10px); }
    to   { opacity: 1; transform: translateX(0); }
  }
  @keyframes pf-pulse-dot {
    0%, 100% { opacity: 1; }
    50%       { opacity: 0.2; }
  }
  @keyframes pf-blink {
    0%, 100% { opacity: 1; }
    50%       { opacity: 0; }
  }
  @keyframes pf-spin {
    to { transform: rotate(360deg); }
  }

  .pf-enter { animation: pf-fade-up 360ms cubic-bezier(0.22,1,0.36,1) both; }
  .pf-s1    { animation: pf-fade-up 360ms 60ms  cubic-bezier(0.22,1,0.36,1) both; }
  .pf-s2    { animation: pf-fade-up 360ms 120ms cubic-bezier(0.22,1,0.36,1) both; }
  .pf-s3    { animation: pf-fade-up 360ms 180ms cubic-bezier(0.22,1,0.36,1) both; }
  .pf-s4    { animation: pf-fade-up 360ms 240ms cubic-bezier(0.22,1,0.36,1) both; }
  .pf-s5    { animation: pf-fade-up 360ms 300ms cubic-bezier(0.22,1,0.36,1) both; }

  .pf-row-enter { animation: pf-slide-right 220ms cubic-bezier(0.22,1,0.36,1) both; }

  .pf-live-dot {
    display: inline-block;
    width: 6px; height: 6px;
    border-radius: 50%;
    background: currentColor;
    animation: pf-pulse-dot 1.8s ease-in-out infinite;
  }

  .pf-token-row {
    transition: background 150ms ease;
  }
  .pf-token-row:hover {
    background: color-mix(in srgb, currentColor 4%, transparent);
  }

  .pf-exposure-bar-wrap {
    position: relative;
    height: 2px;
    background: color-mix(in srgb, currentColor 12%, transparent);
    overflow: hidden;
  }
  .pf-exposure-fill {
    position: absolute;
    inset-block: 0;
    left: 0;
    transition: width 900ms cubic-bezier(0.22,1,0.36,1);
  }

  .pf-chain-card {
    transition: box-shadow 200ms ease, transform 200ms ease;
  }
  .pf-chain-card:hover {
    transform: translateY(-1px);
  }

  .pf-chain-header {
    cursor: pointer;
    user-select: none;
    transition: background 150ms ease;
  }
  .pf-chain-header:hover {
    background: color-mix(in srgb, currentColor 3%, transparent);
  }

  .pf-chevron {
    transition: transform 220ms cubic-bezier(0.22,1,0.36,1);
    display: inline-block;
  }
  .pf-chevron.open { transform: rotate(90deg); }

  .pf-scroll-area {
    scrollbar-width: thin;
    scrollbar-color: color-mix(in srgb, currentColor 20%, transparent) transparent;
  }
  .pf-scroll-area::-webkit-scrollbar { width: 3px; }
  .pf-scroll-area::-webkit-scrollbar-track { background: transparent; }
  .pf-scroll-area::-webkit-scrollbar-thumb {
    background: color-mix(in srgb, currentColor 20%, transparent);
    border-radius: 2px;
  }

  .pf-faucet-btn {
    position: relative;
    overflow: hidden;
    transition: color 150ms ease;
  }
  .pf-faucet-btn::before {
    content: '';
    position: absolute;
    inset: 0;
    background: currentColor;
    opacity: 0;
    transition: opacity 150ms ease;
  }
  .pf-faucet-btn:hover::before { opacity: 0.06; }

  .pf-tag {
    display: inline-block;
    padding: 1px 6px;
    border: 1px solid currentColor;
    opacity: 0.4;
    border-radius: 2px;
    font-size: 9px;
    letter-spacing: 0.2em;
    text-transform: uppercase;
    line-height: 1.6;
  }

  .pf-status-dot {
    width: 5px; height: 5px;
    border-radius: 50%;
    display: inline-block;
    flex-shrink: 0;
  }
  .pf-status-dot.active { background: currentColor; animation: pf-pulse-dot 2s ease-in-out infinite; }
  .pf-status-dot.zero   { background: currentColor; opacity: 0.2; }
  .pf-status-dot.loading {
    border: 1.5px solid currentColor;
    background: transparent;
    animation: pf-spin 0.8s linear infinite;
  }

  .pf-summary-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(140px, 1fr));
    gap: 12px;
  }
`;

let stylesInjected = false;
function injectStyles() {
  if (stylesInjected || typeof document === "undefined") return;
  const el = document.createElement("style");
  el.textContent = PAGE_STYLES;
  document.head.appendChild(el);
  stylesInjected = true;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────
function formatNum(v: string | null, decimals = 4) {
  if (v === null) return "…";
  const n = Number(v);
  if (isNaN(n)) return "—";
  return n.toFixed(decimals);
}

function useERC20Balance(contract: string, address: string | null) {
  const [balance, setBalance] = useState<string | null>(null);
  useEffect(() => {
    if (!address) { setBalance(null); return; }
    let cancelled = false;
    const load = async () => {
      try {
        const rpc = (import.meta.env.VITE_JSON_RPC_URL as string | undefined) ?? "";
        const data = "0x70a08231" + address.replace("0x", "").padStart(64, "0");
        const resp = await fetch(rpc, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ jsonrpc: "2.0", id: 1, method: "eth_call", params: [{ to: contract, data }, "latest"] }),
        });
        const json = await resp.json();
        if (cancelled) return;
        const raw = json.result as string;
        if (!raw || raw === "0x") { setBalance("0.000000"); return; }
        const wei = BigInt(raw);
        setBalance((Number(wei) / 1e18).toFixed(6));
      } catch {
        if (!cancelled) setBalance(null);
      }
    };
    load();
    const id = setInterval(load, 20_000);
    return () => { cancelled = true; clearInterval(id); };
  }, [contract, address]);
  return balance;
}

// ─── Per-chain balance hook ───────────────────────────────────────────────────
type ChainStatus = "idle" | "loading" | "ok" | "error";

interface ChainState {
  balance: string | null;
  status: ChainStatus;
}

function useAllChainBalances(
  chains: ChainDef[],
  initiaAddress: string | null
): Record<string, ChainState> {
  const [states, setStates] = useState<Record<string, ChainState>>(() =>
    Object.fromEntries(chains.map((c) => [c.id, { balance: null, status: "idle" as ChainStatus }]))
  );

  const fetchAll = useCallback(async () => {
    if (!initiaAddress) {
      setStates(Object.fromEntries(chains.map((c) => [c.id, { balance: null, status: "idle" as ChainStatus }])));
      return;
    }
    // Mark all loading
    setStates((prev) =>
      Object.fromEntries(
        chains.map((c) => [c.id, { balance: prev[c.id]?.balance ?? null, status: "loading" as ChainStatus }])
      )
    );

    await Promise.all(
      chains.map(async (chain) => {
        try {
          const balance = await readChainBalance({
            chainId: chain.id,
            denom: chain.denom,
            decimals: chain.decimals,
            initiaAddress,
          });
          setStates((prev) => ({
            ...prev,
            [chain.id]: { balance, status: "ok" },
          }));
        } catch {
          setStates((prev) => ({
            ...prev,
            [chain.id]: { balance: prev[chain.id]?.balance ?? null, status: "error" },
          }));
        }
      })
    );
  }, [initiaAddress, chains]);

  useEffect(() => {
    fetchAll();
    const id = setInterval(fetchAll, 30_000);
    return () => clearInterval(id);
  }, [fetchAll]);

  return states;
}

// ─── Chain Card ───────────────────────────────────────────────────────────────
function ChainCard({
  chain,
  state,
  extraRows,
  index,
}: {
  chain: ChainDef;
  state: ChainState;
  extraRows?: { symbol: string; label: string; val: string | null }[];
  index: number;
}) {
  const [open, setOpen] = useState(false);

  const balNum = Number(state.balance ?? 0);
  const hasBalance = balNum > 0;

  const dotClass =
    state.status === "loading"
      ? "loading"
      : hasBalance
      ? "active"
      : "zero";

  return (
    <div
      className="pf-chain-card panel overflow-hidden"
      style={{ animation: `pf-fade-in 300ms ${60 + index * 50}ms both` }}
    >
      {/* Header (always visible) */}
      <div
        className="pf-chain-header grid items-center gap-3 px-4 py-3"
        style={{ gridTemplateColumns: "auto 1fr auto auto" }}
        onClick={() => setOpen((v) => !v)}
      >
        <span className={`pf-status-dot ${dotClass}`} />

        <div className="min-w-0">
          <div className="flex items-center gap-2">
            <span className="text-xs font-mono uppercase tracking-[0.15em]">
              {chain.label}
            </span>
            <span className="pf-tag">{chain.tag}</span>
          </div>
          <div className="text-[10px] text-muted-foreground font-mono mt-0.5 truncate">
            {chain.id}
          </div>
        </div>

        <div className="text-right font-mono text-sm tabular-nums">
          {state.status === "loading" && state.balance === null
            ? "…"
            : hasBalance
            ? balNum.toFixed(4)
            : "0.0000"}
          <span className="text-[10px] text-muted-foreground ml-1.5">
            {chain.symbol}
          </span>
        </div>

        <span
          className={`pf-chevron ${open ? "open" : ""} text-muted-foreground text-[10px]`}
        >
          ▶
        </span>
      </div>

      {/* Expanded rows */}
      {open && (
        <div className="border-t border-current/8 divide-y divide-current/5">
          {/* Native balance detail */}
          <div className="px-4 py-3 grid grid-cols-[1fr_auto] gap-3 items-center">
            <div>
              <div className="text-[10px] text-muted-foreground font-mono">
                native · {chain.denom}
              </div>
              <div className="pf-exposure-bar-wrap mt-2 w-24">
                <div
                  className="pf-exposure-fill bg-foreground"
                  style={{ width: hasBalance ? "100%" : "0%" }}
                />
              </div>
            </div>
            <div className="font-mono text-xs tabular-nums text-right">
              {state.balance !== null ? Number(state.balance).toFixed(6) : "—"}
            </div>
          </div>

          {/* Extra ERC-20 rows (only elite-1) */}
          {extraRows?.map((row) => (
            <div
              key={row.label}
              className="px-4 py-3 grid grid-cols-[1fr_auto] gap-3 items-center"
            >
              <div className="text-[10px] text-muted-foreground font-mono">
                {row.label}
              </div>
              <div className="font-mono text-xs tabular-nums text-right">
                {row.val !== null ? Number(row.val).toFixed(6) : "—"}{" "}
                <span className="text-muted-foreground">{row.symbol}</span>
              </div>
            </div>
          ))}

          {/* Chain info footer */}
          <div className="px-4 py-2 text-[9px] font-mono text-muted-foreground/50 flex justify-between">
            <span>{chain.id}</span>
            <span>decimals={chain.decimals}</span>
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Main Component ───────────────────────────────────────────────────────────
function PortfolioPage() {
  injectStyles();
  useEffect(() => { window.scrollTo({ top: 0, behavior: "instant" }); }, []);

  const { isConnected, short, connect, initiaAddress, address, username } = useWallet();
  const identity = username ? `@${username}` : short;
  const { native, vault, error } = useBalances();

  const JSON_RPC_URL = (import.meta.env.VITE_JSON_RPC_URL ?? "") as string;
  const explorerTxUrl = (hash: string) =>
    `${JSON_RPC_URL.replace(/\/$/, "")}/tx/${hash}`;

  // History
  const [history, setHistory] = useState<MiniBankEvent[] | null>(null);
  const [histErr, setHistErr] = useState<string | null>(null);
  const [histLoading, setHistLoading] = useState(false);

  // Bridge
  const [bridgeDeposits, setBridgeDeposits] = useState<BridgeDeposit[] | null>(null);
  const [bridgeErr, setBridgeErr] = useState<string | null>(null);
  const [bridgeConfigured] = useState(Boolean(EXECUTOR_URL));

  // ERC-20
  const ethBalance  = useERC20Balance(ETH_CONTRACT,  address ?? null);
  const usdcBalance = useERC20Balance(USDC_CONTRACT, address ?? null);

  // All chain balances
  const chainStates = useAllChainBalances(CHAINS, initiaAddress ?? null);

  // Summary totals
  const eliteNative = Number(native ?? 0);
  const eliteVault  = Number(vault  ?? 0);
  const chainsTotal = CHAINS.reduce((sum, c) => {
    const b = Number(chainStates[c.id]?.balance ?? 0);
    return sum + (isNaN(b) ? 0 : b);
  }, 0);

  const activeChains = CHAINS.filter(
    (c) => Number(chainStates[c.id]?.balance ?? 0) > 0
  ).length;

  // History effect
  useEffect(() => {
    if (!initiaAddress) { setHistory(null); return; }
    let cancelled = false;
    const load = async () => {
      setHistLoading(true);
      try {
        const events = await readMiniBankHistory(initiaAddress);
        if (!cancelled) { setHistory(events); setHistErr(null); }
      } catch (e) {
        if (!cancelled) setHistErr((e as Error).message);
      } finally {
        if (!cancelled) setHistLoading(false);
      }
    };
    load();
    const id = setInterval(load, 30_000);
    return () => { cancelled = true; clearInterval(id); };
  }, [initiaAddress]);

  // Bridge effect
  useEffect(() => {
    if (!initiaAddress || !EXECUTOR_URL) { setBridgeDeposits(null); return; }
    let cancelled = false;
    const load = async () => {
      const { deposits, error } = await fetchBridgeDeposits(initiaAddress);
      if (!cancelled) { setBridgeDeposits(deposits); setBridgeErr(error); }
    };
    load();
    const id = setInterval(load, 15_000);
    return () => { cancelled = true; clearInterval(id); };
  }, [initiaAddress]);

  return (
    <div className="space-y-12">

      {/* ── Header ── */}
      <div className="pf-enter">
        <PageHeader
          module="module.03"
          title="/portfolio"
          bootLine={
            isConnected
              ? `boot://portfolio — ${identity} · multi-chain`
              : "boot://portfolio — wallet not connected"
          }
          description="// all positions across initia ecosystem. native + l2 rollups."
          aside={
            isConnected ? (
              <div className="pf-summary-grid">
                <div className="panel p-4">
                  <KeyValue k={`elite-1 ${NATIVE_SYMBOL}`} v={(eliteNative + eliteVault).toFixed(4)} big />
                </div>
                <div className="panel-flat p-4">
                  <KeyValue k="wallet" v={formatNum(native)} big />
                </div>
                <div className="panel-flat p-4">
                  <KeyValue k="vault" v={formatNum(vault)} />
                </div>
                <div className="panel-flat p-4">
                  <KeyValue k="active chains" v={String(activeChains)} />
                </div>
                <div className="panel-flat p-4">
                  <KeyValue k="tx count" v={history ? String(history.length) : "—"} />
                </div>
              </div>
            ) : undefined
          }
        />
      </div>

      {/* ── Multi-chain Balances ── */}
      <section className="pf-s1">
        <div className="flex items-end justify-between mb-3">
          <SectionLabel index="03.A" title="chain balances" />
          {isConnected && (
            <span className="text-[10px] text-muted-foreground flex items-center gap-1.5 font-mono">
              <span className="pf-live-dot" />
              {CHAINS.length} chains · refreshes 30s
            </span>
          )}
        </div>

        {!isConnected ? (
          <div className="panel p-6 font-mono text-xs text-muted-foreground space-y-2">
            <div>{"> balances = null — connect wallet to load"}</div>
            <div className="pt-2">
              <BrutalButton variant="invert" onClick={connect}>▶ connect wallet</BrutalButton>
            </div>
          </div>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3">
            {CHAINS.map((chain, i) => (
              <ChainCard
                key={chain.id}
                chain={chain}
                state={chainStates[chain.id] ?? { balance: null, status: "idle" }}
                index={i}
                extraRows={
                  chain.id === "elite-1"
                    ? [
                        { symbol: "ETH", label: "eth (erc-20)", val: ethBalance },
                        { symbol: "USDC", label: "usdc (erc-20)", val: usdcBalance },
                        { symbol: NATIVE_SYMBOL, label: "vault (minibank)", val: vault },
                      ]
                    : undefined
                }
              />
            ))}
          </div>
        )}
      </section>

      {/* ── Exposure + History ── */}
      <section className="pf-s2 grid grid-cols-12 gap-4">

        {/* Exposure across chains */}
        <div className="col-span-12 lg:col-span-7 panel p-6">
          <SectionLabel index="03.B" title="exposure · all chains" />

          {isConnected ? (
            <div className="mt-5 space-y-3">
              {CHAINS.map((chain, i) => {
                const val = Number(chainStates[chain.id]?.balance ?? 0);
                const pct = chainsTotal > 0 ? (val / chainsTotal) * 100 : 0;
                return (
                  <div
                    key={chain.id}
                    className="space-y-1"
                    style={{ animation: `pf-fade-in 300ms ${100 + i * 60}ms both` }}
                  >
                    <div className="flex justify-between text-[11px] font-mono">
                      <span className="text-muted-foreground">
                        {chain.label}
                        <span className="ml-1.5 opacity-40 text-[9px]">{chain.symbol}</span>
                      </span>
                      <span>{pct.toFixed(2)}%</span>
                    </div>
                    <div className="pf-exposure-bar-wrap">
                      <div
                        className="pf-exposure-fill bg-foreground"
                        style={{ width: `${Math.max(pct, 0.3)}%` }}
                      />
                    </div>
                  </div>
                );
              })}

              {/* ERC-20 extras */}
              {[
                { label: "eth (evm)", val: ethBalance, sym: "ETH" },
                { label: "usdc (evm)", val: usdcBalance, sym: "USDC" },
              ].map(({ label, val, sym }) => {
                const n = Number(val ?? 0);
                const pct = chainsTotal > 0 ? (n / (chainsTotal + n)) * 100 : 0;
                return (
                  <div key={label} className="space-y-1">
                    <div className="flex justify-between text-[11px] font-mono">
                      <span className="text-muted-foreground">
                        {label}
                        <span className="ml-1.5 opacity-40 text-[9px]">{sym}</span>
                      </span>
                      <span>{pct.toFixed(2)}%</span>
                    </div>
                    <div className="pf-exposure-bar-wrap">
                      <div
                        className="pf-exposure-fill bg-foreground"
                        style={{ width: `${Math.max(pct, 0.3)}%` }}
                      />
                    </div>
                  </div>
                );
              })}

              <div className="pt-4 font-mono text-[10px] text-muted-foreground space-y-1 border-t border-current/8">
                <div>{`> chains polled: ${CHAINS.length}`}</div>
                <div>{`> active: ${activeChains}`}</div>
                <div>{`> elite-1: ${(eliteNative + eliteVault).toFixed(6)} ${NATIVE_SYMBOL} (wallet + vault)`}</div>
                {error && <div className="text-destructive">{`> err: ${error.slice(0, 80)}`}</div>}
              </div>
            </div>
          ) : (
            <div className="py-8 font-mono text-xs text-muted-foreground space-y-1">
              <div>{"> exposure.compute() = null"}</div>
              <div>{"> connect wallet to map positions"}</div>
            </div>
          )}
        </div>

        {/* History */}
        <div className="col-span-12 lg:col-span-5 panel-inset p-6">
          <div className="flex items-center justify-between">
            <SectionLabel index="03.C" title="history · elite-1" />
            {isConnected && histLoading && (
              <span className="text-[10px] text-muted-foreground flex items-center gap-1.5">
                <span className="pf-live-dot" /> scanning
              </span>
            )}
          </div>

          <div className="pf-scroll-area font-mono text-xs py-4 space-y-1 max-h-[280px] overflow-y-auto">
            {!isConnected && (
              <div className="text-muted-foreground space-y-1">
                <div>{"> tx.history = []"}</div>
                <div>{"> connect to load events"}</div>
              </div>
            )}
            {isConnected && histErr && (
              <div className="text-destructive">{`> err: ${histErr.slice(0, 80)}`}</div>
            )}
            {isConnected && !histLoading && history?.length === 0 && (
              <div className="space-y-1 text-muted-foreground">
                <div>{"> no minibank tx in last 10k blocks"}</div>
                <div className="text-muted-foreground/50">{"> only deposit/withdraw shown"}</div>
              </div>
            )}
            {history?.map((e, i) => (
              <div
                key={`${e.txHash}-${e.kind}`}
                className="pf-row-enter grid grid-cols-[auto_1fr_auto] gap-2 items-baseline py-0.5"
                style={{ animationDelay: `${i * 30}ms` }}
              >
                <span className={e.kind === "deposit" ? "text-foreground" : "text-muted-foreground"}>
                  {e.kind === "deposit" ? "▲" : "▼"}
                </span>
                <span className="truncate">
                  <span className="text-muted-foreground">{e.kind} </span>
                  {Number(e.amount).toFixed(4)} {NATIVE_SYMBOL}
                </span>
                <a
                  href={explorerTxUrl(e.txHash)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="text-muted-foreground/60 hover:text-foreground transition-colors"
                  title={e.txHash}
                >
                  blk {e.blockNumber.toString()} ↗
                </a>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* ── Bridge Deposits ── */}
      <section className="pf-s3">
        <SectionLabel index="03.D" title="bridge.deposits" />
        <div className="panel-inset p-6 font-mono text-xs pf-scroll-area max-h-[280px] overflow-y-auto">
          {!isConnected && (
            <div className="space-y-1 text-muted-foreground">
              <div>{"> connect a wallet to poll executor"}</div>
            </div>
          )}
          {isConnected && !bridgeConfigured && (
            <div className="space-y-1 text-muted-foreground">
              <div>{"> VITE_EXECUTOR_URL is unset"}</div>
              <div className="text-muted-foreground/50">{`> bridge_id=${OP_BRIDGE_ID}`}</div>
            </div>
          )}
          {isConnected && bridgeConfigured && bridgeErr && (
            <div className="text-destructive">{`> executor.err: ${bridgeErr.slice(0, 100)}`}</div>
          )}
          {isConnected && bridgeConfigured && bridgeDeposits?.length === 0 && !bridgeErr && (
            <div className="space-y-1 text-muted-foreground">
              <div>{`> no deposits on bridge ${OP_BRIDGE_ID}`}</div>
              <div className="text-muted-foreground/50">{"> initiate from /swap → op-bridge"}</div>
            </div>
          )}
          <div className="space-y-1">
            {bridgeDeposits?.map((d, i) => {
              const human = (Number(d.amount) / 1e6).toFixed(6);
              return (
                <div
                  key={`${d.sequence}-${d.txHash ?? ""}`}
                  className="pf-row-enter grid grid-cols-[auto_1fr_auto] gap-2 items-baseline py-0.5"
                  style={{ animationDelay: `${i * 30}ms` }}
                >
                  <span className={d.finalized ? "text-foreground" : "text-muted-foreground/50"}>
                    {d.finalized ? "✓" : "⧗"}
                  </span>
                  <span>
                    seq#{d.sequence} · {human} {d.denom.replace(/^u/, "").toUpperCase()} → {NATIVE_SYMBOL}
                  </span>
                  <span className="text-muted-foreground/60" title={d.txHash ?? ""}>
                    {d.l2Height ? `l2 ${d.l2Height}` : "pending"}
                  </span>
                </div>
              );
            })}
          </div>
        </div>
      </section>

      {/* ── Quick actions ── */}
      {isConnected && (
        <section className="pf-s4">
          <div className="panel-flat p-5 flex items-center justify-between gap-6 flex-wrap">
            <div className="space-y-1">
              <div className="text-[10px] uppercase tracking-[0.3em] text-muted-foreground">actions</div>
              <p className="text-xs text-muted-foreground leading-relaxed">
                // need testnet tokens? claim ETH and USDC from the faucet.
              </p>
            </div>
            <div className="flex items-center gap-3 flex-wrap shrink-0">
              <Link to="/faucet">
                <button className="pf-faucet-btn px-3 py-1.5 text-[10px] uppercase tracking-[0.25em]
                                   border border-current/30 hover:border-current/60 transition-colors">
                  ◎ faucet
                </button>
              </Link>
              <Link to="/swap">
                <button className="pf-faucet-btn px-3 py-1.5 text-[10px] uppercase tracking-[0.25em]
                                   border border-current/30 hover:border-current/60 transition-colors">
                  ↻ swap
                </button>
              </Link>
              <Link to="/savings">
                <BrutalButton variant="invert">▶ savings</BrutalButton>
              </Link>
            </div>
          </div>
        </section>
      )}

    </div>
  );
}