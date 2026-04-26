import { createFileRoute } from "@tanstack/react-router";
import { useEffect, useRef, useState, useCallback } from "react";
import { encodeFunctionData } from "viem";
import { SectionLabel, BrutalButton } from "../components/Primitives";
import { PageHeader } from "../components/PageHeader";
import { agentChat, type AgentMsg } from "../server/agent";
import { useWallet } from "../hooks/useWallet";
import { useBalances } from "../hooks/useBalances";
import {
  NATIVE_SYMBOL,
  APPCHAIN_ID,
  bech32ToHexLower,
  buildDepositMsg,
  buildWithdrawMsg,
  buildWithdrawForMsg,
} from "../lib/minibank";
import { loadChat, saveChat, clearChat, type StoredMsg } from "../lib/agent-storage";
import { recordDepositStreak, getStreakMultiplier } from "../hooks/usePointsData";

export const Route = createFileRoute("/ai")({
  head: () => ({
    meta: [
      { title: "ELITE // agent — operator console" },
      { name: "description", content: "Not a chatbot. An on-chain operator. Audits risk, drafts strategies, queues transactions." },
      { property: "og:title", content: "ELITE // agent" },
      { property: "og:description", content: "Command an AI operator across lending and swap." },
    ],
  }),
  component: AIPage,
});

// ─── Faucet config ─────────────────────────────────────────────────────────────

const ETH_CONTRACT =
  (import.meta.env.VITE_MOCK_ETH_CONTRACT as string | undefined) ??
  "0x653C9927c24AD6Fc3E8794a4a9e3B901202b9413";

const USDC_CONTRACT =
  (import.meta.env.VITE_MOCK_USDC_CONTRACT as string | undefined) ??
  "0x652De0008E725B787a88b1Ff9441d57fF430b32b";

const FAUCET_SERVER_URL =
  (import.meta.env.VITE_FAUCET_SERVER_URL as string | undefined) ?? "http://localhost:3030";

const FAUCET_ABI = [
  {
    name: "faucet",
    type: "function",
    stateMutability: "nonpayable",
    inputs: [],
    outputs: [],
  },
] as const;

const COOLDOWN_MS = 60_000;
const cooldowns: Record<string, number> = {};

// ─── Faucet claim functions ────────────────────────────────────────────────────

async function claimELT(initiaAddress: string): Promise<string> {
  const last = cooldowns["ELT"] ?? 0;
  const elapsed = Date.now() - last;
  if (elapsed < COOLDOWN_MS) {
    const secs = Math.ceil((COOLDOWN_MS - elapsed) / 1000);
    return `> ELT cooldown active. retry in ${secs}s.`;
  }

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
      const secs = Math.ceil(data.remaining_ms / 1000);
      return `> ELT server cooldown: retry in ${secs}s.`;
    }
    throw new Error(data.error ?? "faucet server error");
  }

  cooldowns["ELT"] = Date.now();
  return `> claim.ok 10 ELT · tx = ${data.txhash ?? "submitted"}\n> balance will update in ~5s.`;
}

async function claimERC20(
  sym: string,
  contractAddr: string,
  initiaAddress: string,
  requestTxBlock: (args: {
    chainId: string;
    messages: Array<{ typeUrl: string; value: Record<string, unknown> }>;
  }) => Promise<unknown>,
): Promise<string> {
  const last = cooldowns[sym] ?? 0;
  const elapsed = Date.now() - last;
  if (elapsed < COOLDOWN_MS) {
    const secs = Math.ceil((COOLDOWN_MS - elapsed) / 1000);
    return `> ${sym} cooldown active. retry in ${secs}s.`;
  }

  const input = encodeFunctionData({ abi: FAUCET_ABI, functionName: "faucet" });
  const msg = {
    typeUrl: "/minievm.evm.v1.MsgCall",
    value: {
      sender: initiaAddress.toLowerCase(),
      contractAddr,
      input,
      value: "0",
      accessList: [],
      authList: [],
    },
  };

  const result = (await requestTxBlock({
    chainId: APPCHAIN_ID,
    messages: [msg],
  })) as { transactionHash?: string; txhash?: string } | undefined;

  const hash = result?.transactionHash ?? result?.txhash ?? "submitted";
  cooldowns[sym] = Date.now();

  const drip = sym === "ETH" ? "1.0" : "1,000";
  return `> claim.ok ${drip} ${sym} · tx = ${hash}\n> balance will update in ~5s.`;
}

