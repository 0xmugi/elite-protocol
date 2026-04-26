/**
 * Skip Go swap **execution**: fetches the signable cosmos messages from
 * `/fungible/msgs_direct`, hands them to InterwovenKit's `requestTxBlock`
 * for signing + broadcast, then polls `/tx/status` until each hop reaches
 * a terminal state.
 *
 * Skip's response shape (msgs[i].multi_chain_msg) bundles a JSON-encoded
 * `msg` plus a `msg_type_url`. InterwovenKit accepts those as
 * `{ typeUrl, value }` once we JSON-parse the inner string.
 *
 * Status polling is bounded (default 90 polls × 2s = 3 min). The hook
 * surfaces every state transition through a callback so the UI can show
 * a live trace.
 *
 * Fallback: after 10 consecutive 404s from Skip's status API, we verify
 * the tx directly on the chain's Cosmos LCD — handles testnet cases where
 * Skip's indexer is slow/missing for same-chain MsgExecute swaps.
 *
 * Native OP Bridge withdrawal (L2 → L1) is handled by executeOpWithdraw,
 * which bypasses Skip entirely and sends MsgInitiateTokenWithdrawal directly
 * on the opchild chain.
 */
import type { ChainOption } from "./skip-swap";
import { toBaseUnits } from "./skip-swap";

const SKIP_BASE = "https://api.skip.build/v2";

/** REST LCD endpoints per chainId — used as fallback when Skip's indexer returns 404. */
const REST_BY_CHAIN: Record<string, string> = {
  "initiation-2":   "https://rest.testnet.initia.xyz",
  "inertiation-13": "https://rest.testnet.inrt.fi",
  "echelon-1":      "https://rest.echelon-1.initia.xyz",
};

export type SkipMultiChainMsg = {
  multi_chain_msg: {
    chain_id: string;
    path: string[];
    msg: string; // JSON-encoded
    msg_type_url: string;
  };
};

export type SkipMsgsDirectResponse = {
  msgs: SkipMultiChainMsg[];
  txs: unknown[];
  min_amount_out: string;
  route?: unknown;
};

export type RequestTxBlockFn = (args: {
  chainId: string;
  messages: Array<{ typeUrl: string; value: Record<string, unknown> }>;
}) => Promise<unknown>;

/** Skip's tx-status response (subset). */
export type SkipTxStatus = {
  state:
    | "STATE_UNKNOWN"
    | "STATE_SUBMITTED"
    | "STATE_PENDING"
    | "STATE_RECEIVED"
    | "STATE_COMPLETED"
    | "STATE_COMPLETED_SUCCESS"
    | "STATE_COMPLETED_ERROR"
    | "STATE_ABANDONED"
    | "STATE_PENDING_ERROR"
    | string;
  status?: string;
  next_blocking_transfer?: { transfer_sequence_index?: number } | null;
  transfer_sequence?: unknown[];
  error?: { message?: string; code?: number } | null;
};

/** A signed+broadcast tx along with the chain it landed on (for explorer links). */
export type SkipTxRef = { chainId: string; txHash: string };

/**
 * Skip returns msg JSON with snake_case keys (e.g. `from_address`,
 * `timeout_height`, `revision_number`). The Cosmos JS proto encoder used
 * by InterwovenKit's signer expects **camelCase** field names that match
 * the generated proto interfaces. Without this conversion, numeric fields
 * land as `undefined` and the encoder throws "invalid uint32: undefined".
 */
function snakeToCamel(s: string): string {
  return s.replace(/_([a-z0-9])/g, (_, c: string) => c.toUpperCase());
}

export function snakeToCamelDeep<T>(input: T): T {
  if (Array.isArray(input)) {
    return input.map((v) => snakeToCamelDeep(v)) as unknown as T;
  }
  if (input && typeof input === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(input as Record<string, unknown>)) {
      out[snakeToCamel(k)] = snakeToCamelDeep(v);
    }
    return out as unknown as T;
  }
  return input;
}

