/**
 * Skip API swap helpers — quote + execute cross-chain swaps across the
 * Initia ecosystem (and beyond). Uses the public Skip Go API; no key required.
 *
 * Docs: https://docs.skip.build/go/general/getting-started
 */

const SKIP_BASE = "https://api.skip.build/v2";

export type ChainOption = {
  chainId: string;
  name: string;
  /** display token symbol */
  symbol: string;
  /** on-chain denom (e.g. uinit, untrn, GAS) */
  denom: string;
  decimals: number;
  /** human description shown in dropdown */
  hint?: string;
  /** optional logo URL shown in dropdown + selector */
  logo?: string;
  /** coingecko id for USD price lookup */
  coingeckoId?: string;
};

/**
 * Curated chain/token list for the swap dropdown. Only chains that Skip
 * supports for testnet/mainnet swaps are included. elite-1 is listed but
 * marked as "no DEX" — the UI will block swap there and suggest bridging.
 */
const REGISTRY_IMG = "https://registry.testnet.initia.xyz/images";

export const SWAP_CHAINS: ChainOption[] = [
  {
    chainId: "initiation-2",
    name: "Initia L1 (testnet)",
    symbol: "INIT",
    denom: "uinit",
    decimals: 6,
    hint: "interwoven hub · testnet",
    logo: `${REGISTRY_IMG}/INIT.png`,
    coingeckoId: "initia",
  },
  {
    chainId: "initiation-2",
    name: "Initia L1 · USDC (testnet)",
    symbol: "USDC",
    denom: "uusdc",
    decimals: 6,
    hint: "fake usdc on initia testnet",
    logo: `${REGISTRY_IMG}/USDC.png`,
    coingeckoId: "usd-coin",
  },
  {
    chainId: "initiation-2",
    name: "Initia L1 · ETH (testnet)",
    symbol: "ETH",
    denom: "ueth",
    decimals: 6,
    hint: "fake eth on initia testnet",
    logo: `${REGISTRY_IMG}/ETH.png`,
    coingeckoId: "ethereum",
  },
  {
    chainId: "initiation-2",
    name: "Initia L1 · TIA (testnet)",
    symbol: "TIA",
    denom: "utia",
    decimals: 6,
    hint: "fake tia on initia testnet",
    logo: `${REGISTRY_IMG}/TIA.png`,
    coingeckoId: "celestia",
  },
  {
    chainId: "inertiation-13",
    name: "Inertia (testnet L2)",
    symbol: "INIT",
    denom: "l2/9a832b0c7d5e0c523e2bba61afbe23c44cc6633a8ccbbed417b0eff18f11394c",
    decimals: 6,
    hint: "lending appchain",
    logo: `${REGISTRY_IMG}/INIT.png`,
    coingeckoId: "initia",
  },
  {
    chainId: "echelon-1",
    name: "Echelon (testnet L2)",
    symbol: "INIT",
    denom: "uinit",
    decimals: 6,
    hint: "money market",
    logo: `${REGISTRY_IMG}/INIT.png`,
    coingeckoId: "initia",
  },
  {
    chainId: "elite-1",
    name: "Elite (this rollup)",
    symbol: "ELT",
    denom: "GAS",
    decimals: 18,
    hint: "no DEX · bridge instead",
    logo: `${REGISTRY_IMG}/initia.png`,
  },
];

export function getChain(chainId: string): ChainOption | undefined {
  return SWAP_CHAINS.find((c) => c.chainId === chainId);
}

/** Skip route response (subset we actually use). */
export type SkipRoute = {
  amount_in: string;
  amount_out: string;
  estimated_amount_out?: string;
  estimated_route_duration_seconds?: number;
  swap_price_impact_percent?: string;
  txs_required: number;
  source_asset_chain_id: string;
  source_asset_denom: string;
  dest_asset_chain_id: string;
  dest_asset_denom: string;
  operations?: unknown[];
  warning?: { type?: string; message?: string };
};

export type QuoteResult =
  | { ok: true; route: SkipRoute }
  | { ok: false; error: string };

/** Convert human → micro using the chain's decimals. */
export function toBaseUnits(human: string, decimals: number): string {
  const trimmed = human.trim();
  if (!trimmed || isNaN(Number(trimmed))) return "0";
  const [whole, frac = ""] = trimmed.split(".");
  const padded = (frac + "0".repeat(decimals)).slice(0, decimals);
  const joined = `${whole}${padded}`.replace(/^0+(?=\d)/, "");
  return joined === "" ? "0" : joined;
}

/** Convert base units → human display. */
export function fromBaseUnits(base: string | bigint, decimals: number): string {
  try {
    const n = typeof base === "bigint" ? base : BigInt(base);
    const s = n.toString().padStart(decimals + 1, "0");
    const head = s.slice(0, -decimals);
    const tail = s.slice(-decimals).replace(/0+$/, "");
    return tail ? `${head}.${tail}` : head;
  } catch {
    return "0";
  }
}

/**
 * Quote a swap via Skip API.
 * Skip's `/fungible/route` returns the best route between two assets.
 */
export async function getSkipQuote(args: {
  amountInHuman: string;
  from: ChainOption;
  to: ChainOption;
  signal?: AbortSignal;
}): Promise<QuoteResult> {
  const { amountInHuman, from, to, signal } = args;
  const amountIn = toBaseUnits(amountInHuman, from.decimals);
  if (amountIn === "0") return { ok: false, error: "amount must be > 0" };
  if (from.chainId === to.chainId && from.denom === to.denom) {
    return { ok: false, error: "from and to are identical" };
  }

  try {
    const res = await fetch(`${SKIP_BASE}/fungible/route`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal,
// sesudahnya
body: JSON.stringify({
  amount_in: amountIn,
  source_asset_chain_id: from.chainId,
  source_asset_denom: from.denom,
  dest_asset_chain_id: to.chainId,
  dest_asset_denom: to.denom,
  cumulative_affiliate_fee_bps: "0",
  allow_unsafe: true,           // ← testnet: harga tidak mencerminkan real value
  smart_relay: true,
  smart_swap_options: { split_routes: true, evm_swaps: true },
  experimental_features: ["cctp", "hyperlane"],
}),
    });
    if (!res.ok) {
      const text = await res.text();
      // Skip returns rich JSON errors — try to parse for a friendly message.
      try {
        const j = JSON.parse(text) as { message?: string; details?: string };
        return { ok: false, error: j.message ?? j.details ?? `skip ${res.status}` };
      } catch {
        return { ok: false, error: `skip ${res.status}: ${text.slice(0, 120)}` };
      }
    }
    const route = (await res.json()) as SkipRoute;
    return { ok: true, route };
  } catch (e) {
    if ((e as Error).name === "AbortError") {
      return { ok: false, error: "aborted" };
    }
    return { ok: false, error: (e as Error).message };
  }
}

/**
 * Compute price (1 from = ? to) from a Skip route.
 */
export function computeRate(route: SkipRoute, from: ChainOption, to: ChainOption): string {
  const inHuman = Number(fromBaseUnits(route.amount_in, from.decimals));
  const outHuman = Number(fromBaseUnits(route.amount_out, to.decimals));
  if (!inHuman) return "—";
  return (outHuman / inHuman).toFixed(6);
}
