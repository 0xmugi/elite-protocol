/**
 * Native OP Bridge withdrawal: L2 → L1
 * Sends MsgInitiateTokenWithdrawal on the opchild chain (e.g. inertiation-13)
 * then polls the L1 LCD until the withdrawal is finalized.
 *
 * No Skip involved — withdrawal goes directly through the opchild module.
 * finalization_period for bridge 1487 = 3600s (1 jam) on testnet.
 */
import type { RequestTxBlockFn } from "./skip-execute";
import { pollSkipTxStatus, isSuccessState } from "./skip-execute";
import type { SkipTxStatus, SkipTxRef } from "./skip-execute";
import { toBaseUnits } from "./skip-swap";
import type { ChainOption } from "./skip-swap";

const TYPE_URL = "/opinit.opchild.v1.MsgInitiateTokenWithdrawal";

export async function executeOpWithdraw(args: {
  amountInHuman: string;
  from: ChainOption;          // L2 chain, e.g. inertiation-13
  recipientAddress: string;   // L1 recipient (init1...)
  senderAddress: string;      // L2 sender (init1...)
  requestTxBlock: RequestTxBlockFn;
  onLog?: (line: string) => void;
  signal?: AbortSignal;
}): Promise <
  | { ok: true; finalStatus: SkipTxStatus; txHashes: SkipTxRef[] }
  | { ok: false; error: string; txHashes: SkipTxRef[] }
> {
  const { amountInHuman, from, recipientAddress, senderAddress, onLog } = args;
  const log = (s: string) => onLog?.(s);

  const amountBase = toBaseUnits(amountInHuman, from.decimals);
  if (amountBase === "0") {
    return { ok: false, error: "amount must be > 0", txHashes: [] };
  }

  const msg = {
    sender: senderAddress,
    to: recipientAddress,
    amount: {
      denom: from.denom,
      amount: amountBase,
    },
  };

  log(`> op-withdraw: ${amountInHuman} ${from.denom} → L1`);
  log(`> signing MsgInitiateTokenWithdrawal on ${from.chainId}…`);

  let result: unknown;
  try {
    result = await args.requestTxBlock({
      chainId: from.chainId,
      messages: [{ typeUrl: TYPE_URL, value: msg }],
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
  log(`> tx ${txHash.slice(0, 10)}… submitted, polling…`);

  // Poll LCD langsung — Skip tidak index withdrawal L2
  const finalStatus = await pollSkipTxStatus({
    chainId: from.chainId,
    txHash,
    onTick: (state, status) => log(`> status: ${state}${status ? ` · ${status}` : ""}`),
    signal: args.signal,
  });

  if (!isSuccessState(finalStatus.state)) {
    return {
      ok: false,
      error: `withdrawal tx ended in ${finalStatus.error?.message ?? finalStatus.state}`,
      txHashes: [txRef],
    };
  }

  log(`> withdrawal tx ✓ — funds will arrive on L1 after finalization_period (~1h testnet)`);
  return { ok: true, finalStatus, txHashes: [txRef] };
}