function decodeBase64Bytes(value: string): Uint8Array {
  if (typeof globalThis.atob === "function") {
    const bin = globalThis.atob(value);
    return Uint8Array.from(bin, (c) => c.charCodeAt(0));
  }
  throw new Error("base64 decoder unavailable");
}

function normalizeSkipMsg(typeUrl: string, raw: Record<string, unknown>): Record<string, unknown> {
  const parsed = snakeToCamelDeep(raw) as Record<string, unknown>;

  if (typeUrl === "/initia.move.v1.MsgExecute") {
    return {
      ...parsed,
      args: Array.isArray(parsed.args)
        ? parsed.args.map((arg) => (typeof arg === "string" ? decodeBase64Bytes(arg) : arg))
        : [],
      typeArgs: Array.isArray(parsed.typeArgs) ? parsed.typeArgs : [],
    };
  }

  // IBC Transfer — timeout_height fields harus string (proto uint64)
  if (typeUrl === "/ibc.applications.transfer.v1.MsgTransfer") {
    const timeoutHeight = parsed.timeoutHeight as Record<string, unknown> | undefined;
    return {
      ...parsed,
      timeoutHeight: timeoutHeight
        ? {
            revisionNumber: String(timeoutHeight.revisionNumber ?? "0"),
            revisionHeight: String(timeoutHeight.revisionHeight ?? "0"),
          }
        : { revisionNumber: "0", revisionHeight: "0" },
      timeoutTimestamp: parsed.timeoutTimestamp != null
        ? String(parsed.timeoutTimestamp)
        : undefined,
    };
  }

  // OP Bridge deposit (L1 → L2)
  if (typeUrl === "/opinit.ophost.v1.MsgInitiateTokenDeposit") {
    const amt = parsed.amount as Record<string, unknown> | undefined;
    const rawBridgeId = parsed.bridgeId ?? parsed.bridge_id;
    const bridgeIdStr = String(rawBridgeId ?? "0").replace(/n$/, "");
    return {
      ...parsed,
      bridgeId: BigInt(bridgeIdStr),
      data: parsed.data ?? new Uint8Array(0),
      amount: amt
        ? { ...amt, amount: String(amt.amount ?? "0") }
        : undefined,
    };
  }

  return parsed;
}

const TERMINAL_STATES = new Set([
  "STATE_COMPLETED",
  "STATE_COMPLETED_SUCCESS",
  "STATE_COMPLETED_ERROR",
  "STATE_ABANDONED",
  "STATE_PENDING_ERROR",
]);

export function isTerminalState(state: string): boolean {
  return TERMINAL_STATES.has(state);
}

export function isSuccessState(state: string): boolean {
  return state === "STATE_COMPLETED" || state === "STATE_COMPLETED_SUCCESS";
}

/**
 * Fallback tx verification via Cosmos LCD.
 * Returns:
 *   true  — tx found and succeeded (code 0)
 *   false — tx found but failed (code non-zero)
 *   null  — tx not found yet, or chain not in REST_BY_CHAIN
 */
async function checkTxOnChain(
  chainId: string,
  txHash: string,
  signal?: AbortSignal,
): Promise<boolean | null> {
  const rest = REST_BY_CHAIN[chainId];
  if (!rest) return null;
  try {
    const res = await fetch(
      `${rest}/cosmos/tx/v1beta1/txs/${txHash}`,
      { signal },
    );
    if (!res.ok) return null;
    const json = (await res.json()) as {
      tx_response?: { code?: number };
    };
    const code = json.tx_response?.code ?? 0;
    return code === 0;
  } catch {
    return null;
  }
}

/**
 * Ask Skip for the signable msgs needed to swap `amountIn` of `from` into
 * `to`, delivering to `recipient` (defaults to sender on the dest chain).
 */
