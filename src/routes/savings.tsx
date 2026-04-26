import { createFileRoute } from "@tanstack/react-router";
import { useCallback, useEffect, useState } from "react";
import { SectionLabel, BrutalButton } from "../components/Primitives";
import { PageHeader } from "../components/PageHeader";
import { useWallet } from "../hooks/useWallet";
import { useAutoConnectPrompt } from "../hooks/useAutoConnectPrompt";
import {
  buildDepositMsg,
  buildWithdrawMsg,
  buildWithdrawForMsg,
  buildSetOperatorMsg,
  readIsOperator,
  readMyBalance,
  APPCHAIN_ID,
  NATIVE_SYMBOL,
  MINI_BANK_ADDRESS,
} from "../lib/minibank";
import {
  usePointsData,
  recordDepositStreak,
  getStreakMultiplier,
  POINTS_PER_GAS_PER_DAY,
} from "../hooks/usePointsData";

export const Route = createFileRoute("/savings")({
  head: () => ({
    meta: [
      { title: "ELITE // savings — deposit & withdraw" },
      {
        name: "description",
        content:
          "Deposit native ELT into the MiniBank vault on the ELITE app-chain. Earn points for every GAS held.",
      },
      { property: "og:title", content: "ELITE // savings" },
      { property: "og:description", content: "On-chain savings vault. Earn points. Terminal UX." },
    ],
  }),
  component: SavingsPage,
});

function fmtPoints(n: number): string {
  if (n >= 1_000_000) return `${(n / 1_000_000).toFixed(2)}M`;
  if (n >= 1_000) return `${(n / 1_000).toFixed(1)}K`;
  return n.toLocaleString();
}

function StreakDots({ streak }: { streak: number }) {
  const days = ["M", "T", "W", "T", "F", "S", "S"];
  const active = Math.min(streak, 7);
  return (
    <div className="flex gap-1 mt-1">
      {days.map((d, i) => (
        <div
          key={i}
          className={`w-5 h-5 flex items-center justify-center text-[9px] border ${
            i < active
              ? "bg-foreground text-background border-foreground"
              : "border-foreground/30 text-muted-foreground"
          }`}
        >
          {d}
        </div>
      ))}
    </div>
  );
}

function PointsProjection({
  projectedDaily,
  projected7d,
  projected30d,
  streakMultiplier,
  nextMilestone,
}: {
  projectedDaily: number;
  projected7d: number;
  projected30d: number;
  streakMultiplier: number;
  nextMilestone: { days: number; multiplier: number } | null;
}) {
  return (
    <div className="space-y-1 border-t border-foreground/10 pt-3 mt-3">
      <div className="text-[10px] uppercase tracking-[0.3em] text-muted-foreground mb-2">
        points.projection
      </div>
      <div className="flex justify-between text-xs">
        <span className="text-muted-foreground">rate</span>
        <span className="font-mono">{POINTS_PER_GAS_PER_DAY} pts / GAS / day</span>
      </div>
      <div className="flex justify-between text-xs">
        <span className="text-muted-foreground">multiplier</span>
        <span className={streakMultiplier > 1 ? "text-yellow-500" : ""}>
          {streakMultiplier.toFixed(1)}x{streakMultiplier === 2.0 && " ★ max"}
        </span>
      </div>
      <div className="flex justify-between text-xs">
        <span className="text-muted-foreground">daily</span>
        <span>+{fmtPoints(projectedDaily)} pts</span>
      </div>
      <div className="flex justify-between text-xs">
        <span className="text-muted-foreground">7 days</span>
        <span>+{fmtPoints(projected7d)} pts</span>
      </div>
      <div className="flex justify-between text-xs">
        <span className="text-muted-foreground">30 days</span>
        <span>+{fmtPoints(projected30d)} pts</span>
      </div>
      {nextMilestone && (
        <div className="mt-2 text-[9px] uppercase tracking-[0.2em] text-yellow-500 border border-yellow-500/30 px-2 py-1">
          ↑ {nextMilestone.days}d streak → {nextMilestone.multiplier}x multiplier
        </div>
      )}
    </div>
  );
}

