import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useState, useRef } from "react";
import { SectionLabel, BrutalButton } from "../components/Primitives";
import { PageHeader } from "../components/PageHeader";
import { OpBridgePanel } from "../components/OpBridgePanel";
import { EliteSwapPanel } from "../components/Eliteswappanel";
import { ChainTokenSelector } from "../components/ChainTokenSelector";
import { useWallet } from "../hooks/useWallet";
import { useAutoConnectPrompt } from "../hooks/useAutoConnectPrompt";
import { useChainBalance } from "../hooks/useChainBalance";
import { useTokenPrice } from "../hooks/useTokenPrice";
import {
  SWAP_CHAINS,
  getSkipQuote,
  computeRate,
  fromBaseUnits,
  type SkipRoute,
  type ChainOption,
} from "../lib/skip-swap";
import {
  executeSkipSwap,
  executeOpWithdraw,
  type SkipTxRef,
} from "../lib/skip-execute";
import { formatUsd } from "../lib/prices";
import { getTxExplorerUrl } from "../lib/explorer";
import {
  lookupAddressByUsername,
  lookupUsernameByAddress,
  displayRecipient,
} from "../lib/initia-username";

export const Route = createFileRoute("/swap")({
  head: () => ({
    meta: [
      { title: "ELITE // swap — route across markets" },
      { name: "description", content: "Local AMM on elite-1 + cross-chain via Skip." },
      { property: "og:title", content: "ELITE // swap" },
      { property: "og:description", content: "Stylized DEX terminal on Initia." },
    ],
  }),
  component: SwapPage,
});

const ELITE_CHAIN_ID = "elite-1";
type SwapMode = "local" | "crosschain";

// ─── Styles ───────────────────────────────────────────────────────────────────

const PAGE_STYLES = `
  @keyframes sp-fade-up {
    from { opacity: 0; transform: translateY(12px); }
    to   { opacity: 1; transform: translateY(0); }
  }
  @keyframes sp-fade-in {
    from { opacity: 0; }
    to   { opacity: 1; }
  }
  @keyframes sp-slide-right {
    from { opacity: 0; transform: translateX(-8px); }
    to   { opacity: 1; transform: translateX(0); }
  }
  @keyframes sp-slide-left {
    from { opacity: 0; transform: translateX(8px); }
    to   { opacity: 1; transform: translateX(0); }
  }
  .sp-page-enter { animation: sp-fade-up 320ms cubic-bezier(0.22,1,0.36,1) both; }
  .sp-stagger-1  { animation: sp-fade-up 320ms 40ms cubic-bezier(0.22,1,0.36,1) both; }
  .sp-tab-local      { animation: sp-slide-right 240ms cubic-bezier(0.22,1,0.36,1) both; }
  .sp-tab-crosschain { animation: sp-slide-left  240ms cubic-bezier(0.22,1,0.36,1) both; }
  .sp-mode-btn { position: relative; transition: color 200ms ease; }
  .sp-mode-btn::after {
    content: ''; position: absolute;
    bottom: -1px; left: 0; right: 0;
    height: 1px; background: currentColor;
    transform: scaleX(0);
    transition: transform 220ms cubic-bezier(0.22,1,0.36,1);
  }
  .sp-mode-btn.active::after { transform: scaleX(1); }
  .sp-out-value { transition: opacity 140ms ease, color 200ms ease; }
  .sp-quoting   { animation: sp-pulse 1s ease-in-out infinite; }
  @keyframes sp-pulse {
    0%, 100% { opacity: 1; }
    50%       { opacity: 0.35; }
  }
  .sp-flip-btn {
    transition: transform 200ms cubic-bezier(0.22,1,0.36,1), background 150ms ease;
  }
  .sp-flip-btn:hover:not(:disabled) { transform: rotate(180deg); }
  .sp-flip-btn:active:not(:disabled) { transform: rotate(180deg) scale(0.9); }
  .sp-info-row { transition: opacity 200ms ease; }
  .sp-input-panel { transition: box-shadow 200ms ease; }
  .sp-input-panel:focus-within { box-shadow: 0 0 0 1px currentColor; }
  .sp-bal-btn { transition: opacity 150ms ease; }
  .sp-bal-btn:hover { opacity: 0.7; }
  @keyframes sp-log-in {
    from { opacity: 0; transform: translateX(-6px); }
    to   { opacity: 1; transform: translateX(0); }
  }
  .sp-log-line { animation: sp-log-in 160ms ease both; }
  .sp-route-trace { transition: opacity 250ms ease; }
  .sp-status-enter { animation: sp-fade-up 220ms cubic-bezier(0.22,1,0.36,1) both; }
`;