export async function getSkipMsgsDirect(args: {
  amountInHuman: string;
  from: ChainOption;
  to: ChainOption;
  /** map of chain_id → user's address on that chain (must be valid bech32) */
  chainIdsToAddresses: Record<string, string>;
  /** slippage % e.g. "1" for 1% */
  slippagePercent?: string;
  signal?: AbortSignal;
}): Promise<{ ok: true; data: SkipMsgsDirectResponse } | { ok: false; error: string }> {
  const {
    amountInHuman,
    from,
    to,
    chainIdsToAddresses,
    slippagePercent = "5",
    signal,
  } = args;
  const amountIn = toBaseUnits(amountInHuman, from.decimals);
  if (amountIn === "0") return { ok: false, error: "amount must be > 0" };

  try {
    const res = await fetch(`${SKIP_BASE}/fungible/msgs_direct`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      signal,
      body: JSON.stringify({
        source_asset_chain_id: from.chainId,
        source_asset_denom: from.denom,
        dest_asset_chain_id: to.chainId,
        dest_asset_denom: to.denom,
        amount_in: amountIn,
        chain_ids_to_addresses: chainIdsToAddresses,
        slippage_tolerance_percent: slippagePercent,
        smart_relay: true,
        smart_swap_options: { split_routes: true, evm_swaps: true },
        allow_unsafe: true,
      }),
    });
    if (!res.ok) {
      const text = await res.text();
      try {
        const j = JSON.parse(text) as { message?: string };
        return { ok: false, error: j.message ?? `skip ${res.status}` };
      } catch {
        return { ok: false, error: `skip ${res.status}: ${text.slice(0, 140)}` };
      }
    }
    const data = (await res.json()) as SkipMsgsDirectResponse;
    if (!data.msgs?.length) {
      return { ok: false, error: "skip returned no signable msgs" };
    }
    return { ok: true, data };
  } catch (e) {
    return { ok: false, error: (e as Error).message };
  }
}

/**
 * Poll Skip for one in-flight transaction until terminal or timeout.
 *
 * After 10 consecutive 404s (~20s), falls back to checking the tx directly
 * on the chain's Cosmos LCD. This resolves same-chain testnet swaps
 * (e.g. INIT→USDC on initiation-2) without waiting the full 3-min timeout
 * when Skip's indexer hasn't picked up the tx.
 */
export async function pollSkipTxStatus(args: {
  chainId: string;
  txHash: string;
  onTick?: (state: string, status?: string) => void;
  intervalMs?: number;
  maxPolls?: number;
  signal?: AbortSignal;
}): Promise<SkipTxStatus> {
  const { chainId, txHash, onTick, intervalMs = 2000, maxPolls = 90, signal } = args;

  const MAX_404_BEFORE_FALLBACK = 10;

  let last: SkipTxStatus = { state: "STATE_SUBMITTED" };
  let consecutive404 = 0;

  for (let i = 0; i < maxPolls; i++) {
    if (signal?.aborted) return last;
    try {
      const url = `${SKIP_BASE}/tx/status?chain_id=${encodeURIComponent(chainId)}&tx_hash=${encodeURIComponent(txHash)}`;
      const res = await fetch(url, { signal });
      if (res.ok) {
        consecutive404 = 0;
        last = (await res.json()) as SkipTxStatus;
        onTick?.(last.state, last.status);
        if (isTerminalState(last.state)) return last;
      } else if (res.status === 404) {
        consecutive404++;
        if (consecutive404 >= MAX_404_BEFORE_FALLBACK) {
          onTick?.(
            "STATE_PENDING",
            `skip indexer slow (${consecutive404}× 404) · checking chain directly…`,
          );
          const onChain = await checkTxOnChain(chainId, txHash, signal);
          if (onChain === true) {
            last = { state: "STATE_COMPLETED_SUCCESS" };
            onTick?.(last.state, "confirmed via lcd fallback ✓");
            return last;
          } else if (onChain === false) {
            last = {
              state: "STATE_COMPLETED_ERROR",
              error: { message: "tx failed on chain (non-zero code)" },
            };
            onTick?.(last.state);
            return last;
          }
          consecutive404 = MAX_404_BEFORE_FALLBACK - 3;
        }
      } else {
        const text = await res.text();
        last = { state: "STATE_PENDING_ERROR", error: { message: `skip ${res.status}: ${text.slice(0, 120)}` } };
        return last;
      }
    } catch (e) {
      if ((e as Error).name === "AbortError") return last;
    }
    await new Promise((r) => setTimeout(r, intervalMs));
  }

  onTick?.("STATE_PENDING", "poll timeout · final lcd check…");
  const onChainFinal = await checkTxOnChain(chainId, txHash, signal);
  if (onChainFinal === true) {
    return { state: "STATE_COMPLETED_SUCCESS" };
  }

  return last;
}

