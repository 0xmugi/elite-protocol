import { createFileRoute } from "@tanstack/react-router";
import { useState, useEffect, useRef, useCallback } from "react";
import { encodeFunctionData } from "viem";
import { SectionLabel, BrutalButton } from "../components/Primitives";
import { PageHeader } from "../components/PageHeader";
import { useWallet } from "../hooks/useWallet";
import { useAutoConnectPrompt } from "../hooks/useAutoConnectPrompt";
import { bech32ToHexLower, APPCHAIN_ID } from "../lib/minibank";

export const Route = createFileRoute("/faucet")({
  head: () => ({
    meta: [
      { title: "ELITE // faucet — testnet token dispenser" },
      { name: "description", content: "Claim testnet ELT, ETH and USDC on elite-1." },
      { property: "og:title", content: "ELITE // faucet" },
    ],
  }),
  component: FaucetPage,
});

// ─── Config ──────────────────────────────────────────────────────────────────

const ETH_CONTRACT =
  (import.meta.env.VITE_MOCK_ETH_CONTRACT as string | undefined) ??
  "0x653C9927c24AD6Fc3E8794a4a9e3B901202b9413";

const USDC_CONTRACT =
  (import.meta.env.VITE_MOCK_USDC_CONTRACT as string | undefined) ??
  "0x652De0008E725B787a88b1Ff9441d57fF430b32b";

const JSON_RPC_URL =
  (import.meta.env.VITE_JSON_RPC_URL as string | undefined) ?? "http://localhost:8545";

const FAUCET_SERVER_URL =
  (import.meta.env.VITE_FAUCET_SERVER_URL as string | undefined) ?? "http://localhost:3030";

// ─── ABIs ────────────────────────────────────────────────────────────────────

const FAUCET_ABI = [
  {
    name: "faucet",
    type: "function",
    stateMutability: "nonpayable",
    inputs: [],
    outputs: [],
  },
] as const;

const BALANCE_ABI = [
  {
    name: "balanceOf",
    type: "function",
    stateMutability: "view",
    inputs: [{ name: "account", type: "address" }],
    outputs: [{ type: "uint256" }],
  },
] as const;

// ─── Token config ─────────────────────────────────────────────────────────────

type ClaimState = "idle" | "claiming" | "done" | "err";

type FaucetToken = {
  sym: string;
  addr: string;
  decimals: number;
  dripDisplay: string;
  icon: string;
  kind: "erc20" | "native";
  accent: string;
  accentBg: string;
  tag: string;
};

const FAUCET_TOKENS: FaucetToken[] = [
  {
    sym: "ELT",
    addr: "",
    decimals: 18,
    dripDisplay: "10",
    icon: "▲",
    kind: "native",
    accent: "hsl(var(--foreground))",
    accentBg: "hsl(var(--foreground) / 0.06)",
    tag: "native",
  },
  {
    sym: "ETH",
    addr: ETH_CONTRACT,
    decimals: 18,
    dripDisplay: "1.0",
    icon: "◈",
    kind: "erc20",
    accent: "hsl(var(--foreground))",
    accentBg: "hsl(var(--foreground) / 0.04)",
    tag: "erc-20",
  },
  {
    sym: "USDC",
    addr: USDC_CONTRACT,
    decimals: 18,
    dripDisplay: "1,000",
    icon: "◎",
    kind: "erc20",
    accent: "hsl(var(--foreground))",
    accentBg: "hsl(var(--foreground) / 0.04)",
    tag: "erc-20",
  },
];

// ─── Helpers ─────────────────────────────────────────────────────────────────