let pageStylesInjected = false;
function injectPageStyles() {
  if (pageStylesInjected || typeof document === "undefined") return;
  const el = document.createElement("style");
  el.textContent = PAGE_STYLES;
  document.head.appendChild(el);
  pageStylesInjected = true;
}

// ─── Route classification ─────────────────────────────────────────────────────

function isOpWithdrawal(from: ChainOption, to: ChainOption): boolean {
  return from.chainId === "inertiation-13" && to.chainId === "initiation-2";
}

// ─── helpers ─────────────────────────────────────────────────────────────────

function swapStatusBadge(
  executing: boolean,
  execErr: string | null,
  execLog: string[],
): { label: string; cls: string } {
  if (executing) return { label: "⧗ broadcasting", cls: "sp-quoting" };
  if (execErr)   return { label: "✕ failed",       cls: "text-destructive" };
  if (execLog.some((l) => l.includes("complete ✓") || l.includes("withdrawal tx ✓") || l.includes("confirmed")))
    return { label: "✓ confirmed", cls: "text-foreground" };
  if (execLog.some((l) => l.includes("relay in progress") || l.includes("track via explorer")))
    return { label: "⧗ pending relay", cls: "sp-quoting" };
  return { label: "⧗ broadcasting", cls: "sp-quoting" };
}

// ─── Component ───────────────────────────────────────────────────────────────