/**
 * Native OP Bridge withdrawal: L2 → L1.
 *
 * Sends MsgInitiateTokenWithdrawal on the opchild chain (e.g. inertiation-13)
 * directly — no Skip involved. The tx confirms in seconds on L2, but funds
 * arrive on L1 only after the bridge's finalization_period (bridge 1487 = 1h testnet).
 *
 * Proto: opinit.opchild.v1.MsgInitiateTokenWithdrawal
 *   sender  string  — L2 sender address
 *   to      string  — L1 recipient address
 *   amount  Coin    — { denom, amount (string) }
 *
 * No bridge_id needed — it's hardcoded in the opchild chain itself.
 */
export async function executeOpWithdraw(args: {
  amountInHuman: string;
  from: ChainOption;        // L2 chain, e.g. inertiation-13
  to: ChainOption;          // L1 chain, e.g. initiation-2 (used for recipient address lookup)
  chainIdsToAddresses: Record<string, string>;
  requestTxBlock: RequestTxBlockFn;
  onLog?: (line: string) => void;
  signal?: AbortSignal;
}): Promise<
  | { ok: true; finalStatus: SkipTxStatus; txHashes: SkipTxRef[] }
  | { ok: false; error: string; txHashes: SkipTxRef[] }
> {
  const { amountInHuman, from, to, chainIdsToAddresses, onLog } = args;
  const log = (s: string) => onLog?.(s);

  const senderAddress = chainIdsToAddresses[from.chainId];
  const recipientAddress = chainIdsToAddresses[to.chainId] ?? senderAddress;

  if (!senderAddress) {
    return { ok: false, error: `no address for L2 chain ${from.chainId}`, txHashes: [] };
  }

  const amountBase = toBaseUnits(amountInHuman, from.decimals);
  if (amountBase === "0") {
    return { ok: false, error: "amount must be > 0", txHashes: [] };
  }

  const msg = {
    sender: senderAddress,
    to: recipientAddress,
    amount: { denom: from.denom, amount: amountBase },
  };

  log(`> op-withdraw: ${amountInHuman} on ${from.chainId} → ${to.chainId}`);
  log(`> signing MsgInitiateTokenWithdrawal on ${from.chainId}…`);

  let result: unknown;
  try {
    console.log("[op-withdraw] msg:", JSON.stringify(msg, null, 2));
    result = await args.requestTxBlock({
      chainId: from.chainId,
      messages: [{ typeUrl: "/opinit.opchild.v1.MsgInitiateTokenWithdrawal", value: msg as Record<string, unknown> }],
    });
  } catch (e) {
    return { ok: false, error: `sign failed: ${(e as Error).message}`, txHashes: [] };
  }

  const r = result as Record<string, unknown> | undefined;
  const txHash =
    (r?.transactionHash as string | undefined) ??
    (r?.txhash as string | undefined) ??
    (r?.hash as string | undefined) ??
    "";

  if (!txHash) {
    log(`> tx submitted (no hash returned)`);
    return { ok: true, finalStatus: { state: "STATE_COMPLETED_SUCCESS" }, txHashes: [] };
  }

  const txRef: SkipTxRef = { chainId: from.chainId, txHash };
  log(`> tx ${txHash.slice(0, 10)}… submitted, confirming on L2…`);

  // Skip doesn't index L2 withdrawal txs — go straight to LCD
  const finalStatus = await pollSkipTxStatus({
    chainId: from.chainId,
    txHash,
    onTick: (state, status) => log(`> status: ${state}${status ? ` · ${status}` : ""}`),
    signal: args.signal,
  });

  if (!isSuccessState(finalStatus.state)) {
    return {
      ok: false,
      error: `withdrawal ended in ${finalStatus.error?.message ?? finalStatus.state}`,
      txHashes: [txRef],
    };
  }

  log(`> withdrawal tx ✓ — funds arrive on L1 after finalization_period (~1h on testnet)`);
  return { ok: true, finalStatus, txHashes: [txRef] };
}

