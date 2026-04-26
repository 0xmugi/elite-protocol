/**
 * Generic balance reader for Initia ecosystem chains used by the swap UI.
 *
 * - Cosmos chains (initiation-2, inertia-2, echelon-1, etc.): hits the
 *   public LCD `/cosmos/bank/v1beta1/balances/{addr}/by_denom?denom=...`.
 * - elite-1 (our minievm rollup):
 *     - native ELT  → eth_getBalance via readNativeBalance()
 *     - ERC-20 (ETH, USDC, dll) → eth_call balanceOf()
 *
 * All amounts returned are HUMAN strings already divided by `decimals`.
 */
import { readNativeBalance } from "./minibank";

/** REST endpoints per chainId. */
const REST_BY_CHAIN: Record<string, string> = {
  "initiation-2":    "https://rest.testnet.initia.xyz",
  "inertiation-13":  "https://rest.testnet.inrt.fi",
  "echelon-1":       "https://rest.echelon-1.initia.xyz",
  "evm-1":           "https://rest.evm-1.testnet.initia.xyz",
  "move-1":          "https://rest.move-1.testnet.initia.xyz",
  "strat-testnet-1": "https://rest.strat-testnet-1.testnet.initia.xyz",
  "wasm-1":          "https://rest.wasm-1.testnet.initia.xyz",
};

const ELITE_CHAIN_ID = "elite-1";
const ELITE_RPC = "http://localhost:26657"; // ← sesuaikan jika beda

/** balanceOf(address) selector */
const BALANCE_OF_SELECTOR = "0x70a08231";

function fromBase(amount: string, decimals: number): string {
  try {
    const n = BigInt(amount);
    const s = n.toString().padStart(decimals + 1, "0");
    const head = s.slice(0, -decimals);
    const tail = s.slice(-decimals).replace(/0+$/, "");
    return tail ? `${head}.${tail}` : head;
  } catch {
    return "0";
  }
}

async function readERC20Balance(
  contractAddress: string,
  hexAddress: string,
  decimals: number,
): Promise<string> {
  const padded = hexAddress.toLowerCase().replace("0x", "").padStart(64, "0");
  const data = BALANCE_OF_SELECTOR + padded;

  try {
    const res = await fetch(ELITE_RPC, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        jsonrpc: "2.0",
        id: 1,
        method: "eth_call",
        params: [{ to: contractAddress, data }, "latest"],
      }),
    });
    const json = await res.json();
    const hex: string = json.result ?? "0x0";
    const amount = BigInt(hex === "0x" ? "0" : hex).toString();
    return fromBase(amount, decimals);
  } catch {
    return "0";
  }
}

export async function readChainBalance(args: {
  chainId: string;
  denom: string;
  decimals: number;
  initiaAddress: string | null;
  hexAddress?: string | null;
  signal?: AbortSignal;
}): Promise<string> {
  const { chainId, denom, decimals, initiaAddress, hexAddress, signal } = args;

  if (chainId === ELITE_CHAIN_ID) {
    if (!initiaAddress) return "0";
    return readNativeBalance(initiaAddress);
  }

  const rest = REST_BY_CHAIN[chainId];
  if (!rest || !initiaAddress) return "0";

  // cache-bust param supaya browser/CDN tidak return stale response
  const bust = `&_t=${Date.now()}`;
  const url = `${rest}/cosmos/bank/v1beta1/balances/${initiaAddress}/by_denom?denom=${encodeURIComponent(denom)}${bust}`;

  try {
    const res = await fetch(url, {
      signal,
      cache: "no-store",   // ← bypass browser HTTP cache
    });
    if (!res.ok) return "0";
    const json = (await res.json()) as { balance?: { amount?: string } };
    const amt = json.balance?.amount ?? "0";
    return fromBase(amt, decimals);
  } catch {
    void hexAddress;
    return "0";
  }
}