function Leaderboard({
  entries,
  myRank,
}: {
  entries: { address: string; points: number; balance: string; isMe: boolean }[];
  myRank: number | null;
}) {
  if (entries.length === 0) return null;
  return (
    <div className="panel">
      <div className="px-4 py-3 flex items-center justify-between">
        <SectionLabel index="01.B" title="leaderboard.points" />
        <span className="text-[10px] uppercase tracking-[0.3em] text-muted-foreground">
          {myRank ? `you: #${myRank}` : "by points"}
        </span>
      </div>
      <div>
        {entries.map((entry, i) => (
          <div
            key={entry.address}
            className={`flex items-center gap-3 px-4 py-2 text-xs border-t border-foreground/5 ${
              entry.isMe ? "bg-foreground/5 font-bold" : ""
            }`}
          >
            <span className="text-muted-foreground w-6 text-[10px]">#{i + 1}</span>
            <span className="flex-1 font-mono truncate">
              {entry.address.slice(0, 10)}…{entry.address.slice(-4)}
              {entry.isMe && (
                <span className="ml-2 text-[9px] uppercase tracking-[0.2em] opacity-60">◀ you</span>
              )}
            </span>
            <span className="text-right tabular-nums">{fmtPoints(entry.points)} pts</span>
          </div>
        ))}
      </div>
      <div className="px-4 py-2 border-t border-foreground/5">
        <div className="text-[9px] text-muted-foreground uppercase tracking-[0.2em]">
          // ranked by total points — longer hold + higher streak = more points
        </div>
      </div>
    </div>
  );
}