function SwapPage() {
  injectPageStyles();

  useEffect(() => { window.scrollTo({ top: 0, behavior: "instant" }); }, []);

  const { isConnected, connect, initiaAddress, username, requestTxBlock } = useWallet();
  useAutoConnectPrompt(true);

  const [swapMode, setSwapMode] = useState<SwapMode>("local");
  const handleSetMode = (mode: SwapMode) => { if (mode !== swapMode) setSwapMode(mode); };

  const [from, setFrom] = useState<ChainOption>(SWAP_CHAINS[0]);
  const [to,   setTo]   = useState<ChainOption>(SWAP_CHAINS[1]);
  const [amt,  setAmt]  = useState("");

  const [balanceKey, setBalanceKey] = useState(0);
  const fromBalance = useChainBalance(from, balanceKey);
  const toBalance   = useChainBalance(to,   balanceKey);
  const fromPrice   = useTokenPrice(from.coingeckoId);
  const toPrice     = useTokenPrice(to.coingeckoId);

  const [recipientInput,    setRecipientInput]    = useState("");
  const [recipientResolved, setRecipientResolved] = useState<{ addr: string | null; name: string | null }>({ addr: null, name: null });
  const [recipientErr,      setRecipientErr]      = useState<string | null>(null);

  const [route,    setRoute]    = useState<SkipRoute | null>(null);
  const [quoteErr, setQuoteErr] = useState<string | null>(null);
  const [quoting,  setQuoting]  = useState(false);
  const quoteAbort = useRef<AbortController | null>(null);
  const [outVisible, setOutVisible] = useState(true);

  const [executing,    setExecuting]    = useState(false);
  const [execLog,      setExecLog]      = useState<string[]>([]);
  const [execErr,      setExecErr]      = useState<string | null>(null);
  const [execTxHashes, setExecTxHashes] = useState<SkipTxRef[]>([]);
  const execAbort  = useRef<AbortController | null>(null);
  const execLogRef = useRef<HTMLDivElement | null>(null);

  const [bridgeMode, setBridgeMode] = useState<"op" | "skip">("op");
  const [isFlipping, setIsFlipping] = useState(false);

  const isWithdrawal = isOpWithdrawal(from, to);

  const flip = () => {
    if (isFlipping) return;
    setIsFlipping(true);
    setTimeout(() => { const f = from; setFrom(to); setTo(f); setIsFlipping(false); }, 200);
  };

  useEffect(() => () => execAbort.current?.abort(), []);

  useEffect(() => {
    if (execLogRef.current) execLogRef.current.scrollTop = execLogRef.current.scrollHeight;
  }, [execLog]);

  useEffect(() => {
    setQuoteErr(null);
    setRoute(null);
    if (isWithdrawal) return;
    if (!amt || Number(amt) <= 0) return;
    if (from.chainId === to.chainId && from.denom === to.denom) return;
    if (from.chainId === ELITE_CHAIN_ID || to.chainId === ELITE_CHAIN_ID) {
      setQuoteErr("elite-1 is not on Skip's asset registry — use local swap or bridge.");
      return;
    }
    quoteAbort.current?.abort();
    const ctrl = new AbortController();
    quoteAbort.current = ctrl;
    setOutVisible(false);
    const id = setTimeout(async () => {
      setQuoting(true);
      const result = await getSkipQuote({ amountInHuman: amt, from, to, signal: ctrl.signal });
      if (ctrl.signal.aborted) return;
      setQuoting(false);
      if (result.ok) {
        setRoute(result.route);
        setQuoteErr(null);
        requestAnimationFrame(() => setTimeout(() => setOutVisible(true), 30));
      } else {
        setRoute(null);
        setOutVisible(true);
        if (result.error !== "aborted") setQuoteErr(result.error);
      }
    }, 600);
    return () => { clearTimeout(id); ctrl.abort(); };
  }, [amt, from, to, isWithdrawal]);

  useEffect(() => {
    setRecipientErr(null);
    const v = recipientInput.trim();
    if (!v) { setRecipientResolved({ addr: initiaAddress ?? null, name: username ?? null }); return; }
    const ctrl = new AbortController();
    const id = setTimeout(async () => {
      if (v.startsWith("@") || /^[a-z0-9_-]{3,}$/i.test(v)) {
        const addr = await lookupAddressByUsername(v, ctrl.signal);
        if (ctrl.signal.aborted) return;
        if (addr) { setRecipientResolved({ addr, name: v.replace(/^@/, "") }); }
        else { setRecipientErr(`username ${v} not found`); setRecipientResolved({ addr: null, name: null }); }
      } else if (v.startsWith("init1")) {
        const name = await lookupUsernameByAddress(v, ctrl.signal);
        if (ctrl.signal.aborted) return;
        setRecipientResolved({ addr: v, name });
      } else {
        setRecipientErr("invalid: use @name or init1...");
      }
    }, 350);
    return () => { clearTimeout(id); ctrl.abort(); };
  }, [recipientInput, initiaAddress, username]);

  const outHuman    = route ? fromBaseUnits(route.amount_out, to.decimals) : isWithdrawal ? amt : "";
  const rate        = isWithdrawal ? `1 ${from.symbol} = 1 ${to.symbol}` : route ? computeRate(route, from, to) : "—";
  const priceImpact = isWithdrawal ? "none" : (route?.swap_price_impact_percent ? `${Number(route.swap_price_impact_percent).toFixed(3)}%` : "—");
  const txCount     = isWithdrawal ? "1" : (route?.txs_required ?? "—");
  const eta         = isWithdrawal ? "~1h (finalization)" : route?.estimated_route_duration_seconds ? `~${route.estimated_route_duration_seconds}s` : "—";

  const pushLog = (line: string) => setExecLog((p) => [...p.slice(-40), line]);

  const handleSkipSwap = async () => {
    if (!isConnected) { connect(); return; }
    if (!initiaAddress) return;
    if (!isWithdrawal && !route) return;
    if (!isWithdrawal && (from.chainId === ELITE_CHAIN_ID || to.chainId === ELITE_CHAIN_ID)) {
      setExecErr("elite-1 not in Skip registry — use local tab or bridge."); return;
    }

    const dest = recipientResolved.addr ?? initiaAddress;
    const chainIdsToAddresses: Record<string, string> = {
      [from.chainId]: initiaAddress,
      [to.chainId]:   dest,
    };

    setExecuting(true); setExecErr(null); setExecLog([]); setExecTxHashes([]);
    const ctrl = new AbortController();
    execAbort.current = ctrl;

    try {
      if (isWithdrawal) {
        pushLog(`> initiating withdrawal: ${amt} ${from.symbol} · ${from.chainId} → ${to.chainId}`);
        const result = await executeOpWithdraw({
          amountInHuman: amt, from, to, chainIdsToAddresses,
          requestTxBlock, onLog: pushLog, signal: ctrl.signal,
        });
        setExecTxHashes(result.txHashes);
        if (result.ok) {
          pushLog(`> withdrawal complete ✓ · funds pending L1 finalization (~1h)`);
          setBalanceKey((k) => k + 1);
          setTimeout(() => setBalanceKey((k) => k + 1), 4000);
          setAmt("");
        } else {
          setExecErr(result.error);
          pushLog(`> withdrawal failed: ${result.error}`);
        }
        return;
      }

      pushLog(`> initiating swap: ${amt} ${from.symbol} → ${to.symbol}`);
      const result = await executeSkipSwap({
        amountInHuman: amt, from, to, chainIdsToAddresses,
        requestTxBlock, slippagePercent: "1",
        onLog: pushLog, signal: ctrl.signal,
      });
      setExecTxHashes(result.txHashes);
      if (result.ok) {
        const state = result.finalStatus.state;
        pushLog(
          state === "STATE_PENDING"
            ? "> transaction submitted · cross-chain relay in progress · track via explorer"
            : `> swap complete ✓ · ${state}`
        );
        setBalanceKey((k) => k + 1);
        setTimeout(() => setBalanceKey((k) => k + 1), 3000);
        setTimeout(() => setBalanceKey((k) => k + 1), 8000);
        setAmt("");
      } else {
        setExecErr(result.error);
        pushLog(`> execution failed: ${result.error}`);
      }
    } catch (e) {
      const msg = (e as Error).message;
      setExecErr(msg); pushLog(`> unexpected error: ${msg}`);
    } finally {
      setExecuting(false);
    }
  };

  const recipientDisplay = displayRecipient(recipientResolved.addr, recipientResolved.name);
  const statusBadge = swapStatusBadge(executing, execErr, execLog);
  const canExecute = isWithdrawal
    ? Boolean(amt && Number(amt) > 0 && !executing)
    : Boolean(route && !quoting && !executing);

  const hasStatus = executing || execLog.length > 0;

  // ── Bridge aside — hanya berisi bridge panel + route trace ────────────────
  const BridgeAside = (
    <aside className="col-span-12 lg:col-span-5 space-y-4">
      {/* Bridge panel */}
      <div className="panel p-5 border-scan">
        <div className="flex items-center justify-between mb-4">
          <SectionLabel index="02.B" title="bridge" />
          <span className="text-[10px] uppercase tracking-[0.3em] text-muted-foreground">
            {bridgeMode === "op" ? "op-bridge" : "interwoven"}
          </span>
        </div>
        <div className="flex gap-1 panel-flat p-1">
          <button
            onClick={() => setBridgeMode("op")}
            className={`flex-1 px-3 py-2 text-[10px] uppercase tracking-[0.25em] transition-colors duration-150 ${
              bridgeMode === "op" ? "bg-foreground text-background" : "text-muted-foreground hover:text-foreground"
            }`}
          >
            ⚙ op-bridge
          </button>
          <button
            onClick={() => setBridgeMode("skip")}
            className={`flex-1 px-3 py-2 text-[10px] uppercase tracking-[0.25em] transition-colors duration-150 ${
              bridgeMode === "skip" ? "bg-foreground text-background" : "text-muted-foreground hover:text-foreground"
            }`}
          >
            ⇌ interwoven
          </button>
        </div>

        {bridgeMode === "op" ? (
          <div className="mt-4" style={{ animation: "sp-fade-in 200ms ease both" }}>
            <OpBridgePanel compact />
          </div>
        ) : (
          <div className="mt-4 space-y-3" style={{ animation: "sp-fade-in 200ms ease both" }}>
            <p className="text-[11px] text-muted-foreground leading-relaxed">
              // opens the interwoven bridge modal to move assets across the initia ecosystem into elite-1.
            </p>
            <BrutalButton
              variant="invert"
              onClick={() => { if (!isConnected) connect(); }}
              className="w-full justify-center"
            >
              {isConnected ? "⇌ open interwoven bridge" : "▶ connect first"}
            </BrutalButton>
          </div>
        )}
      </div>

      {/* Route trace — hanya di crosschain mode */}
      {swapMode === "crosschain" && (
        <div
          className="sp-route-trace panel-flat p-5"
          style={{ opacity: quoting ? 0.5 : 1, animation: "sp-fade-in 180ms ease both" }}
        >
          <div className="text-[10px] uppercase tracking-[0.3em] text-muted-foreground mb-3">route.trace</div>
          <pre className="text-[11px] leading-relaxed text-muted-foreground whitespace-pre-wrap">
{isWithdrawal
  ? [
      `> method: op-bridge native withdrawal`,
      `> source: ${from.chainId}`,
      `>   denom: ${from.denom}`,
      `> dest:   ${to.chainId}`,
      `>   denom: ${to.denom}`,
      `> ops:    1 · txs: 1`,
      `> settlement: ~1h (finalization_period)`,
      `> route: direct · no aggregator`,
    ].join("\n")
  : route
  ? [
      `> aggregator: skip-go`,
      `> source: ${route.source_asset_chain_id}`,
      `>   denom: ${route.source_asset_denom}`,
      `> dest:   ${route.dest_asset_chain_id}`,
      `>   denom: ${route.dest_asset_denom}`,
      `> ops: ${route.operations?.length ?? 0} · txs: ${route.txs_required}`,
      route.warning ? `> ⚠ ${route.warning.message ?? route.warning.type}` : `> route healthy`,
    ].join("\n")
  : `> aggregator: skip-go\n> awaiting amount + chain selection...`}
          </pre>
        </div>
      )}

      {/* Pool info — hanya di local mode */}
      {swapMode === "local" && (
        <div className="panel-inset p-5" style={{ animation: "sp-fade-in 180ms ease both" }}>
          <div className="text-[10px] uppercase tracking-[0.3em] text-muted-foreground mb-3">pool.info</div>
          <div className="space-y-1.5 text-xs font-mono text-muted-foreground">
            <div>{`> contract: ${(import.meta.env.VITE_SWAP_CONTRACT as string | undefined)?.slice(0, 16) ?? "unset"}…`}</div>
            <div>{`> pair: ETH / USDC`}</div>
            <div>{`> formula: x*y=k`}</div>
            <div>{`> fee: 0.3% (997/1000)`}</div>
            <div>{`> chain: elite-1`}</div>
          </div>
        </div>
      )}
    </aside>
  );

  return (
    <div className="space-y-12">
      <div className="sp-page-enter">
        <PageHeader
          module="module.02"
          title="/swap"
          bootLine={
            isConnected
              ? `boot://swap — ${username ? `@${username}` : "wallet"} · amm + skip-router online`
              : "boot://swap — local amm + cross-chain aggregator"
          }
          description="// local constant-product amm on elite-1 · cross-chain routes via skip-go across initia ecosystem."
        />
      </div>

      <div className="sp-stagger-1 flex gap-1 panel-flat p-1 max-w-sm">
        <button
          onClick={() => handleSetMode("local")}
          className={`sp-mode-btn flex-1 px-4 py-2 text-[10px] uppercase tracking-[0.25em] ${
            swapMode === "local" ? "bg-foreground text-background active" : "text-muted-foreground hover:text-foreground"
          }`}
        >
          ◈ local amm
        </button>
        <button
          onClick={() => handleSetMode("crosschain")}
          className={`sp-mode-btn flex-1 px-4 py-2 text-[10px] uppercase tracking-[0.25em] ${
            swapMode === "crosschain" ? "bg-foreground text-background active" : "text-muted-foreground hover:text-foreground"
          }`}
        >
          ⇌ cross-chain
        </button>
      </div>

      <div className="grid grid-cols-12 gap-4">

        {/* ── LOCAL AMM ── */}
        {swapMode === "local" && (
          <div key="local" className="col-span-12 lg:col-span-7 panel p-6 md:p-10 scanline-overlay sp-tab-local">
            <SectionLabel index="02.A" title="elite-1 local swap" />
            <p className="text-[11px] text-muted-foreground mt-1 mb-6">
              // constant-product amm on elite-1. quote computed from on-chain reserves. 0.3% pool fee.
            </p>
            <EliteSwapPanel compact />
          </div>
        )}

        {/* ── CROSS-CHAIN ── */}
        {swapMode === "crosschain" && (
          <div key="crosschain" className="col-span-12 lg:col-span-7 panel p-6 md:p-10 scanline-overlay sp-tab-crosschain">
            <SectionLabel index="02.A" title="cross-chain route" />

            {/* FROM */}
            <div className="sp-input-panel panel-inset p-4 mt-4">
              <div className="flex justify-between text-[10px] uppercase tracking-[0.3em] text-muted-foreground">
                <span>from</span>
                <span>
                  balance{" "}
                  {fromBalance.balance !== null ? (
                    <button type="button" onClick={() => fromBalance.balance && setAmt(fromBalance.balance)} className="sp-bal-btn underline">
                      {fromBalance.balance} {from.symbol}
                    </button>
                  ) : fromBalance.loading ? "…" : "—"}
                  {fromBalance.balance && fromPrice != null && (
                    <span className="ml-2 text-foreground/70 normal-case tracking-normal">
                      ≈ {formatUsd(Number(fromBalance.balance) * fromPrice)}
                    </span>
                  )}
                </span>
              </div>
              <div className="grid grid-cols-[1fr_auto] items-end gap-3 mt-2">
                <div className="flex items-end gap-2">
                  <input
                    value={amt}
                    onChange={(e) => setAmt(e.target.value.replace(/[^\d.]/g, ""))}
                    placeholder="0.00"
                    inputMode="decimal"
                    className="bg-transparent outline-none font-display text-5xl w-full placeholder:text-muted-foreground/40"
                  />
                  {fromBalance.balance && Number(fromBalance.balance) > 0 && (
                    <button type="button" onClick={() => setAmt(fromBalance.balance!)}
                      className="px-2 py-1 text-[10px] uppercase tracking-[0.25em] bg-foreground text-background hover-invert transition-colors">
                      max
                    </button>
                  )}
                </div>
                <ChainTokenSelector value={from} label="src.chain" onChange={setFrom} exclude={`${to.chainId}:${to.denom}`} />
              </div>
              {amt && Number(amt) > 0 && fromPrice != null && (
                <div className="text-[10px] text-muted-foreground mt-1 font-mono">
                  {`≈ ${formatUsd(Number(amt) * fromPrice)}`}
                </div>
              )}
            </div>

            <div className="flex justify-center my-3">
              <button onClick={flip} disabled={isFlipping} className="sp-flip-btn size-10 bg-foreground text-background" title="flip pair">⇅</button>
            </div>

            {/* TO */}
            <div className="panel-inset p-4">
              <div className="flex justify-between text-[10px] uppercase tracking-[0.3em] text-muted-foreground">
                <span>
                  to ·{" "}
                  <span style={{ opacity: quoting ? 0.5 : 1 }} className="transition-opacity duration-150">
                    {isWithdrawal ? "op-bridge withdrawal" : quoting ? "fetching route…" : route ? "live quote" : "estimate"}
                  </span>
                </span>
                <span>
                  balance{" "}
                  {toBalance.balance !== null ? `${toBalance.balance} ${to.symbol}` : toBalance.loading ? "…" : "—"}
                  {toBalance.balance && toPrice != null && (
                    <span className="ml-2 text-foreground/70 normal-case tracking-normal">
                      ≈ {formatUsd(Number(toBalance.balance) * toPrice)}
                    </span>
                  )}
                </span>
              </div>
              <div className="grid grid-cols-[1fr_auto] items-end gap-3 mt-2">
                <div
                  className={`sp-out-value font-display text-5xl truncate ${
                    quoting ? "sp-quoting text-muted-foreground/60"
                    : outHuman ? "text-foreground" : "text-muted-foreground/40"
                  }`}
                  style={{ opacity: outVisible ? 1 : 0 }}
                >
                  {outHuman || "0.00"}
                </div>
                <ChainTokenSelector value={to} label="dst.chain" onChange={setTo} exclude={`${from.chainId}:${from.denom}`} />
              </div>
              {outHuman && toPrice != null && (
                <div className="text-[10px] text-muted-foreground mt-1 font-mono">
                  {`≈ ${formatUsd(Number(outHuman) * toPrice)}`}
                </div>
              )}
            </div>

            {/* Recipient */}
            <div className="sp-input-panel panel-inset p-4 mt-3">
              <div className="flex justify-between text-[10px] uppercase tracking-[0.3em] text-muted-foreground">
                <span>recipient</span>
                <span className="truncate ml-2 max-w-[60%] text-right">{recipientDisplay || "self"}</span>
              </div>
              <input
                value={recipientInput}
                onChange={(e) => setRecipientInput(e.target.value)}
                placeholder={username ? `@${username} (self) — or @name / init1...` : "self — or @name / init1..."}
                className="bg-transparent outline-none text-sm w-full mt-2 placeholder:text-muted-foreground/40"
              />
              {recipientErr && (
                <div className="text-[10px] text-destructive mt-1 font-mono">{`> ${recipientErr}`}</div>
              )}
            </div>

            {/* Quote info grid */}
            <div
              className="sp-info-row mt-5 grid grid-cols-2 gap-x-8 gap-y-2 text-xs"
              style={{ opacity: (route || isWithdrawal) ? 1 : 0.4 }}
            >
              <div className="flex justify-between">
                <span className="text-muted-foreground">rate</span>
                <span>{isWithdrawal ? rate : (rate === "—" ? "—" : `1 ${from.symbol} ≈ ${rate} ${to.symbol}`)}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">price impact</span>
                <span>{priceImpact}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">txs required</span>
                <span>{txCount}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-muted-foreground">eta</span>
                <span>{eta}</span>
              </div>
            </div>

            {/* Notices */}
            {isWithdrawal && !executing && execLog.length === 0 && (
              <div className="mt-4 panel-flat p-3 font-mono text-[11px] text-muted-foreground" style={{ animation: "sp-fade-in 180ms ease both" }}>
                {`> op-bridge withdrawal · L2 tx confirms in seconds · L1 funds available after finalization (~1h testnet)`}
              </div>
            )}
            {quoteErr && !isWithdrawal && (
              <div className="mt-4 panel-flat p-3 font-mono text-[11px] text-destructive" style={{ animation: "sp-fade-in 180ms ease both" }}>
                {`> quote.err: ${quoteErr.slice(0, 160)}`}
              </div>
            )}
            {execErr && (
              <div className="mt-4 panel-flat p-3 font-mono text-[11px] text-destructive" style={{ animation: "sp-fade-in 180ms ease both" }}>
                {`> error: ${execErr.slice(0, 200)}`}
              </div>
            )}

            {/* Execute button */}
            <BrutalButton
              variant="invert"
              onClick={handleSkipSwap}
              disabled={!canExecute}
              className="w-full justify-center mt-5"
              style={{ transition: "opacity 200ms ease", opacity: quoting || executing ? 0.65 : 1 }}
            >
              <span style={{ animation: executing || quoting ? "sp-pulse 1s ease-in-out infinite" : "none" }}>
                {!isConnected
                  ? "▶ connect to swap"
                  : executing
                  ? "⧗ broadcasting…"
                  : quoting
                  ? "⧗ fetching route…"
                  : isWithdrawal
                  ? `⏎ withdraw to L1 (1 tx)`
                  : route
                  ? `⏎ execute swap (${txCount} tx)`
                  : "▢ enter amount"}
              </span>
            </BrutalButton>

            {/* ── SWAP STATUS — di dalam panel swap, bukan di aside ── */}
            {hasStatus && (
              <div
                className="sp-status-enter mt-4 border-t border-border pt-4"
              >
                {/* Header status */}
                <div className="flex items-center justify-between text-[10px] uppercase tracking-[0.3em] text-muted-foreground mb-2">
                  <span>swap.status</span>
                  <span className={statusBadge.cls}>{statusBadge.label}</span>
                </div>

                {/* Log */}
                <div
                  ref={execLogRef}
                  className="font-mono text-[11px] leading-relaxed space-y-0.5 max-h-36 overflow-y-auto panel-inset p-3"
                >
                  {execLog.map((line, i) => (
                    <div
                      key={i}
                      className={`sp-log-line ${
                        line.includes("failed") || line.includes("error") || line.includes("✕")
                          ? "text-destructive"
                          : line.includes("✓") || line.includes("complete") || line.includes("confirmed")
                          ? "text-foreground"
                          : "text-muted-foreground"
                      }`}
                    >
                      {line}
                    </div>
                  ))}
                </div>

                {/* TX hashes */}
                {execTxHashes.length > 0 && (
                  <div className="mt-3 space-y-2">
                    {execTxHashes.map((ref, i) => (
                      <div
                        key={ref.txHash}
                        className="flex items-center justify-between gap-2 text-[10px] font-mono"
                        style={{ animation: `sp-fade-in ${80 + i * 50}ms ease both` }}
                      >
                        <div className="truncate">
                          <span className="text-muted-foreground">tx{i + 1} · {ref.chainId} · </span>
                          <span>{ref.txHash.slice(0, 10)}…{ref.txHash.slice(-6)}</span>
                        </div>
                        <a
                          href={getTxExplorerUrl(ref.chainId, ref.txHash)}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="shrink-0 px-2 py-1 bg-foreground text-background uppercase tracking-[0.2em] text-[9px] hover-invert transition-colors"
                        >
                          view ↗
                        </a>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            <p className="text-[10px] text-muted-foreground mt-4 leading-relaxed">
              {isWithdrawal
                ? "// native op-bridge withdrawal · L2 confirms in seconds · L1 settlement ~1h"
                : "// routes via skip-go · initia testnet + rollup chains · smart relay · 1% slippage"}
            </p>
          </div>
        )}

        {BridgeAside}
      </div>
    </div>
  );
}