// ─── Detect faucet intent ──────────────────────────────────────────────────────

type FaucetIntent = "ELT" | "ETH" | "USDC" | null;

function detectFaucetIntent(text: string): FaucetIntent {
  const t = text.toLowerCase();
  if (!t.includes("faucet") && !t.includes("claim")) return null;
  if (t.includes("usdc")) return "USDC";
  if (t.includes("eth")) return "ETH";
  if (t.includes("elt") || t.includes("native") || t.includes("gas")) return "ELT";
  if (t.includes("faucet") || t.includes("claim")) return "ELT";
  return null;
}

// ─── Detect stake intent ───────────────────────────────────────────────────────

type StakeIntent = { action: "deposit" | "withdraw"; amount: string } | null;

function detectStakeIntent(text: string): StakeIntent {
  const t = text.toLowerCase().trim();

  // deposit / stake
  const depositMatch = t.match(/^(?:stake|deposit)\s+([\d.]+)\s*(?:elt|gas)?$/);
  if (depositMatch) return { action: "deposit", amount: depositMatch[1] };

  // withdraw / unstake
  const withdrawMatch = t.match(/^(?:unstake|withdraw)\s+([\d.]+)\s*(?:elt|gas)?$/);
  if (withdrawMatch) return { action: "withdraw", amount: withdrawMatch[1] };

  return null;
}

// ─── Storage ───────────────────────────────────────────────────────────────────

type Msg = StoredMsg;

const STORAGE_KEY = "elite.agent.console.v1";
const INITIAL: Msg[] = [
  { role: "sys", text: "agent.boot() · context: wallet not connected · awaiting intent" },
  { role: "agent", text: "ready. ask anything below. connect a wallet to enable faucet claims and transaction drafts." },
];

// ─── Quick prompts ─────────────────────────────────────────────────────────────

const PROMPTS = [
  { id: "F-01", label: "claim faucet ELT",  hint: "elite-1 · auto-claim" },
  { id: "F-02", label: "claim faucet ETH",  hint: "elite-1 · auto-claim" },
  { id: "F-03", label: "claim faucet USDC", hint: "elite-1 · auto-claim" },
  { id: "S-01", label: "stake 1 ELT",       hint: "minibank · autosign" },
  { id: "S-02", label: "stake 5 ELT",       hint: "minibank · autosign" },
  { id: "S-03", label: "unstake 1 ELT",     hint: "minibank · withdraw" },
  { id: "P-01", label: "audit my health factor",                     hint: "risk · read-only" },
  { id: "P-02", label: "what's the best stablecoin yield right now", hint: "strategy" },
  { id: "P-03", label: "draft a swap from INIT to USDC",             hint: "tx · sign required" },
];

// ─── Typewriter ────────────────────────────────────────────────────────────────

function useTypewriter(setMsgs: React.Dispatch<React.SetStateAction<Msg[]>>) {
  const rafRef = useRef<number | null>(null);
  return useCallback((full: string) => {
    if (rafRef.current) cancelAnimationFrame(rafRef.current);
    setMsgs((m) => [...m, { role: "agent", text: "" }]);
    const start = performance.now();
    const totalMs = Math.min(2200, 18 * full.length);
    const tick = (now: number) => {
      const t = Math.min(1, (now - start) / totalMs);
      const cut = Math.floor(full.length * t);
      setMsgs((m) => {
        const last = m[m.length - 1];
        if (!last || last.role !== "agent") return m;
        return [...m.slice(0, -1), { role: "agent", text: full.slice(0, cut) }];
      });
      if (t < 1) rafRef.current = requestAnimationFrame(tick);
    };
    rafRef.current = requestAnimationFrame(tick);
  }, [setMsgs]);
}

// ─── Message bubble ────────────────────────────────────────────────────────────