function SavingsPage() {
  const { isConnected, initiaAddress, connect, requestTxBlock, autoSign } = useWallet();
  useAutoConnectPrompt(true);
  const [tab, setTab] = useState<"deposit" | "withdraw">("deposit");
  const [amt, setAmt] = useState("");
  const [balance, setBalance] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [log, setLog] = useState<string[]>([]);

  const pushLog = useCallback((line: string) => {
    setLog((l) => [...l.slice(-6), `> ${line}`]);
  }, []);

  const refreshBalance = useCallback(async () => {
    if (!initiaAddress) return;
    try {
      const b = await readMyBalance(initiaAddress);
      setBalance(b);
    } catch (e) {
      pushLog(`balance.fetch() → ${(e as Error).message.slice(0, 60)}`);
    }
  }, [initiaAddress, pushLog]);

  useEffect(() => {
    if (!initiaAddress) { setBalance(null); return; }
    refreshBalance();
    const id = setInterval(refreshBalance, 10_000);
    return () => clearInterval(id);
  }, [initiaAddress, refreshBalance]);

  const pts = usePointsData(initiaAddress ?? undefined, balance);

  useEffect(() => {
    if (!pts.loading && pts.totalPoints > 0)
      pushLog(`points.total → ${fmtPoints(pts.totalPoints)} pts (${pts.streakMultiplier}x streak)`);
  }, [pts.loading]);

  useEffect(() => {
    if (!pts.loading && pts.rank !== null)
      pushLog(`leaderboard.rank → #${pts.rank} of ${pts.leaderboard.length}+ depositors`);
  }, [pts.loading]);

  const ensureOperatorApproved = useCallback(async (granteeBech32: string): Promise<boolean> => {
    if (!initiaAddress) return false;
    try {
      const already = await readIsOperator(initiaAddress, granteeBech32);
      if (already) return true;
      pushLog("operator.setup → requires one-time approval...");
      await requestTxBlock({ chainId: APPCHAIN_ID, messages: [buildSetOperatorMsg(initiaAddress, granteeBech32, true)] });
      pushLog("operator.approved → automatic withdraw ready");
      return true;
    } catch (e) {
      pushLog(`operator.setup.failed → ${(e as Error).message.slice(0, 60)}`);
      return false;
    }
  }, [initiaAddress, pushLog, requestTxBlock]);

  const handleSubmit = async () => {
    if (!isConnected || !initiaAddress) { connect(); return; }
    if (!amt || Number(amt) <= 0) { pushLog("amount.invalid → enter a positive number"); return; }

    setPending(true);
    pushLog(`${tab}.submit(${amt} ${NATIVE_SYMBOL})`);

    try {
      let msg: ReturnType<typeof buildDepositMsg>;

      if (tab === "deposit") {
        msg = buildDepositMsg(initiaAddress, amt);
      } else {
        const isAutoSignOn = autoSign?.isEnabledByChain?.[APPCHAIN_ID] ?? false;
        const granteeBech32 = autoSign?.granteeByChain?.[APPCHAIN_ID];
        if (isAutoSignOn && granteeBech32) {
          if (!(await ensureOperatorApproved(granteeBech32))) { pushLog("withdraw.cancelled → operator setup failed"); return; }
          msg = buildWithdrawForMsg(initiaAddress, granteeBech32, amt);
        } else {
          msg = buildWithdrawMsg(initiaAddress, amt);
        }
      }

      await requestTxBlock({ chainId: APPCHAIN_ID, messages: [msg] });
      pushLog(`${tab}.confirmed → tx settled`);

      if (tab === "deposit") {
        const newStreak = recordDepositStreak();
        pushLog(`streak.update → ${newStreak}d (${getStreakMultiplier(newStreak)}x multiplier)`);
      }

      setAmt("");
      refreshBalance();
    } catch (e) {
      pushLog(`${tab}.failed → ${(e as Error).message.slice(0, 80)}`);
    } finally {
      setPending(false);
    }
  };

  return (
    <div className="space-y-12">
      <PageHeader
        module="module.01"
        title="/savings"
        bootLine={
          MINI_BANK_ADDRESS
            ? `boot://savings — minibank @ ${MINI_BANK_ADDRESS.slice(0, 10)}…${MINI_BANK_ADDRESS.slice(-6)}`
            : "boot://savings — minibank contract not configured"
        }
        description={`// deposit native ${NATIVE_SYMBOL} into the MiniBank vault. earn ${POINTS_PER_GAS_PER_DAY} pts per GAS per day. streak = multiplier.`}
        aside={
          <div className="panel p-5 md:translate-y-4 border-scan">
            <div className="text-[10px] uppercase tracking-[0.3em] text-muted-foreground">your.balance</div>
            <div className="font-display text-5xl mt-2 break-all">
              {isConnected ? (balance ?? "…") : "n/a"}
            </div>
            <div className="text-[10px] uppercase tracking-[0.3em] text-muted-foreground mt-1">
              {isConnected ? NATIVE_SYMBOL : "connect wallet to view"}
            </div>
            {isConnected && !pts.loading && pts.totalPoints > 0 && (
              <div className="mt-3 flex items-center gap-3">
                <div className="border border-foreground/40 text-[9px] uppercase tracking-[0.25em] px-2 py-0.5">
                  {fmtPoints(pts.totalPoints)} pts
                </div>
                {pts.streakMultiplier > 1 && (
                  <span className="text-[9px] text-yellow-500 uppercase tracking-[0.2em]">
                    {pts.streakMultiplier}x streak
                  </span>
                )}
              </div>
            )}
          </div>
        }
      />

      {isConnected && (
        <section className="grid grid-cols-2 md:grid-cols-4 gap-2">
          <div className="panel p-4">
            <div className="text-[9px] uppercase tracking-[0.3em] text-muted-foreground">your.balance</div>
            <div className="font-display text-2xl mt-1 break-all">{balance ?? "…"}</div>
            <div className="text-[9px] text-muted-foreground mt-0.5 uppercase tracking-[0.2em]">{NATIVE_SYMBOL} in vault</div>
          </div>
          <div className="panel p-4">
            <div className="text-[9px] uppercase tracking-[0.3em] text-muted-foreground">total.points</div>
            <div className="font-display text-2xl mt-1">{pts.loading ? "…" : fmtPoints(pts.totalPoints)}</div>
            <div className="text-[9px] text-muted-foreground mt-0.5 uppercase tracking-[0.2em]">
              {pts.loading ? "—" : `+${fmtPoints(pts.pointsToday)} today`}
            </div>
          </div>
          <div className="panel p-4">
            <div className="text-[9px] uppercase tracking-[0.3em] text-muted-foreground">streak.multiplier</div>
            <div className={`font-display text-2xl mt-1 ${pts.streakMultiplier > 1 ? "text-yellow-500" : ""}`}>
              {pts.loading ? "…" : `${pts.streakMultiplier.toFixed(1)}x`}
            </div>
            <div className="text-[9px] text-muted-foreground mt-0.5 uppercase tracking-[0.2em]">
              {pts.nextMilestone
                ? `${pts.nextMilestone.days - pts.depositStreak}d to ${pts.nextMilestone.multiplier}x`
                : "★ max multiplier"}
            </div>
          </div>
          <div className="panel p-4">
            <div className="text-[9px] uppercase tracking-[0.3em] text-muted-foreground">deposit.streak</div>
            <div className="font-display text-2xl mt-1 text-yellow-500">{pts.depositStreak}d</div>
            <StreakDots streak={pts.depositStreak} />
          </div>
        </section>
      )}

      <section className="grid grid-cols-12 gap-4">
        <div className="col-span-12 lg:col-span-8 space-y-4">
          <div className="panel p-2">
            <div className="px-4 py-3 flex items-center justify-between">
              <SectionLabel index="01.A" title="console" />
              {isConnected && (
                <button onClick={refreshBalance} className="text-[10px] uppercase tracking-[0.3em] text-muted-foreground hover-invert px-2">
                  ↻ refresh
                </button>
              )}
            </div>
            <div className="px-4 py-8 font-mono text-xs text-muted-foreground space-y-1 min-h-[260px]">
              <div>{"> minibank.boot()"}</div>
              <div>{`> chain       = ${APPCHAIN_ID}`}</div>
              <div>{`> token       = ${NATIVE_SYMBOL}`}</div>
              <div>{`> points_rate = ${POINTS_PER_GAS_PER_DAY} pts/GAS/day`}</div>
              <div>{"> wallet  = "}{isConnected ? (initiaAddress ?? "—") : "<not connected>"}</div>
              <div>{"> autosign = "}{isConnected ? (autoSign?.isEnabledByChain?.[APPCHAIN_ID] ? "ON" : "OFF") : "—"}</div>
              {log.map((l, i) => <div key={i} className="text-foreground/80">{l}</div>)}
              {!isConnected && (
                <div className="pt-6">
                  <BrutalButton variant="invert" onClick={connect}>▶ connect wallet</BrutalButton>
                </div>
              )}
              <div className="animate-blink">_</div>
            </div>
          </div>
          {isConnected && <Leaderboard entries={pts.leaderboard} myRank={pts.rank} />}
        </div>

        <aside className="col-span-12 lg:col-span-4 panel-flat p-5 scanline-overlay">
          <div className="flex">
            {(["deposit", "withdraw"] as const).map((t) => (
              <button
                key={t}
                onClick={() => setTab(t)}
                className={`flex-1 py-2 text-[11px] uppercase tracking-[0.3em] ${tab === t ? "bg-foreground text-background" : "panel-inset"}`}
              >
                {t === "deposit" ? "▲ deposit" : "▼ withdraw"}
              </button>
            ))}
          </div>

          <div className="mt-6">
            <div className="text-[10px] uppercase tracking-[0.3em] text-muted-foreground">amount</div>
            <div className="mt-2 panel-inset p-3 flex items-baseline">
              <input
                value={amt}
                onChange={(e) => setAmt(e.target.value.replace(/[^\d.]/g, ""))}
                placeholder="0.00"
                disabled={pending}
                className="bg-transparent outline-none w-full font-display text-4xl placeholder:text-muted-foreground/40 disabled:opacity-50"
              />
              <span className="text-muted-foreground text-xs">{NATIVE_SYMBOL}</span>
            </div>
            <div className="flex justify-between mt-2 text-[10px] uppercase tracking-[0.25em] text-muted-foreground">
              <span>vault: {isConnected ? (balance ?? "…") : "n/a"}</span>
              {tab === "withdraw" && balance && (
                <button className="hover-invert px-1" onClick={() => setAmt(balance)} disabled={pending}>max</button>
              )}
            </div>
          </div>

          <div className="mt-4 space-y-1 text-xs">
            <div className="flex justify-between"><span className="text-muted-foreground">action</span><span>{tab}</span></div>
            <div className="flex justify-between"><span className="text-muted-foreground">chain</span><span>{APPCHAIN_ID}</span></div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">contract</span>
              <span className="truncate max-w-[140px]" title={MINI_BANK_ADDRESS}>
                {MINI_BANK_ADDRESS ? `${MINI_BANK_ADDRESS.slice(0, 8)}…` : "—"}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted-foreground">mode</span>
              <span>
                {tab === "withdraw" && autoSign?.isEnabledByChain?.[APPCHAIN_ID]
                  ? "withdrawFor (autosign)"
                  : tab === "withdraw" ? "withdraw (modal)" : "deposit"}
              </span>
            </div>
          </div>

          {isConnected && tab === "deposit" && !pts.loading && (
            <PointsProjection
              projectedDaily={pts.projectedDaily}
              projected7d={pts.projected7d}
              projected30d={pts.projected30d}
              streakMultiplier={pts.streakMultiplier}
              nextMilestone={pts.nextMilestone}
            />
          )}

          {isConnected && tab === "deposit" && pts.depositStreak > 0 && (
            <div className="mt-4 border-t border-foreground/10 pt-3">
              <div className="text-[9px] uppercase tracking-[0.2em] text-yellow-500 mt-1">
                {pts.depositStreak} day streak — {pts.streakMultiplier.toFixed(1)}x active
              </div>
            </div>
          )}

          <BrutalButton variant="invert" onClick={handleSubmit} className="w-full justify-center mt-6" disabled={pending}>
            {pending ? "⏳ pending…" : isConnected ? `⏎ confirm ${tab}` : "▶ connect to continue"}
          </BrutalButton>
          <div className="text-[10px] text-muted-foreground uppercase tracking-[0.25em] mt-3">
            // {isConnected ? "tx will be signed via interwovenkit" : "wallet required for on-chain action"}
          </div>
        </aside>
      </section>
    </div>
  );
}