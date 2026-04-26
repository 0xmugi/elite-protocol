/**
 * usePointsData — points accounting for the ELITE MiniBank savings page.
 *
 * Points are calculated 100% from on-chain event history:
 *   totalPoints  — FIFO lot tracking across all Deposited / Withdrawn events
 *   pointsToday  — subset of totalPoints earned since the start of today (UTC)
 *   depositStreak— consecutive deposit-days derived from block timestamps
 *
 * Team-controlled knob (transparent to users):
 *   POINTS_PER_GAS_PER_DAY — set via VITE_POINTS_RATE in .env (default 10)
 */
import { useState, useEffect, useCallback, useRef } from "react";
import {
  readMiniBankHistory,
  JSON_RPC_URL,
  MINI_BANK_ADDRESS,
  MINI_BANK_ABI,
  bech32ToHexLower,
  NATIVE_DECIMALS,
} from "../lib/minibank";
import { createPublicClient, http, formatUnits } from "viem";
// ── Internal helpers ──────────────────────────────────────────────────────────
/** Parse a formatted GAS string to a float, returning 0 on failure. */
function parseGas(s: string): number {
  const n = parseFloat(s);
  return isFinite(n) ? n : 0;
}

// ── Config ────────────────────────────────────────────────────────────────────

export const POINTS_PER_GAS_PER_DAY: number =
  Number(import.meta.env.VITE_POINTS_RATE ?? 10);

/** How many top depositors to show. */
const LEADERBOARD_SIZE = 5;

/**
 * Known addresses for the testnet leaderboard.
 * In production, replace with an indexer query or event-sourced list.
 */
const KNOWN_ADDRESSES: string[] = [];

// Streak multiplier schedule: [minStreakDays, multiplier]
const MULTIPLIER_SCHEDULE: [number, number][] = [
  [0, 1.0],
  [3, 1.25],
  [7, 1.5],
  [14, 1.75],
  [30, 2.0],
];

// ── Types ─────────────────────────────────────────────────────────────────────

export type LeaderboardEntry = {
  address: string;
  points: number;
  balance: string;
  isMe: boolean;
};

export type PointsData = {
  totalPoints: number;
  pointsToday: number;
  projectedDaily: number;
  projected7d: number;
  projected30d: number;
  depositStreak: number;
  streakMultiplier: number;
  nextMilestone: { days: number; multiplier: number } | null;
  leaderboard: LeaderboardEntry[];
  rank: number | null;
  loading: boolean;
};

// ── Streak helpers ────────────────────────────────────────────────────────────

const STREAK_KEY = "minibank_deposit_streak_v2";

type StreakData = {
  count: number;
  lastDepositDate: string; // YYYY-MM-DD UTC
};

function todayUTCDate(): string {
  return new Date().toISOString().slice(0, 10);
}

function loadStreak(): StreakData {
  try {
    const raw = localStorage.getItem(STREAK_KEY);
    if (raw) return JSON.parse(raw) as StreakData;
  } catch {}
  return { count: 0, lastDepositDate: "" };
}

/**
 * Call after a deposit tx is confirmed.
 * Returns the new streak count so callers can log it immediately.
 */
export function recordDepositStreak(): number {
  const today = todayUTCDate();
  const data = loadStreak();
  if (data.lastDepositDate === today) return data.count; // already recorded

  const yesterday = new Date();
  yesterday.setUTCDate(yesterday.getUTCDate() - 1);
  const yISO = yesterday.toISOString().slice(0, 10);

  const newCount = data.lastDepositDate === yISO ? data.count + 1 : 1;
  try {
    localStorage.setItem(
      STREAK_KEY,
      JSON.stringify({ count: newCount, lastDepositDate: today }),
    );
  } catch {}
  return newCount;
}

/** Returns the streak multiplier for a given streak length. */
export function getStreakMultiplier(streak: number): number {
  let mult = 1.0;
  for (const [days, m] of MULTIPLIER_SCHEDULE) {
    if (streak >= days) mult = m;
  }
  return mult;
}

/** Returns the next multiplier milestone above the current streak, or null if at max. */
function getNextMilestone(
  streak: number,
): { days: number; multiplier: number } | null {
  for (const [days, m] of MULTIPLIER_SCHEDULE) {
    if (streak < days) return { days, multiplier: m };
  }
  return null;
}

/**
 * Derives streak from a sorted array of unique UTC deposit-date strings.
 * Counts consecutive days ending today-or-yesterday.
 */
