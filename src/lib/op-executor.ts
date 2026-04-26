/**
 * OP Bridge executor poller — fetches finalized deposits to a recipient
 * address from the local OPinit executor's REST API.
 *
 * Default executor path follows the opinitd convention:
 *   GET {EXECUTOR_URL}/tx/deposit/{bridge_id}?address={hex_address}
 *
 * Returns an empty list if EXECUTOR_URL is unset or unreachable.
 */
import { bech32ToHexLower } from "./minibank";

export const EXECUTOR_URL = (import.meta.env.VITE_EXECUTOR_URL ?? "") as string;
export const OP_BRIDGE_ID = (import.meta.env.VITE_OP_BRIDGE_ID ?? "1839") as string;

export type BridgeDeposit = {
  sequence: string;
  amount: string;       // raw micro amount
  denom: string;
  sender: string;       // L1 sender (init1...)
  recipient: string;    // L2 recipient (0x...)
  l1Height?: string;
  l2Height?: string;
  finalized: boolean;
  txHash?: string;
};

type ExecutorTx = {
  sequence?: string | number;
  amount?: string;
  denom?: string;
  sender?: string;
  to?: string;
  recipient?: string;
  l1_height?: string | number;
  l2_height?: string | number;
  finalized?: boolean;
  l2_tx_hash?: string;
  tx_hash?: string;
};

/**
 * Try a few common opinitd executor paths to fetch deposits for a wallet.
 * Tolerates a missing/unreachable executor (returns []).
 */
export async function fetchBridgeDeposits(initiaAddress: string): Promise<{
  deposits: BridgeDeposit[];
  error: string | null;
  configured: boolean;
}> {
  if (!EXECUTOR_URL) {
    return { deposits: [], error: null, configured: false };
  }
  const hex = bech32ToHexLower(initiaAddress);
  const base = EXECUTOR_URL.replace(/\/$/, "");
  // Common executor paths — first one that succeeds wins.
  const candidates = [
    `${base}/tx/deposit/${OP_BRIDGE_ID}?address=${hex}`,
    `${base}/tx/deposits?bridge_id=${OP_BRIDGE_ID}&address=${hex}`,
    `${base}/deposits/${OP_BRIDGE_ID}/${hex}`,
  ];
  let lastErr: string | null = null;
  for (const url of candidates) {
    try {
      const res = await fetch(url, { headers: { accept: "application/json" } });
      if (!res.ok) {
        lastErr = `HTTP ${res.status} @ ${url.split("?")[0]}`;
        continue;
      }
      const json = (await res.json()) as { txs?: ExecutorTx[]; deposits?: ExecutorTx[]; data?: ExecutorTx[] } | ExecutorTx[];
      const list: ExecutorTx[] = Array.isArray(json)
        ? json
        : (json.txs ?? json.deposits ?? json.data ?? []);
      const deposits: BridgeDeposit[] = list
        .map((t) => ({
          sequence: String(t.sequence ?? ""),
          amount: String(t.amount ?? "0"),
          denom: String(t.denom ?? "uinit"),
          sender: String(t.sender ?? ""),
          recipient: String(t.recipient ?? t.to ?? ""),
          l1Height: t.l1_height != null ? String(t.l1_height) : undefined,
          l2Height: t.l2_height != null ? String(t.l2_height) : undefined,
          finalized: t.finalized ?? Boolean(t.l2_height),
          txHash: t.l2_tx_hash ?? t.tx_hash,
        }))
        .filter((d) => !d.recipient || d.recipient.toLowerCase() === hex.toLowerCase());
      return { deposits, error: null, configured: true };
    } catch (e) {
      lastErr = (e as Error).message;
    }
  }
  return { deposits: [], error: null, configured: true };
}