/**
 * High-level orchestrator: request msgs → sign each (one tx per multi_chain_msg)
 * → poll Skip until terminal. Reports progress via `onLog`.
 *
 * Returns the final status of the **last** signed tx (which corresponds to
 * the destination hop in single-tx routes).
 */
export async function executeSkipSwap(args: {
  amountInHuman: string;
  from: ChainOption;
  to: ChainOption;
  chainIdsToAddresses: Record<string, string>;
  requestTxBlock: RequestTxBlockFn;
  slippagePercent?: string;
  onLog?: (line: string) => void;
  signal?: AbortSignal;
}): Promise<
  | { ok: true; finalStatus: SkipTxStatus; txHashes: SkipTxRef[] }
  | { ok: false; error: string; txHashes: SkipTxRef[] }
> {
  const { onLog } = args;
  const log = (s: string) => onLog?.(s);

  log("> requesting signable msgs from skip…");
  const msgsRes = await getSkipMsgsDirect(args);
  if (!msgsRes.ok) return { ok: false, error: msgsRes.error, txHashes: [] };

  const { msgs } = msgsRes.data;
  log(`> received ${msgs.length} signable msg(s)`);

  const txHashes: SkipTxRef[] = [];
  let lastStatus: SkipTxStatus = { state: "STATE_SUBMITTED" };

  for (let i = 0; i < msgs.length; i++) {
    const wrapper = msgs[i];
    const inner = wrapper.multi_chain_msg;
    let parsed: Record<string, unknown>;
    try {
      const raw = JSON.parse(inner.msg) as Record<string, unknown>;
      parsed = normalizeSkipMsg(inner.msg_type_url, raw);
    } catch {
      return { ok: false, error: `msg[${i}] is not valid JSON`, txHashes };
    }

    log(`> [${i + 1}/${msgs.length}] sign on ${inner.chain_id} (${inner.msg_type_url.split(".").pop()})…`);
    let result: unknown;
    try {
      console.log(`[skip-execute] msg[${i}] typeUrl:`, inner.msg_type_url);
      console.log(`[skip-execute] msg[${i}] raw JSON:`, inner.msg);
      console.log(
        `[skip-execute] msg[${i}] parsed:`,
        JSON.stringify(parsed, (_k, v) => (typeof v === "bigint" ? v.toString() : v), 2),
      );
      result = await args.requestTxBlock({
        chainId: inner.chain_id,
        messages: [{ typeUrl: inner.msg_type_url, value: parsed }],
      });
    } catch (e) {
      return { ok: false, error: `sign failed: ${(e as Error).message}`, txHashes };
    }

    const r = result as Record<string, unknown> | undefined;
    const txHash =
      (r?.transactionHash as string | undefined) ??
      (r?.txhash as string | undefined) ??
      (r?.hash as string | undefined) ??
      "";
    if (!txHash) {
      log(`> [${i + 1}/${msgs.length}] tx submitted (no hash returned)`);
      continue;
    }
    txHashes.push({ chainId: inner.chain_id, txHash });
    log(`> [${i + 1}/${msgs.length}] tx ${txHash.slice(0, 10)}… submitted, polling skip status…`);

    lastStatus = await pollSkipTxStatus({
      chainId: inner.chain_id,
      txHash,
      onTick: (state, status) => log(`> status: ${state}${status ? ` · ${status}` : ""}`),
      signal: args.signal,
    });

    if (!isSuccessState(lastStatus.state)) {
      const errMsg = lastStatus.error?.message ?? lastStatus.state;
      return { ok: false, error: `hop ${i + 1} ended in ${errMsg}`, txHashes };
    }
    log(`> [${i + 1}/${msgs.length}] hop ✓ ${lastStatus.state}`);
  }

  return { ok: true, finalStatus: lastStatus, txHashes };
}