async function ethCallRaw(to: string, data: string): Promise<string> {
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

async function fetchERC20Balance(
  tokenAddr: string,
  userHex: string,
  decimals: number,
): Promise<string> {
  const data = encodeFunctionData({
    abi: BALANCE_ABI,
    functionName: "balanceOf",
    args: [userHex as `0x${string}`],
  });
  const raw = await ethCallRaw(tokenAddr, data);
  const val = BigInt(raw);
  const divisor = BigInt(10 ** decimals);
  const whole = val / divisor;
  const frac  = val % divisor;
  const fracStr = frac.toString().padStart(decimals, "0").slice(0, 4).replace(/0+$/, "");
  return fracStr ? `${whole}.${fracStr}` : `${whole}`;
}

async function fetchNativeELTBalance(initiaAddress: string): Promise<string> {
  const LCD_URL =
    (import.meta.env.VITE_LCD_URL as string | undefined) ?? "http://localhost:1317";
  const res = await fetch(`${LCD_URL}/cosmos/bank/v1beta1/balances/${initiaAddress}`);
  if (!res.ok) throw new Error(`LCD ${res.status}`);
  const data = (await res.json()) as { balances?: { denom: string; amount: string }[] };
  const elt = data.balances?.find((b) => b.denom === "ELT");
  if (!elt) return "0";
  const val     = BigInt(elt.amount);
  const whole   = val / BigInt(10 ** 18);
  const frac    = val % BigInt(10 ** 18);
  const fracStr = frac.toString().padStart(18, "0").slice(0, 4).replace(/0+$/, "");
  return fracStr ? `${whole}.${fracStr}` : `${whole}`;
}

function buildMsgCall(sender: string, contractAddr: string, input: string) {
  return {
    typeUrl: "/minievm.evm.v1.MsgCall",
    value: {
      sender: sender.toLowerCase(),
      contractAddr,
      input,
      value: "0",
      accessList: [],
      authList: [],
    },
  } as const;
}

const COOLDOWN_MS = 60_000;

// ─── Subcomponents ────────────────────────────────────────────────────────────

function TokenRow({
  token,
  state,
  balance,
  isConnected,
  onClaim,
}: {
  token: FaucetToken;
  state: ClaimState;
  balance: string | null | undefined;
  isConnected: boolean;
  onClaim: () => void;
}) {
  const isPending = state === "claiming";

  return (
    <div className="group relative overflow-hidden rounded-none border border-foreground/10 bg-background transition-all duration-200 hover:border-foreground/25 hover:bg-foreground/[0.02]">
      {/* Left accent bar that fills on hover */}
      <div
        className={`absolute left-0 top-0 h-full w-[2px] transition-all duration-300 ${
          state === "done"
            ? "bg-foreground"
            : state === "err"
            ? "bg-destructive"
            : state === "claiming"
            ? "bg-foreground/50 animate-pulse"
            : "bg-foreground/0 group-hover:bg-foreground/30"
        }`}
      />

      <div className="flex items-center gap-0 pl-5 pr-4 py-4 md:py-5">
        {/* Icon + symbol */}
        <div className="flex items-center gap-3 min-w-[100px]">
          <span className="font-display text-xl leading-none opacity-70">{token.icon}</span>
          <div>
            <div className="font-display text-lg leading-none tracking-tight">{token.sym}</div>
            <div className="mt-0.5 text-[9px] uppercase tracking-[0.3em] text-muted-foreground/60">
              {token.tag}
            </div>
          </div>
        </div>

        {/* Drip */}
        <div className="hidden sm:flex flex-col gap-0.5 flex-1 px-4">
          <div className="text-[10px] uppercase tracking-[0.2em] text-muted-foreground/50">drip</div>
          <div className="font-mono text-sm">
            {token.dripDisplay} <span className="text-muted-foreground">{token.sym}</span>
          </div>
        </div>

        {/* Balance */}
        <div className="flex-1 px-4 hidden md:flex flex-col gap-0.5">
          <div className="text-[10px] uppercase tracking-[0.2em] text-muted-foreground/50">balance</div>
          <div className="font-mono text-sm">
            {!isConnected ? (
              <span className="text-muted-foreground/30">—</span>
            ) : balance != null ? (
              <>
                {balance} <span className="text-muted-foreground">{token.sym}</span>
              </>
            ) : (
              <span className="text-muted-foreground/40 animate-pulse">···</span>
            )}
          </div>
        </div>

        {/* Status pill */}
        <div className="flex-1 px-2 hidden lg:flex">
          {state === "claiming" && (
            <span className="inline-flex items-center gap-1.5 text-[10px] uppercase tracking-[0.2em] text-muted-foreground">
              <span className="inline-block h-1.5 w-1.5 rounded-full bg-muted-foreground animate-pulse" />
              broadcasting…
            </span>
          )}
          {state === "done" && (
            <span className="inline-flex items-center gap-1.5 text-[10px] uppercase tracking-[0.2em] text-foreground">
              <span className="inline-block h-1.5 w-1.5 rounded-full bg-foreground" />
              minted
            </span>
          )}
          {state === "err" && (
            <span className="inline-flex items-center gap-1.5 text-[10px] uppercase tracking-[0.2em] text-destructive">
              <span className="inline-block h-1.5 w-1.5 rounded-full bg-destructive" />
              failed
            </span>
          )}
        </div>

        {/* CTA */}
        <div className="ml-auto shrink-0 w-[160px] flex justify-end">
  {state === "done" ? (
    <div className="w-full flex items-center justify-center gap-2 px-4 py-2 text-[10px] uppercase tracking-[0.25em] text-foreground/50 border border-foreground/15">
      <span>✓</span> claimed
    </div>
  ) : (
    <BrutalButton
      variant="invert"
      onClick={onClaim}
      disabled={isPending}
      className="w-full justify-center text-[11px]"
    >
      {!isConnected
        ? "▶ connect"
        : isPending
        ? "⧗ minting…"
        : state === "err"
        ? "✕ retry"
        : `⏎ claim ${token.sym}`}
    </BrutalButton>
  )}
</div>
      </div>
    </div>
  );
}

// ─── Main Component ───────────────────────────────────────────────────────────

function FaucetPage() {
  const { isConnected, connect, initiaAddress, requestTxBlock } = useWallet();
  useAutoConnectPrompt(true);

  const hexAddr = initiaAddress ? bech32ToHexLower(initiaAddress) : null;

  const [states,   setStates]   = useState<Record<string, ClaimState>>({});
  const [balances, setBalances] = useState<Record<string, string | null>>({});
  const [log, setLog] = useState<string[]>([
    "> faucet.init — elite-1 testnet token dispenser",
    `> tokens: ${FAUCET_TOKENS.map(t => t.sym).join(", ")}`,
    "> connect wallet to claim",
  ]);
  const logEndRef = useRef<HTMLDivElement>(null);
  const cooldowns = useRef<Record<string, number>>({});

  const append = useCallback((line: string) => {
    setLog(l => [...l.slice(-80), line]);
  }, []);
  const isFirstMount = useRef(true);
  // Auto-scroll log
  useEffect(() => {
    if (isFirstMount.current) {
      isFirstMount.current = false;
      return;
    }
    logEndRef.current?.scrollIntoView({ behavior: "smooth" });
  }, [log]);

  useEffect(() => {
    window.scrollTo({ top: 0, behavior: "instant" });
  }, []);

  const refreshBalance = useCallback(async (
    token: FaucetToken,
    addrHex: string,
    initAddr: string,
  ) => {
    try {
      if (token.kind === "native") {
        const bal = await fetchNativeELTBalance(initAddr);
        setBalances(b => ({ ...b, [token.sym]: bal }));
      } else {
        const bal = await fetchERC20Balance(token.addr, addrHex, token.decimals);
        setBalances(b => ({ ...b, [token.sym]: bal }));
      }
    } catch {
      setBalances(b => ({ ...b, [token.sym]: null }));
    }
  }, []);

  const refreshAll = useCallback(async (addrHex: string, initAddr: string) => {
    await Promise.all(FAUCET_TOKENS.map(t => refreshBalance(t, addrHex, initAddr)));
  }, [refreshBalance]);

  useEffect(() => {
    if (!hexAddr || !initiaAddress) { setBalances({}); return; }
    void refreshAll(hexAddr, initiaAddress);
  }, [hexAddr, initiaAddress, refreshAll]);

  const claimERC20 = async (token: FaucetToken) => {
    if (!initiaAddress || !hexAddr) { connect(); return; }

    const last    = cooldowns.current[token.sym] ?? 0;
    const elapsed = Date.now() - last;
    if (elapsed < COOLDOWN_MS) {
      append(`> ${token.sym} cooldown: ${Math.ceil((COOLDOWN_MS - elapsed) / 1000)}s remaining`);
      return;
    }

    setStates(s => ({ ...s, [token.sym]: "claiming" }));
    append(`> claim.start ${token.dripDisplay} ${token.sym} → ${initiaAddress.slice(0, 16)}…`);

    try {
      const input = encodeFunctionData({ abi: FAUCET_ABI, functionName: "faucet" });
      const msg   = buildMsgCall(initiaAddress, token.addr, input);

      const result = (await requestTxBlock({
        chainId: APPCHAIN_ID,
        messages: [msg],
      })) as { transactionHash?: string; txhash?: string } | undefined;

      const hash = result?.transactionHash ?? result?.txhash ?? "(submitted)";
      cooldowns.current[token.sym] = Date.now();
      setStates(s => ({ ...s, [token.sym]: "done" }));
      append(`> claim.ok ${token.dripDisplay} ${token.sym} · tx = ${hash}`);
      setTimeout(() => setStates(s => ({ ...s, [token.sym]: "idle" })), 4000);
      setTimeout(() => void refreshBalance(token, hexAddr, initiaAddress), 1500);
    } catch (e) {
      const msg = (e as Error).message?.slice(0, 120) ?? String(e);
    
      setStates(s => ({ ...s, [token.sym]: "err" }));
      append(`> claim.err ${token.sym}: ${msg}`);
    
      append(`> hint: claim ELT first to ensure sufficient gas fees`);
    
      setTimeout(() => setStates(s => ({ ...s, [token.sym]: "idle" })), 3000);
    }
  };

  const claimNativeELT = async (token: FaucetToken) => {
    if (!initiaAddress) { connect(); return; }

    const last    = cooldowns.current[token.sym] ?? 0;
    const elapsed = Date.now() - last;
    if (elapsed < COOLDOWN_MS) {
      append(`> ELT cooldown: ${Math.ceil((COOLDOWN_MS - elapsed) / 1000)}s remaining`);
      return;
    }

    setStates(s => ({ ...s, [token.sym]: "claiming" }));
    append(`> claim.start ${token.dripDisplay} ELT (native) → ${initiaAddress.slice(0, 16)}…`);

    try {
      const res = await fetch(`${FAUCET_SERVER_URL}/faucet/native`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ address: initiaAddress }),
      });
      const data = (await res.json()) as {
        ok: boolean;
        txhash?: string;
        error?: string;
        remaining_ms?: number;
      };

      if (!data.ok) {
        if (res.status === 429 && data.remaining_ms) {
          append(`> ELT server cooldown: ${Math.ceil(data.remaining_ms / 1000)}s remaining`);
          setStates(s => ({ ...s, [token.sym]: "idle" }));
          return;
        }
        throw new Error(data.error ?? "server error");
      }

      cooldowns.current[token.sym] = Date.now();
      setStates(s => ({ ...s, [token.sym]: "done" }));
      append(`> claim.ok ${token.dripDisplay} ELT · tx = ${data.txhash ?? ""}`);
      setTimeout(() => setStates(s => ({ ...s, [token.sym]: "idle" })), 4000);
      setTimeout(() => void refreshBalance(token, hexAddr ?? "", initiaAddress), 2000);
    } catch (e) {
      setStates(s => ({ ...s, [token.sym]: "err" }));
      const msg = (e as Error).message ?? String(e);
      const friendly =
        msg.includes("fetch") || msg.includes("network") || msg.includes("Failed")
          ? "faucet server offline — run: node faucet-server.mjs"
          : msg.slice(0, 120);
      append(`> claim.err ELT: ${friendly}`);
      setTimeout(() => setStates(s => ({ ...s, [token.sym]: "idle" })), 3000);
    }
  };

  const handleClaim = (token: FaucetToken) => {
    if (token.kind === "native") return claimNativeELT(token);
    return claimERC20(token);
  };

  return (
    <div className="space-y-10">
      <PageHeader
        module="module.04"
        title="/faucet"
        bootLine={
          isConnected
            ? `boot://faucet — ${initiaAddress?.slice(0, 20)}… · dispenser online`
            : "boot://faucet — testnet token dispenser · elite-1"
        }
        description="// claim testnet ELT, ETH and USDC on elite-1. tokens minted directly to your wallet. one claim per minute per token."
      />

      <section className="grid grid-cols-12 gap-5">

        {/* ── Left: Token claim table ──────────────────────────────────── */}
        <div className="col-span-12 lg:col-span-8 space-y-5">

          {/* Table header */}
          <div className="panel scanline-overlay overflow-hidden">
            {/* Column headers */}
            <div className="flex items-center gap-0 pl-5 pr-4 py-2.5 border-b border-foreground/8 bg-foreground/[0.02]">
              <div className="min-w-[100px] text-[9px] uppercase tracking-[0.3em] text-muted-foreground/50">token</div>
              <div className="hidden sm:block flex-1 px-4 text-[9px] uppercase tracking-[0.3em] text-muted-foreground/50">drip / claim</div>
              <div className="hidden md:block flex-1 px-4 text-[9px] uppercase tracking-[0.3em] text-muted-foreground/50">balance</div>
              <div className="hidden lg:block flex-1 px-2 text-[9px] uppercase tracking-[0.3em] text-muted-foreground/50">status</div>
              <div className="ml-auto text-[9px] uppercase tracking-[0.3em] text-muted-foreground/50">action</div>
            </div>

            {/* Token rows */}
            <div className="divide-y divide-foreground/[0.06]">
              {FAUCET_TOKENS.map((token) => (
                <TokenRow
                  key={token.sym}
                  token={token}
                  state={states[token.sym] ?? "idle"}
                  balance={balances[token.sym]}
                  isConnected={isConnected}
                  onClaim={() => void handleClaim(token)}
                />
              ))}
            </div>

            {/* Footer action */}
            {isConnected && hexAddr && initiaAddress && (
              <div className="border-t border-foreground/8 px-5 py-2.5 flex items-center justify-between bg-foreground/[0.01]">
                <span className="text-[10px] text-muted-foreground/40 font-mono">
                  chain: elite-1 · cooldown: 60s per token
                </span>
                <button
                  type="button"
                  onClick={() => void refreshAll(hexAddr, initiaAddress)}
                  className="text-[10px] uppercase tracking-[0.25em] text-muted-foreground/50 hover:text-foreground transition-colors duration-150 flex items-center gap-1.5"
                >
                  <span className="text-xs">↻</span> refresh
                </button>
              </div>
            )}
          </div>

          {/* Log terminal */}
          <div className="panel-inset overflow-hidden">
            <div className="flex items-center justify-between px-5 py-3 border-b border-foreground/8">
              <div className="flex items-center gap-2">
                <div className="flex gap-1.5">
                  <div className="h-2 w-2 rounded-full bg-foreground/15" />
                  <div className="h-2 w-2 rounded-full bg-foreground/15" />
                  <div className="h-2 w-2 rounded-full bg-foreground/15" />
                </div>
                <span className="text-[10px] uppercase tracking-[0.3em] text-muted-foreground/50 ml-1">
                  faucet.log
                </span>
              </div>
              <span className="text-[10px] font-mono text-muted-foreground/30">{log.length} lines</span>
            </div>
            <div className="px-5 py-3 max-h-[180px] overflow-y-auto font-mono text-[11px] leading-relaxed space-y-0.5 scrollbar-thin">
              {log.map((line, i) => (
                <div
                  key={i}
                  className={`transition-colors duration-100 ${
                    line.includes(".err") || line.includes("✕")
                      ? "text-destructive"
                      : line.includes(".ok") || line.includes("✓")
                      ? "text-foreground"
                      : "text-muted-foreground/50"
                  }`}
                >
                  {line}
                </div>
              ))}
              <div ref={logEndRef} />
            </div>
          </div>
        </div>

        {/* ── Right: Wallet sidebar ────────────────────────────────────── */}
        <aside className="col-span-12 lg:col-span-4 space-y-4">

          {/* Wallet card */}
          <div className="panel border-scan overflow-hidden">
            {/* Header */}
            <div className="flex items-center justify-between px-5 py-3.5 border-b border-foreground/8">
              <SectionLabel index="04.B" title="wallet" />
              <div className={`flex items-center gap-1.5 text-[10px] uppercase tracking-[0.2em] ${
                isConnected ? "text-foreground" : "text-muted-foreground/40"
              }`}>
                <span className={`inline-block h-1.5 w-1.5 rounded-full ${
                  isConnected ? "bg-foreground animate-pulse" : "bg-muted-foreground/30"
                }`} />
                {isConnected ? "online" : "offline"}
              </div>
            </div>

            <div className="px-5 py-4">
              {isConnected && initiaAddress ? (
                <div className="space-y-4">
                  {/* Addresses */}
                  <div className="space-y-2.5">
                    <div className="space-y-1">
                      <div className="text-[9px] uppercase tracking-[0.3em] text-muted-foreground/50">initia addr</div>
                      <div className="font-mono text-[11px] text-foreground/80 break-all leading-relaxed">
                        {initiaAddress}
                      </div>
                    </div>
                    {hexAddr && (
                      <div className="space-y-1">
                        <div className="text-[9px] uppercase tracking-[0.3em] text-muted-foreground/50">evm addr</div>
                        <div className="font-mono text-[11px] text-foreground/80 break-all leading-relaxed">
                          {hexAddr}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Divider */}
                  <div className="border-t border-foreground/8" />

                  {/* Balances */}
                  <div className="space-y-1">
                    <div className="text-[9px] uppercase tracking-[0.3em] text-muted-foreground/50 mb-2.5">balances</div>
                    {FAUCET_TOKENS.map(t => (
                      <div key={t.sym} className="flex items-center justify-between py-1.5 border-b border-foreground/[0.05] last:border-0">
                        <div className="flex items-center gap-2">
                          <span className="font-display text-sm opacity-60">{t.icon}</span>
                          <span className="text-[11px] font-mono text-muted-foreground">{t.sym}</span>
                        </div>
                        <span className="font-mono text-[12px]">
                          {balances[t.sym] != null
                            ? balances[t.sym]
                            : <span className="text-muted-foreground/30 animate-pulse">···</span>}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              ) : (
                <div className="space-y-4 py-2">
                  <div className="text-[11px] text-muted-foreground/50 font-mono leading-relaxed">
                    connect wallet to view balances and claim testnet tokens on elite-1.
                  </div>
                  <BrutalButton
                    variant="invert"
                    onClick={connect}
                    className="w-full justify-center"
                  >
                    ▶ connect wallet
                  </BrutalButton>
                </div>
              )}
            </div>
          </div>

          {/* Network info */}
          <div className="panel-flat overflow-hidden">
            <div className="px-5 py-3.5 space-y-2.5">
              <div className="text-[9px] uppercase tracking-[0.3em] text-muted-foreground/40 mb-3">network</div>
              {[
                { label: "chain", value: "elite-1" },
                { label: "rpc", value: JSON_RPC_URL.replace(/^https?:\/\//, "").slice(0, 24) + "…" },
                { label: "cooldown", value: "60s / token" },
              ].map(({ label, value }) => (
                <div key={label} className="flex items-center justify-between">
                  <span className="text-[10px] uppercase tracking-[0.2em] text-muted-foreground/40">{label}</span>
                  <span className="font-mono text-[11px] text-foreground/60">{value}</span>
                </div>
              ))}
            </div>
          </div>

          {/* Next step */}
          <div className="panel-flat px-5 py-4">
            <div className="text-[10px] font-mono text-muted-foreground/50 leading-relaxed">
              <span className="text-foreground/60">// next:</span>{" "}
              head to{" "}
              <a href="/swap" className="text-foreground/80 underline underline-offset-2 hover:text-foreground transition-colors">
                /swap
              </a>
              {" "}to trade your tokens on the local AMM.
            </div>
          </div>
        </aside>
      </section>
    </div>
  );
}