function MsgBubble({ msg, isLast }: { msg: Msg; isLast: boolean }) {
  const isUser  = msg.role === "user";
  const isAgent = msg.role === "agent";
  const isSys   = msg.role === "sys";

  if (isSys) {
    return (
      <div className="flex items-center gap-3 py-1">
        <div className="h-px flex-1 bg-foreground/8" />
        <span className="text-[9px] uppercase tracking-[0.3em] text-muted-foreground/40 font-mono shrink-0">
          {msg.text}
        </span>
        <div className="h-px flex-1 bg-foreground/8" />
      </div>
    );
  }

  return (
    <div className={`flex gap-3 ${isUser ? "flex-row-reverse" : "flex-row"}`}>
      <div className={`shrink-0 mt-0.5 text-[9px] uppercase tracking-[0.25em] font-mono pt-0.5 ${
        isUser ? "text-foreground/50" : "text-muted-foreground/40"
      }`}>
        {isUser ? "you" : "agt"}
      </div>
      <div className={`max-w-[85%] px-4 py-3 text-[12px] font-mono leading-relaxed whitespace-pre-line ${
        isUser
          ? "bg-foreground text-background"
          : "bg-foreground/[0.04] border border-foreground/10 text-foreground"
      } ${isLast && isAgent ? "border-foreground/20" : ""}`}>
        {msg.text}
        {isLast && isAgent && msg.text === "" && (
          <span className="inline-flex gap-1 ml-0.5">
            <span className="inline-block h-[11px] w-[7px] bg-current animate-blink" />
          </span>
        )}
      </div>
    </div>
  );
}

// ─── Main ──────────────────────────────────────────────────────────────────────

