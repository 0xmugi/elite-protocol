import { useCallback, useEffect, useRef, useState } from "react";
import { encodeFunctionData, formatUnits, parseUnits } from "viem";
import { BrutalButton, SectionLabel } from "./Primitives";
import { useWallet } from "../hooks/useWallet";
import { bech32ToHexLower, APPCHAIN_ID } from "../lib/minibank";

// ─── Config ─────────────────────────────────────────────────────────────────

const JSON_RPC_URL =
  (import.meta.env.VITE_JSON_RPC_URL as string | undefined) ?? "http://localhost:8545";

const SWAP_CONTRACT =
  (import.meta.env.VITE_SWAP_CONTRACT as string | undefined) ??
  "0x1c9e66e5cA19Cc8aA3Fe630781Eb55F6eb1ad6f0";

const ETH_CONTRACT =
  (import.meta.env.VITE_MOCK_ETH_CONTRACT as string | undefined) ??
  "0x653C9927c24AD6Fc3E8794a4a9e3B901202b9413";

const USDC_CONTRACT =
  (import.meta.env.VITE_MOCK_USDC_CONTRACT as string | undefined) ??
  "0x652De0008E725B787a88b1Ff9441d57fF430b32b";

// ─── Token definitions ───────────────────────────────────────────────────────

type Token = {
  sym: string;
  addr: string;
  decimals: number;
};

const TOKENS: Token[] = [
  { sym: "ETH",  addr: ETH_CONTRACT,  decimals: 18 },
  { sym: "USDC", addr: USDC_CONTRACT, decimals: 18  },
];

// ─── ABIs (minimal) ──────────────────────────────────────────────────────────

const SWAP_ABI = [
  {
    name: "getReserves",
    type: "function",
    stateMutability: "view",
    inputs: [
      { name: "tokenA", type: "address" },
      { name: "tokenB", type: "address" },
    ],
    outputs: [
      { name: "reserveA", type: "uint256" },
      { name: "reserveB", type: "uint256" },
    ],
  },
  {
    name: "swap",
    type: "function",
    stateMutability: "nonpayable",
    inputs: [
      { name: "tokenIn",  type: "address" },
      { name: "tokenOut", type: "address" },
      { name: "amountIn", type: "uint256" },
    ],
    outputs: [{ name: "amountOut", type: "uint256" }],
  },
] as const;

const ERC20_ABI = [
  {
    name: "allowance",
    type: "function",
    stateMutability: "view",
    inputs: [
      { name: "owner",   type: "address" },
      { name: "spender", type: "address" },
    ],
    outputs: [{ type: "uint256" }],
  },
  {
    name: "approve",
    type: "function",
    stateMutability: "nonpayable",
    inputs: [
      { name: "spender", type: "address" },
      { name: "amount",  type: "uint256" },
    ],
    outputs: [{ type: "bool" }],
  },
  {
    name: "balanceOf",
    type: "function",
    stateMutability: "view",
    inputs: [{ name: "account", type: "address" }],
    outputs: [{ type: "uint256" }],
  },
] as const;

// ─── Helpers ─────────────────────────────────────────────────────────────────

async function ethCall(to: string, data: string): Promise<string> {
  const res = await fetch(JSON_RPC_URL, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({
      jsonrpc: "2.0",
      id: 1,
      method: "eth_call",
      params: [{ to, data }, "latest"],
    }),
  });
  const json = (await res.json()) as { result?: string; error?: { message?: string } };
  if (json.error) throw new Error(json.error.message ?? "eth_call failed");
  return json.result ?? "0x";
}

function calcAmountOut(amountIn: bigint, reserveIn: bigint, reserveOut: bigint): bigint {
  if (reserveIn === 0n || reserveOut === 0n || amountIn === 0n) return 0n;
  const fee = amountIn * 997n;
  return (fee * reserveOut) / (reserveIn * 1000n + fee);
}