function computeStreakFromDates(depositDates: string[]): number {
  const unique = Array.from(new Set(depositDates)).sort().reverse();
  if (unique.length === 0) return 0;

  let streak = 0;
  let cursor = new Date();
  cursor.setUTCHours(0, 0, 0, 0);

  for (const d of unique) {
    const date = new Date(d + "T00:00:00Z");
    const diffDays = Math.round(
      (cursor.getTime() - date.getTime()) / 86_400_000,
    );
    if (diffDays <= 1) {
      streak++;
      cursor = date;
    } else {
      break;
    }
  }
  return streak;
}

// ── FIFO points calculation ───────────────────────────────────────────────────

type HistoryEvent = {
  kind: "deposit" | "withdrawal";
  amount: string;      // formatted GAS string from readMiniBankHistory
  blockNumber: bigint;
  blockTimestamp?: number; // unix seconds
};

type Lot = {
  amount: number;      // remaining GAS (float, same units as the formatted string)
  depositedAt: number; // unix seconds
  multiplier: number;  // streak multiplier at time of deposit
};

const SECONDS_PER_DAY = 86_400;

/**
 * FIFO lot tracker: walks sorted events oldest→newest, accumulates points.
 * Each deposit opens a lot; each withdrawal drains lots FIFO.
 * Points = amount_GAS × days_held × RATE × multiplier
 *
 * Returns { totalPoints, pointsToday }
 */
function computePoints(
  events: HistoryEvent[],
  nowSeconds: number,
): { totalPoints: number; pointsToday: number } {
  const todayStartSeconds = nowSeconds - (nowSeconds % SECONDS_PER_DAY);

  // Sort oldest first
  const sorted = [...events].sort((a, b) =>
    a.blockNumber < b.blockNumber ? -1 : a.blockNumber > b.blockNumber ? 1 : 0,
  );

  const lots: Lot[] = [];
  let totalPoints = 0;
  let pointsToday = 0;

  function accrueForLot(lot: Lot, fromSeconds: number, untilSeconds: number) {
    if (untilSeconds <= fromSeconds || lot.amount <= 0) return;
    const daysHeld = (untilSeconds - fromSeconds) / SECONDS_PER_DAY;
    const pts = lot.amount * daysHeld * POINTS_PER_GAS_PER_DAY * lot.multiplier;
    totalPoints += pts;
    if (untilSeconds > todayStartSeconds) {
      const effectiveFrom = Math.max(fromSeconds, todayStartSeconds);
      const daysToday = (untilSeconds - effectiveFrom) / SECONDS_PER_DAY;
      pointsToday += lot.amount * daysToday * POINTS_PER_GAS_PER_DAY * lot.multiplier;
    }
  }

  for (const ev of sorted) {
    const evTime = ev.blockTimestamp ?? nowSeconds;
    const gasAmt = parseGas(ev.amount);

    if (ev.kind === "deposit") {
      const streak = loadStreak().count;
      lots.push({ amount: gasAmt, depositedAt: evTime, multiplier: getStreakMultiplier(streak) });
    } else {
      // Drain FIFO lots and accrue earned points up to withdrawal time
      let remaining = gasAmt;
      for (const lot of lots) {
        if (remaining <= 0 || lot.amount <= 0) continue;
        const drain = Math.min(remaining, lot.amount);
        accrueForLot({ ...lot, amount: drain }, lot.depositedAt, evTime);
        lot.amount -= drain;
        remaining -= drain;
      }
    }
  }

  // Accrue remaining open lots up to now
  for (const lot of lots) {
    if (lot.amount > 0) accrueForLot(lot, lot.depositedAt, nowSeconds);
  }

  return { totalPoints: Math.floor(totalPoints), pointsToday: Math.floor(pointsToday) };
}

// ── Leaderboard ───────────────────────────────────────────────────────────────