function AIPage() {
  const { address, initiaAddress, isConnected, short, requestTxBlock, autoSign } = useWallet();
  const { native, vault } = useBalances();
  const [msgs, setMsgs] = useState<Msg[]>(INITIAL);
  const [input, setInput] = useState("");
  const [busy, setBusy] = useState(false);
  const abortRef      = useRef<AbortController | null>(null);
  const scrollRef     = useRef<HTMLDivElement>(null);
  const userScrolled  = useRef(false);
  const prevMsgCount  = useRef(msgs.length);
  const reveal = useTypewriter(setMsgs);

  useEffect(() => { window.scrollTo({ top: 0, behavior: "instant" }); }, []);
  useEffect(() => { setMsgs(loadChat(STORAGE_KEY, INITIAL)); }, []);
  useEffect(() => { saveChat(STORAGE_KEY, msgs); }, [msgs]);

  useEffect(() => {
    const el = scrollRef.current;
    if (!el) return;
    if (msgs.length === prevMsgCount.current) return;
    prevMsgCount.current = msgs.length;
    if (!userScrolled.current) el.scrollTop = el.scrollHeight;
  }, [msgs]);

  const handleScroll = useCallback(() => {
    const el = scrollRef.current;
    if (!el) return;
    userScrolled.current = el.scrollHeight - el.scrollTop - el.clientHeight >= 60;
  }, []);

  const abort = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    setBusy(false);
    setMsgs((m) => [...m, { role: "sys", text: "aborted by user." }]);
  }, []);

  const clear = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    setBusy(false);
    clearChat(STORAGE_KEY);
    setMsgs(INITIAL);
  }, []);

  const send = useCallback(async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || busy) return;

    userScrolled.current = false;
    setMsgs((m) => [...m, { role: "user", text: trimmed }]);
    setInput("");
    setBusy(true);

    // ── Faucet auto-claim — intercept before LLM ──────────────────────
    const faucetToken = detectFaucetIntent(trimmed);
    if (faucetToken) {
      if (!isConnected || !initiaAddress) {
        setMsgs((m) => [...m, { role: "sys", text: "> wallet not connected. connect wallet to claim." }]);
        setBusy(false);
        return;
      }

      if ((faucetToken === "ETH" || faucetToken === "USDC") && (!native || Number(native) === 0)) {
        reveal(
          `> no ELT balance detected.\n> ELT is the gas token on elite-1.\n> claim ELT first — it's free and requires no gas.\n> then retry: claim faucet ${faucetToken}`
        );
        setBusy(false);
        return;
      }

      setMsgs((m) => [...m, { role: "sys", text: `> claiming ${faucetToken} from faucet…` }]);

      try {
        let result: string;
        if (faucetToken === "ELT") {
          result = await claimELT(initiaAddress);
        } else {
          const contract = faucetToken === "ETH" ? ETH_CONTRACT : USDC_CONTRACT;
          result = await claimERC20(faucetToken, contract, initiaAddress, requestTxBlock);
        }
        reveal(result);
      } catch (e) {
        const errMsg = e instanceof Error ? e.message : String(e);
        const friendly = errMsg.includes("fetch") || errMsg.includes("network") || errMsg.includes("Failed")
          ? `faucet server offline.\n> run: node faucet-server.mjs`
          : errMsg.includes("out of gas") || errMsg.includes("insufficient")
          ? `out of gas. claim ELT first — it's the gas token on elite-1.`
          : errMsg.slice(0, 140);
        reveal(`> claim.err ${faucetToken}: ${friendly}`);
      } finally {
        setBusy(false);
      }
      return;
    }

    // ── MiniBank stake/unstake — intercept before LLM ─────────────────
    const stakeIntent = detectStakeIntent(trimmed);
    if (stakeIntent) {
      if (!isConnected || !initiaAddress) {
        setMsgs((m) => [...m, { role: "sys", text: "> wallet not connected. connect wallet to stake." }]);
        setBusy(false);
        return;
      }

      // Cek balance cukup untuk deposit
      if (stakeIntent.action === "deposit" && (!native || Number(native) < Number(stakeIntent.amount))) {
        reveal(
          `> insufficient ELT balance.\n> wallet: ${native ?? "0"} ELT · requested: ${stakeIntent.amount} ELT\n> claim faucet ELT to top up.`
        );
        setBusy(false);
        return;
      }

      // Cek vault balance cukup untuk withdraw
      if (stakeIntent.action === "withdraw" && (!vault || Number(vault) < Number(stakeIntent.amount))) {
        reveal(
          `> insufficient vault balance.\n> vault: ${vault ?? "0"} ELT · requested: ${stakeIntent.amount} ELT`
        );
        setBusy(false);
        return;
      }

      setMsgs((m) => [...m, { role: "sys", text: `> minibank.${stakeIntent.action}(${stakeIntent.amount} ${NATIVE_SYMBOL})…` }]);

      try {
        let msg: ReturnType<typeof buildDepositMsg>;

        if (stakeIntent.action === "deposit") {
          msg = buildDepositMsg(initiaAddress, stakeIntent.amount);
        } else {
          const isAutoSignOn = autoSign?.isEnabledByChain?.[APPCHAIN_ID] ?? false;
          const granteeBech32 = autoSign?.granteeByChain?.[APPCHAIN_ID];
          if (isAutoSignOn && granteeBech32) {
            msg = buildWithdrawForMsg(initiaAddress, granteeBech32, stakeIntent.amount);
          } else {
            msg = buildWithdrawMsg(initiaAddress, stakeIntent.amount);
          }
        }

        const result = (await requestTxBlock({
          chainId: APPCHAIN_ID,
          messages: [msg],
        })) as { transactionHash?: string; txhash?: string } | undefined;

        const hash = result?.transactionHash ?? result?.txhash ?? "submitted";

        if (stakeIntent.action === "deposit") {
          const newStreak = recordDepositStreak();
          const mult = getStreakMultiplier(newStreak);
          reveal(
            `> deposit.ok ${stakeIntent.amount} ${NATIVE_SYMBOL} · tx = ${hash}\n` +
            `> streak = ${newStreak}d · multiplier = ${mult}x\n` +
            `> balance will update in ~5s.`
          );
        } else {
          reveal(
            `> withdraw.ok ${stakeIntent.amount} ${NATIVE_SYMBOL} · tx = ${hash}\n` +
            `> balance will update in ~5s.`
          );
        }
      } catch (e) {
        const errMsg = e instanceof Error ? e.message : String(e);
        const friendly =
          errMsg.includes("insufficient") || errMsg.includes("out of gas")
            ? `insufficient balance or gas. check your ELT balance first.`
            : errMsg.includes("rejected") || errMsg.includes("denied")
            ? `tx rejected by user.`
            : errMsg.slice(0, 140);
        reveal(`> ${stakeIntent.action}.err: ${friendly}`);
      } finally {
        setBusy(false);
      }
      return;
    }

    // ── Normal LLM flow ───────────────────────────────────────────────
    const history: AgentMsg[] = msgs
      .filter((m) => m.role !== "sys")
      .map((m) => ({ role: m.role === "agent" ? "assistant" : "user", content: m.text }));
    history.push({ role: "user", content: trimmed });

    const ctrl = new AbortController();
    abortRef.current = ctrl;

    try {
      const { text: reply } = await agentChat({
        data: {
          messages: history,
          wallet: {
            address,
            initiaAddress,
            isConnected,
            nativeBalance: native,
            vaultBalance: vault,
            nativeSymbol: NATIVE_SYMBOL,
          },
        },
        signal: ctrl.signal,
      });
      if (ctrl.signal.aborted) return;
      reveal(reply);
    } catch (e) {
      if (ctrl.signal.aborted) return;
      const errMsg = e instanceof Error ? e.message : "unknown error";
      setMsgs((m) => [...m, { role: "sys", text: `err: ${errMsg}` }]);
    } finally {
      if (abortRef.current === ctrl) abortRef.current = null;
      setBusy(false);
    }
  }, [busy, msgs, address, initiaAddress, isConnected, native, vault, reveal, requestTxBlock, autoSign]);

  const handleKey = useCallback((e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      void send(input);
    }
  }, [send, input]);

  return (
    <div className="space-y-10">
      <PageHeader
        module="module.04"
        title="/agent"
        bootLine="boot://agent — llm online · context: wallet + conversation"
        description="// not a chatbot. an operator console. you give intent. it returns simulations, risk audits, and signed-ready transactions."
      />

      <div className="grid grid-cols-12 gap-5">

        {/* ── Console ─────────────────────────────────────────────────── */}
        <section className="col-span-12 lg:col-span-8 flex flex-col" style={{ height: 640 }}>
          <div className="panel flex flex-col h-full overflow-hidden">

            {/* Terminal chrome */}
            <div className="flex items-center justify-between px-5 py-3 border-b border-foreground/10 bg-foreground/[0.03] shrink-0">
              <div className="flex items-center gap-3">
                <div className="flex gap-1.5">
                  <div className="h-2 w-2 rounded-full bg-foreground/15" />
                  <div className="h-2 w-2 rounded-full bg-foreground/15" />
                  <div className="h-2 w-2 rounded-full bg-foreground/15" />
                </div>
                <span className="text-[10px] uppercase tracking-[0.3em] text-muted-foreground/60 font-mono">
                  console.tty1
                </span>
              </div>
              <div className="flex items-center gap-4">
                <button
                  onClick={clear}
                  className="text-[10px] uppercase tracking-[0.25em] text-muted-foreground/40 hover:text-foreground transition-colors duration-150"
                >
                  clear session
                </button>
                <div className={`flex items-center gap-1.5 text-[10px] uppercase tracking-[0.2em] font-mono ${
                  isConnected ? "text-foreground/70" : "text-muted-foreground/30"
                }`}>
                  <span className={`inline-block h-1.5 w-1.5 rounded-full ${
                    isConnected ? "bg-foreground animate-pulse" : "bg-muted-foreground/25"
                  }`} />
                  {isConnected ? short : "no wallet"}
                </div>
              </div>
            </div>

            {/* Messages */}
            <div
              ref={scrollRef}
              onScroll={handleScroll}
              className="flex-1 overflow-y-auto px-5 py-4 space-y-3 scanline-overlay scroll-smooth"
            >
              {msgs.map((m, i) => (
                <MsgBubble key={i} msg={m} isLast={i === msgs.length - 1} />
              ))}
              {busy && (msgs[msgs.length - 1]?.role !== "agent" || msgs[msgs.length - 1]?.text === "") && (
                <div className="flex gap-3">
                  <div className="text-[9px] uppercase tracking-[0.25em] font-mono text-muted-foreground/40 pt-0.5">agt</div>
                  <div className="px-4 py-3 bg-foreground/[0.04] border border-foreground/10">
                    <span className="inline-flex gap-1 items-center">
                      <span className="inline-block h-[10px] w-[6px] bg-foreground/40 animate-blink" />
                      <span className="inline-block h-[10px] w-[6px] bg-foreground/40 animate-blink" style={{ animationDelay: "0.15s" }} />
                      <span className="inline-block h-[10px] w-[6px] bg-foreground/40 animate-blink" style={{ animationDelay: "0.3s" }} />
                    </span>
                  </div>
                </div>
              )}
            </div>

            {/* Input */}
            <div className="shrink-0 border-t border-foreground/10 bg-foreground/[0.02]">
              <div className="flex items-end gap-0">
                <span className="px-4 py-3.5 text-[11px] text-muted-foreground/40 font-mono shrink-0 select-none">$</span>
                <textarea
                  value={input}
                  onChange={(e) => setInput(e.target.value)}
                  onKeyDown={handleKey}
                  disabled={busy}
                  rows={1}
                  placeholder={
                    isConnected
                      ? "stake 5 ELT · claim faucet ELT · ask anything"
                      : "connect wallet to enable staking, faucet claims, and tx drafts"
                  }
                  className="flex-1 bg-transparent outline-none text-[12px] font-mono placeholder:text-muted-foreground/30 disabled:opacity-40 resize-none py-3 pr-2 leading-relaxed"
                  style={{ minHeight: 44, maxHeight: 120 }}
                />
                <div className="flex items-center gap-2 px-3 py-2.5 shrink-0">
                  {busy ? (
                    <button
                      type="button"
                      onClick={abort}
                      className="text-[10px] uppercase tracking-[0.2em] border border-destructive/50 text-destructive px-3 py-1.5 hover:bg-destructive/10 transition-colors duration-150"
                    >
                      ■ abort
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => void send(input)}
                      disabled={!input.trim()}
                      className="text-[10px] uppercase tracking-[0.2em] bg-foreground text-background px-4 py-1.5 disabled:opacity-25 hover:opacity-80 transition-opacity duration-150"
                    >
                      exec ⏎
                    </button>
                  )}
                </div>
              </div>
            </div>
          </div>
        </section>

        {/* ── Sidebar ──────────────────────────────────────────────────── */}
        <aside className="col-span-12 lg:col-span-4 space-y-4">

          {/* MiniBank stake shortcuts */}
          <div className="panel overflow-hidden">
            <div className="px-5 py-3.5 border-b border-foreground/8">
              <SectionLabel index="04.A" title="minibank · stake" />
            </div>
            <div className="divide-y divide-foreground/[0.06]">
              {PROMPTS.filter(p => p.id.startsWith("S-")).map((p) => (
                <button
                  key={p.id}
                  onClick={() => void send(p.label)}
                  disabled={busy}
                  className="w-full text-left px-5 py-3.5 group hover:bg-foreground hover:text-background transition-colors duration-150 disabled:opacity-40"
                >
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-[9px] uppercase tracking-[0.3em] text-muted-foreground/40 group-hover:text-background/50 transition-colors duration-150 font-mono">
                      {p.id}
                    </span>
                    <span className="text-[9px] uppercase tracking-[0.25em] text-muted-foreground/40 group-hover:text-background/50 transition-colors duration-150">
                      {p.hint}
                    </span>
                  </div>
                  <div className="font-mono text-[12px] text-foreground/80 group-hover:text-background transition-colors duration-150">
                    ◆ {p.label}
                  </div>
                </button>
              ))}
            </div>
          </div>

          {/* Faucet quick claims */}
          <div className="panel overflow-hidden">
            <div className="px-5 py-3.5 border-b border-foreground/8">
              <SectionLabel index="04.B" title="faucet · elite-1" />
            </div>
            <div className="divide-y divide-foreground/[0.06]">
              {PROMPTS.filter(p => p.id.startsWith("F-")).map((p) => (
                <button
                  key={p.id}
                  onClick={() => void send(p.label)}
                  disabled={busy}
                  className="w-full text-left px-5 py-3.5 group hover:bg-foreground hover:text-background transition-colors duration-150 disabled:opacity-40"
                >
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-[9px] uppercase tracking-[0.3em] text-muted-foreground/40 group-hover:text-background/50 transition-colors duration-150 font-mono">
                      {p.id}
                    </span>
                    <span className="text-[9px] uppercase tracking-[0.25em] text-muted-foreground/40 group-hover:text-background/50 transition-colors duration-150">
                      {p.hint}
                    </span>
                  </div>
                  <div className="font-mono text-[12px] text-foreground/80 group-hover:text-background transition-colors duration-150">
                    ⏎ {p.label}
                  </div>
                </button>
              ))}
            </div>
          </div>

          {/* Strategy prompts */}
          <div className="panel overflow-hidden">
            <div className="px-5 py-3.5 border-b border-foreground/8">
              <SectionLabel index="04.C" title="quick prompts" />
            </div>
            <div className="divide-y divide-foreground/[0.06]">
              {PROMPTS.filter(p => p.id.startsWith("P-")).map((p) => (
                <button
                  key={p.id}
                  onClick={() => void send(p.label)}
                  disabled={busy}
                  className="w-full text-left px-5 py-3.5 group hover:bg-foreground hover:text-background transition-colors duration-150 disabled:opacity-40"
                >
                  <div className="flex items-center justify-between mb-1">
                    <span className="text-[9px] uppercase tracking-[0.3em] text-muted-foreground/40 group-hover:text-background/50 transition-colors duration-150 font-mono">
                      {p.id}
                    </span>
                    <span className="text-[9px] uppercase tracking-[0.25em] text-muted-foreground/40 group-hover:text-background/50 transition-colors duration-150">
                      {p.hint}
                    </span>
                  </div>
                  <div className="font-mono text-[12px] text-foreground/80 group-hover:text-background transition-colors duration-150">
                    › {p.label}
                  </div>
                </button>
              ))}
            </div>
          </div>

          {/* Session info */}
          <div className="panel-inset overflow-hidden">
            <div className="px-5 py-3.5 border-b border-foreground/8">
              <div className="text-[10px] uppercase tracking-[0.3em] text-muted-foreground/50">session</div>
            </div>
            <div className="px-5 py-4 space-y-2">
              {[
                { label: "messages",  value: String(msgs.length) },
                { label: "persisted", value: "localStorage" },
                { label: "wallet",    value: isConnected ? "linked" : "none" },
                { label: "model",     value: "llm online" },
              ].map(({ label, value }) => (
                <div key={label} className="flex items-center justify-between">
                  <span className="text-[10px] uppercase tracking-[0.2em] text-muted-foreground/40">{label}</span>
                  <span className="font-mono text-[11px] text-foreground/60">{value}</span>
                </div>
              ))}
            </div>
            <div className="px-5 pb-4">
              <BrutalButton className="w-full justify-center text-[11px]" onClick={clear}>
                ▶ clear session
              </BrutalButton>
            </div>
          </div>

          {/* Wallet context */}
          {isConnected && (
            <div className="panel-flat overflow-hidden">
              <div className="px-5 py-3.5 space-y-2.5">
                <div className="text-[9px] uppercase tracking-[0.3em] text-muted-foreground/40 mb-3">wallet context</div>
                {[
                  { label: "addr",   value: short ?? "—" },
                  { label: NATIVE_SYMBOL, value: native ?? "—" },
                  { label: "vault",  value: vault ?? "—" },
                  { label: "autosign", value: autoSign?.isEnabledByChain?.[APPCHAIN_ID] ? "ON" : "OFF" },
                ].map(({ label, value }) => (
                  <div key={label} className="flex items-center justify-between">
                    <span className="text-[10px] uppercase tracking-[0.2em] text-muted-foreground/40">{label}</span>
                    <span className="font-mono text-[11px] text-foreground/60">{value}</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Next step */}
          <div className="panel-flat px-5 py-4">
            <div className="text-[10px] font-mono text-muted-foreground/50 leading-relaxed">
              <span className="text-foreground/60">// next:</span>{" "}
              head to{" "}
              <a href="/swap" className="text-foreground/80 underline underline-offset-2 hover:text-foreground transition-colors">/swap</a>
              {" "}or{" "}
              <a href="/faucet" className="text-foreground/80 underline underline-offset-2 hover:text-foreground transition-colors">/faucet</a>
              {" "}to take action on-chain.
            </div>
          </div>
        </aside>
      </div>
    </div>
  );
}