function calcPriceImpact(
  amountIn: bigint,
  amountOut: bigint,
  reserveIn: bigint,
  reserveOut: bigint,
): number {
  if (reserveIn === 0n || amountIn === 0n) return 0;
  const spotOut = (reserveOut * amountIn) / reserveIn;
  if (spotOut === 0n) return 0;
  return Math.max(0, Number((spotOut - amountOut) * 10000n / spotOut) / 100);
}

function buildMsgCall(sender: string, contractAddr: string, input: string, value = "0") {
  return {
    typeUrl: "/minievm.evm.v1.MsgCall",
    value: {
      sender: sender.toLowerCase(),
      contractAddr,
      input,
      value,
      accessList: [],
      authList: [],
    },
  } as const;
}

const MAX_UINT256 = (1n << 256n) - 1n;

async function fetchReserves(): Promise<{ ethReserve: bigint; usdcReserve: bigint }> {
  const data = encodeFunctionData({
    abi: SWAP_ABI,
    functionName: "getReserves",
    args: [ETH_CONTRACT as `0x${string}`, USDC_CONTRACT as `0x${string}`],
  });
  const raw = await ethCall(SWAP_CONTRACT, data);
  const hex = raw.slice(2);
  const ethReserve  = BigInt("0x" + (hex.slice(0, 64)  || "0"));
  const usdcReserve = BigInt("0x" + (hex.slice(64, 128) || "0"));
  return { ethReserve, usdcReserve };
}

// ─── Shimmer / keyframe styles injected once ─────────────────────────────────

const GLOBAL_STYLES = `
  @keyframes esw-fade-in {
    from { opacity: 0; transform: translateY(4px); }
    to   { opacity: 1; transform: translateY(0); }
  }
  @keyframes esw-shimmer {
    0%   { background-position: -200% center; }
    100% { background-position:  200% center; }
  }
  @keyframes esw-spin-half {
    0%   { transform: rotate(0deg); }
    100% { transform: rotate(180deg); }
  }
  @keyframes esw-pulse-opacity {
    0%, 100% { opacity: 1; }
    50%       { opacity: 0.4; }
  }
  @keyframes esw-slide-in {
    from { opacity: 0; transform: translateX(-6px); }
    to   { opacity: 1; transform: translateX(0); }
  }

  .esw-out-value {
    transition: opacity 120ms ease, color 200ms ease;
  }
  .esw-out-calculating {
    background: linear-gradient(
      90deg,
      var(--muted-foreground, #888) 25%,
      var(--foreground, #fff) 50%,
      var(--muted-foreground, #888) 75%
    );
    background-size: 200% auto;
    -webkit-background-clip: text;
    -webkit-text-fill-color: transparent;
    background-clip: text;
    animation: esw-shimmer 1.2s linear infinite;
  }
  .esw-flip-btn {
    transition: background 150ms ease, opacity 150ms ease;
  }
  .esw-flip-btn:not(:disabled):active {
    transform: scale(0.9);
  }
  .esw-flip-spinning {
    animation: esw-spin-half 220ms cubic-bezier(0.4, 0, 0.2, 1) forwards;
  }
  .esw-meta-row {
    transition: opacity 180ms ease;
  }
  .esw-meta-value {
    transition: color 200ms ease;
  }
  .esw-log-line {
    animation: esw-slide-in 180ms ease both;
  }
  .esw-pending-pulse {
    animation: esw-pulse-opacity 1s ease-in-out infinite;
  }
  .esw-panel-from {
    transition: box-shadow 200ms ease;
  }
  .esw-panel-from:focus-within {
    box-shadow: 0 0 0 1px currentColor;
  }
`;

let stylesInjected = false;
function injectStyles() {
  if (stylesInjected || typeof document === "undefined") return;
  const el = document.createElement("style");
  el.textContent = GLOBAL_STYLES;
  document.head.appendChild(el);
  stylesInjected = true;
}