async function fetchLeaderboard(
  myAddress: string | undefined,
  myPoints: number,
  myBalance: string,
): Promise<{ entries: LeaderboardEntry[]; rank: number | null }> {
  const addrs = Array.from(
    new Set([...(myAddress ? [myAddress] : []), ...KNOWN_ADDRESSES]),
  );

  if (addrs.length === 0) {
    return {
      entries: myAddress
        ? [{ address: myAddress, points: myPoints, balance: myBalance, isMe: true }]
        : [],
      rank: myAddress ? 1 : null,
    };
  }

  const client = createPublicClient({ transport: http(JSON_RPC_URL) });
  const nowSeconds = Math.floor(Date.now() / 1000);

  const results = await Promise.allSettled(
    addrs.map(async (addr): Promise<LeaderboardEntry> => {
      const hex = bech32ToHexLower(addr);

      // Fetch balance
      const rawBal = (await client.readContract({
        address: MINI_BANK_ADDRESS,
        abi: MINI_BANK_ABI,
        functionName: "totalSavingsOf",
        args: [hex],
      })) as bigint;
      const balance = formatUnits(rawBal, NATIVE_DECIMALS);

      // Compute points from history
      let points = addr === myAddress ? myPoints : 0;
      if (addr !== myAddress) {
        try {
          const history = await readMiniBankHistory(addr, 50_000n);
          const evs: HistoryEvent[] = history.map((h) => ({
            kind: h.kind === "deposit" ? "deposit" : "withdrawal",
            amount: h.amount,
            blockNumber: h.blockNumber,
            blockTimestamp: h.blockTimestamp,
          }));
          ({ totalPoints: points } = computePoints(evs, nowSeconds));
        } catch {}
      }

      return { address: addr, points, balance, isMe: addr === myAddress };
    }),
  );

  const entries: LeaderboardEntry[] = results
    .filter(
      (r): r is PromiseFulfilledResult<LeaderboardEntry> =>
        r.status === "fulfilled",
    )
    .map((r) => r.value)
    .sort((a, b) => b.points - a.points)
    .slice(0, LEADERBOARD_SIZE);

  const rank =
    myAddress ? (entries.findIndex((e) => e.isMe) + 1) || null : null;

  return { entries, rank };
}

// ── Main hook ─────────────────────────────────────────────────────────────────

export function usePointsData(
  initiaAddress: string | undefined,
  vaultBalance: string | null,
): PointsData {
  const [data, setData] = useState<PointsData>({
    totalPoints: 0,
    pointsToday: 0,
    projectedDaily: 0,
    projected7d: 0,
    projected30d: 0,
    depositStreak: 0,
    streakMultiplier: 1.0,
    nextMilestone: null,
    leaderboard: [],
    rank: null,
    loading: true,
  });

  const prevBalance = useRef<string | null>(null);

  const refresh = useCallback(async () => {
    if (!initiaAddress || vaultBalance === null) {
      setData((s) => ({ ...s, loading: false }));
      return;
    }

    try {
      const nowSeconds = Math.floor(Date.now() / 1000);

      // Fetch history
      const history = await readMiniBankHistory(initiaAddress, 50_000n);

      // Map to HistoryEvent
      const events: HistoryEvent[] = history.map((h) => ({
        kind: h.kind === "deposit" ? "deposit" : "withdrawal",
        amount: h.amount,
        blockNumber: h.blockNumber,
        blockTimestamp: h.blockTimestamp,
      }));

      // Points (FIFO)
      const { totalPoints, pointsToday } = computePoints(
        events,
        nowSeconds,
      );

      // Deposit streak: derive from on-chain timestamps
      const depositEvents = events.filter((e) => e.kind === "deposit");
      const onChainDates = depositEvents
        .filter((e) => e.blockTimestamp != null)
        .map((e) =>
          new Date((e.blockTimestamp as number) * 1000)
            .toISOString()
            .slice(0, 10),
        );
      const onChainStreak = computeStreakFromDates(onChainDates);
      // Prefer localStorage (updated immediately after tx), fallback to on-chain
      const stored = loadStreak();
      const depositStreak =
        stored.count > 0 ? stored.count : onChainStreak;

      const streakMultiplier = getStreakMultiplier(depositStreak);
      const nextMilestone = getNextMilestone(depositStreak);

      // Projected points
      const bal = parseFloat(vaultBalance) || 0;
      const projectedDaily = Math.floor(
        bal * POINTS_PER_GAS_PER_DAY * streakMultiplier,
      );
      const projected7d = projectedDaily * 7;
      const projected30d = projectedDaily * 30;

      // Leaderboard
      const { entries: leaderboard, rank } = await fetchLeaderboard(
        initiaAddress,
        totalPoints,
        vaultBalance,
      );

      setData({
        totalPoints,
        pointsToday,
        projectedDaily,
        projected7d,
        projected30d,
        depositStreak,
        streakMultiplier,
        nextMilestone,
        leaderboard,
        rank,
        loading: false,
      });
    } catch (err) {
      console.error("[usePointsData]", err);
      setData((s) => ({ ...s, loading: false }));
    }
  }, [initiaAddress, vaultBalance]);

  // Refresh when balance changes (deposit/withdraw confirmed)
  useEffect(() => {
    if (vaultBalance !== prevBalance.current) {
      prevBalance.current = vaultBalance;
      refresh();
    }
  }, [vaultBalance, refresh]);

  // Refresh on mount and every 30s
  useEffect(() => {
    refresh();
    const id = setInterval(refresh, 30_000);
    return () => clearInterval(id);
  }, [refresh]);

  return data;
}