// ─── Component ───────────────────────────────────────────────────────────────

type Props = { compact?: boolean };

export function EliteSwapPanel({ compact = false }: Props) {
  injectStyles();

  const { isConnected, connect, initiaAddress, requestTxBlock } = useWallet();

  const [tokenIn,  setTokenIn]  = useState<Token>(TOKENS[0]);
  const [tokenOut, setTokenOut] = useState<Token>(TOKENS[1]);
  const [amtIn,    setAmtIn]    = useState("");

  const [ethReserve,  setEthReserve]  = useState(0n);
  const [usdcReserve, setUsdcReserve] = useState(0n);

  const [balIn,     setBalIn]     = useState<string | null>(null);
  const [balOut,    setBalOut]    = useState<string | null>(null);
  const [allowance, setAllowance] = useState(0n);

  const [amtOut,      setAmtOut]      = useState("");
  const [rate,        setRate]        = useState("");
  const [priceImpact, setPriceImpact] = useState<number | null>(null);

  // ── smooth UX states ────────────────────────────────────────────────────
  const [isCalculating, setIsCalculating] = useState(false);
  const [isFlipping,    setIsFlipping]    = useState(false);
  const [outVisible,    setOutVisible]    = useState(true);

  const [pending, setPending] = useState(false);
  const [log,     setLog]     = useState<string[]>([
    `> elite-1 amm · contract ${SWAP_CONTRACT.slice(0, 10)}… · fee 0.3%`,
  ]);

  const quoteTimer = useRef<ReturnType<typeof setTimeout> | null>(null);

  const append = (line: string) => setLog((l) => [...l.slice(-40), line]);

  const hexAddr = initiaAddress ? bech32ToHexLower(initiaAddress) : null;

  // ── fetch chain data ──────────────────────────────────────────────────────
  const fetchChainData = useCallback(async () => {
    try {
      const { ethReserve: er, usdcReserve: ur } = await fetchReserves();
      setEthReserve(er);
      setUsdcReserve(ur);
    } catch {
      setEthReserve(0n);
      setUsdcReserve(0n);
    }

    if (!hexAddr) { setBalIn(null); setBalOut(null); setAllowance(0n); return; }

    const [bInRaw, bOutRaw, allowRaw] = await Promise.allSettled([
      ethCall(
        tokenIn.addr,
        encodeFunctionData({ abi: ERC20_ABI, functionName: "balanceOf", args: [hexAddr as `0x${string}`] }),
      ),
      ethCall(
        tokenOut.addr,
        encodeFunctionData({ abi: ERC20_ABI, functionName: "balanceOf", args: [hexAddr as `0x${string}`] }),
      ),
      ethCall(
        tokenIn.addr,
        encodeFunctionData({
          abi: ERC20_ABI,
          functionName: "allowance",
          args: [hexAddr as `0x${string}`, SWAP_CONTRACT as `0x${string}`],
        }),
      ),
    ]);

    setBalIn(
      bInRaw.status === "fulfilled"
        ? formatUnits(BigInt(bInRaw.value), tokenIn.decimals)
        : null,
    );
    setBalOut(
      bOutRaw.status === "fulfilled"
        ? formatUnits(BigInt(bOutRaw.value), tokenOut.decimals)
        : null,
    );
    setAllowance(
      allowRaw.status === "fulfilled" ? BigInt(allowRaw.value) : 0n,
    );
  }, [tokenIn, tokenOut, hexAddr]);

  useEffect(() => { void fetchChainData(); }, [fetchChainData]);

  // ── reserves ──────────────────────────────────────────────────────────────
  const isEthIn    = tokenIn.sym === "ETH";
  const reserveIn  = isEthIn ? ethReserve  : usdcReserve;
  const reserveOut = isEthIn ? usdcReserve : ethReserve;

  // ── debounced quote with smooth fade ─────────────────────────────────────
  useEffect(() => {
    if (quoteTimer.current) clearTimeout(quoteTimer.current);

    if (!amtIn || Number(amtIn) <= 0) {
      setIsCalculating(false);
      setOutVisible(true);
      setAmtOut(""); setRate(""); setPriceImpact(null);
      return;
    }

    // immediately flag as "calculating" → shimmer on output
    setIsCalculating(true);
    setOutVisible(false);

    quoteTimer.current = setTimeout(() => {
      try {
        const inWei  = parseUnits(amtIn, tokenIn.decimals);
        const outWei = calcAmountOut(inWei, reserveIn, reserveOut);

        if (outWei === 0n) {
          setAmtOut(""); setRate("no liquidity"); setPriceImpact(null);
          setIsCalculating(false); setOutVisible(true);
          return;
        }

        const outHuman = formatUnits(outWei, tokenOut.decimals);
        const rateNum  = Number(outHuman) / Number(amtIn);

        // fade in new value
        setOutVisible(false);
        requestAnimationFrame(() => {
          setAmtOut(parseFloat(outHuman).toFixed(6).replace(/\.?0+$/, ""));
          setRate(`1 ${tokenIn.sym} ≈ ${rateNum.toFixed(4)} ${tokenOut.sym}`);
          setPriceImpact(calcPriceImpact(inWei, outWei, reserveIn, reserveOut));
          setIsCalculating(false);
          // tiny delay so the DOM paints the new value before fading in
          setTimeout(() => setOutVisible(true), 30);
        });
      } catch {
        setAmtOut(""); setRate(""); setPriceImpact(null);
        setIsCalculating(false); setOutVisible(true);
      }
    }, 300);
  }, [amtIn, tokenIn, tokenOut, reserveIn, reserveOut]);

  // ── flip ─────────────────────────────────────────────────────────────────
  const handleFlip = () => {
    if (isFlipping || pending) return;
    setIsFlipping(true);
    setTimeout(() => {
      setTokenIn(tokenOut);
      setTokenOut(tokenIn);
      setAmtIn("");
      setAmtOut(""); setRate(""); setPriceImpact(null);
      setIsCalculating(false); setOutVisible(true);
      setIsFlipping(false);
    }, 220);
  };

  // ── approve ───────────────────────────────────────────────────────────────
  const handleApprove = async () => {
    if (!initiaAddress) { connect(); return; }
    setPending(true);
    append(`> approve ${tokenIn.sym} for swap contract…`);
    try {
      const input = encodeFunctionData({
        abi: ERC20_ABI,
        functionName: "approve",
        args: [SWAP_CONTRACT as `0x${string}`, MAX_UINT256],
      });
      const msg = buildMsgCall(initiaAddress, tokenIn.addr, input);
      await requestTxBlock({ chainId: APPCHAIN_ID, messages: [msg] });
      append(`> approved ${tokenIn.sym} ✓`);
      await fetchChainData();
    } catch (e) {
      append(`> err: ${(e as Error).message?.slice(0, 140) ?? String(e)}`);
    } finally {
      setPending(false);
    }
  };

  // ── swap ──────────────────────────────────────────────────────────────────
  const handleSwap = async () => {
    if (!isConnected || !initiaAddress) { connect(); return; }
    if (!amtIn || Number(amtIn) <= 0 || !amtOut) return;

    setPending(true);
    append(`> swap ${amtIn} ${tokenIn.sym} → ~${amtOut} ${tokenOut.sym}`);
    try {
      const inWei = parseUnits(amtIn, tokenIn.decimals);
      const input = encodeFunctionData({
        abi: SWAP_ABI,
        functionName: "swap",
        args: [
          tokenIn.addr  as `0x${string}`,
          tokenOut.addr as `0x${string}`,
          inWei,
        ],
      });
      const msg = buildMsgCall(initiaAddress, SWAP_CONTRACT, input);
      const result = (await requestTxBlock({
        chainId: APPCHAIN_ID,
        messages: [msg],
      })) as { transactionHash?: string; txhash?: string } | undefined;

      const hash = result?.transactionHash ?? result?.txhash ?? "(submitted)";
      append(`> ok · tx = ${hash}`);
      setAmtIn("");
      setAmtOut(""); setRate(""); setPriceImpact(null);
      await fetchChainData();
    } catch (e) {
      append(`> err: ${(e as Error).message?.slice(0, 140) ?? String(e)}`);
    } finally {
      setPending(false);
    }
  };

  // ── derived flags ─────────────────────────────────────────────────────────
  const amtWei      = amtIn && Number(amtIn) > 0 ? parseUnits(amtIn, tokenIn.decimals) : 0n;
  const needApprove = !!initiaAddress && amtWei > 0n && allowance < amtWei;
  const canSwap     = !!initiaAddress && amtWei > 0n && !!amtOut && !needApprove && reserveIn > 0n;

  const impactClass =
    priceImpact == null ? "esw-meta-value text-muted-foreground"
    : priceImpact > 5   ? "esw-meta-value text-destructive"
    : priceImpact > 2   ? "esw-meta-value text-yellow-500"
    : "esw-meta-value text-muted-foreground";

  const resInHuman  = reserveIn  > 0n ? parseFloat(formatUnits(reserveIn,  tokenIn.decimals)).toFixed(4)  : "—";
  const resOutHuman = reserveOut > 0n ? parseFloat(formatUnits(reserveOut, tokenOut.decimals)).toFixed(4) : "—";

  const balInDisplay  = balIn  != null ? `${parseFloat(balIn).toFixed(4)}  ${tokenIn.sym}` : null;
  const balOutDisplay = balOut != null ? `${parseFloat(balOut).toFixed(4)} ${tokenOut.sym}` : null;

  // ─────────────────────────────────────────────────────────────────────────
  const inner = (
    <div className={compact ? "" : "space-y-4"}>
      <div className="flex items-center justify-between">
        <SectionLabel index="amm" title={`${tokenIn.sym} / ${tokenOut.sym} pool`} />
        <span className="text-[10px] uppercase tracking-[0.3em] text-muted-foreground">
          elite-1 · 0.3% fee
        </span>
      </div>

      {/* FROM */}
      <div className="panel-inset esw-panel-from p-4 mt-4">
        <div className="flex justify-between text-[10px] uppercase tracking-[0.3em] text-muted-foreground">
          <span>from · {tokenIn.sym}</span>
          {balInDisplay && (
            <button
              type="button"
              className="underline hover:text-foreground transition-colors duration-150"
              onClick={() => setAmtIn(balIn!)}
              disabled={pending}
            >
              {balInDisplay}
            </button>
          )}
        </div>
        <div className="grid grid-cols-[1fr_auto] items-end gap-3 mt-2">
          <input
            value={amtIn}
            onChange={(e) => setAmtIn(e.target.value.replace(/[^\d.]/g, ""))}
            placeholder="0.00"
            inputMode="decimal"
            disabled={pending}
            className="bg-transparent outline-none font-display text-5xl w-full placeholder:text-muted-foreground/40 transition-opacity duration-150"
            style={{ opacity: pending ? 0.5 : 1 }}
          />
          {/* Flip button with spin animation */}
          <button
            type="button"
            onClick={handleFlip}
            disabled={pending || isFlipping}
            title="flip pair"
            className={`esw-flip-btn size-9 flex items-center justify-center bg-foreground text-background text-sm ${
              isFlipping ? "esw-flip-spinning" : ""
            }`}
          >
            ⇅
          </button>
        </div>
      </div>

      {/* TO — smooth fade on value change */}
      <div className="panel-inset p-4 mt-2">
        <div className="flex justify-between text-[10px] uppercase tracking-[0.3em] text-muted-foreground">
          <span>to · {tokenOut.sym} (estimated)</span>
          {balOutDisplay && <span>{balOutDisplay}</span>}
        </div>

        <div
          className={`font-display text-5xl mt-2 esw-out-value ${
            isCalculating
              ? "esw-out-calculating"
              : amtOut
              ? "text-foreground"
              : "text-muted-foreground/40"
          }`}
          style={{
            opacity: isCalculating ? 1 : outVisible ? 1 : 0,
            transition: "opacity 140ms ease",
          }}
        >
          {isCalculating ? (amtOut || "···") : (amtOut || "0.00")}
        </div>
      </div>

      {/* Quote info — fade rows in/out */}
      <div
        className="mt-3 grid grid-cols-2 gap-x-8 gap-y-1.5 text-xs esw-meta-row"
        style={{ opacity: amtIn && Number(amtIn) > 0 ? 1 : 0.45 }}
      >
        <div className="flex justify-between">
          <span className="text-muted-foreground">rate</span>
          <span className="font-mono esw-meta-value" style={{ transition: "opacity 200ms ease" }}>
            {rate || "—"}
          </span>
        </div>
        <div className="flex justify-between">
          <span className="text-muted-foreground">price impact</span>
          <span className={`font-mono ${impactClass}`}>
            {priceImpact != null ? `${priceImpact.toFixed(2)}%` : "—"}
          </span>
        </div>
        <div className="flex justify-between">
          <span className="text-muted-foreground">pool {tokenIn.sym}</span>
          <span className="font-mono">{resInHuman}</span>
        </div>
        <div className="flex justify-between">
          <span className="text-muted-foreground">pool {tokenOut.sym}</span>
          <span className="font-mono">{resOutHuman}</span>
        </div>
      </div>

      {/* Approve */}
      {needApprove && (
        <BrutalButton
          onClick={handleApprove}
          disabled={pending}
          className="w-full justify-center mt-4"
          style={{ transition: "opacity 200ms ease" }}
        >
          <span className={pending ? "esw-pending-pulse" : ""}>
            {pending ? "⧗ approving…" : `▷ approve ${tokenIn.sym}`}
          </span>
        </BrutalButton>
      )}

      {/* Swap */}
      <BrutalButton
        variant="invert"
        onClick={handleSwap}
        disabled={pending || (!isConnected ? false : !canSwap)}
        className="w-full justify-center mt-3"
        style={{
          transition: "opacity 200ms ease, background 200ms ease",
          opacity: pending ? 0.7 : 1,
        }}
      >
        <span className={pending ? "esw-pending-pulse" : ""}>
          {!isConnected
            ? "▶ connect to swap"
            : pending
            ? "⧗ pending…"
            : needApprove
            ? `approve ${tokenIn.sym} first`
            : !amtIn || Number(amtIn) <= 0
            ? "▢ enter amount"
            : reserveIn === 0n
            ? "no pool liquidity"
            : `⏎ swap ${tokenIn.sym} → ${tokenOut.sym}`}
        </span>
      </BrutalButton>

      {/* Log — entries slide in */}
      <div className="panel-inset p-3 mt-4 max-h-[120px] overflow-y-auto font-mono text-[11px] space-y-1">
        {log.map((line, i) => (
          <div
            key={i}
            className={`esw-log-line ${
              line.startsWith("> err") ? "text-destructive" : "text-muted-foreground"
            }`}
            // each new line uses a small stagger via animationDelay
            style={{ animationDelay: `${Math.min(i * 10, 80)}ms` }}
          >
            {line}
          </div>
        ))}
      </div>

      <p className="text-[10px] text-muted-foreground mt-3 leading-relaxed">
        // x*y=k amm on elite-1. quote computed locally from reserves. approve
        once, swap forever.
      </p>
    </div>
  );

  if (compact) return inner;
  return <div className="panel p-6">{inner}</div>;
}