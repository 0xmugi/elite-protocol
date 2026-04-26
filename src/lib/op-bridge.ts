/**
 * OP Bridge helpers — bridge `uinit` from initiation-2 (Initia L1) into our
 * minievm appchain (`elite-1`) via the OP bridge id 1839.
 *
 * Uses the cosmos message `MsgInitiateTokenDeposit` from the `opinit` module.
 * After submission on L1, the executor (running locally) finalizes the deposit
 * on the rollup and the user's GAS balance increases.
 */

export const OP_BRIDGE_ID = (import.meta.env.VITE_OP_BRIDGE_ID ?? "1839") as string;
export const BRIDGE_SRC_CHAIN_ID = (import.meta.env.VITE_BRIDGE_SRC_CHAIN_ID ?? "initiation-2") as string;
export const BRIDGE_SRC_DENOM = (import.meta.env.VITE_BRIDGE_SRC_DENOM ?? "uinit") as string;
export const BRIDGE_SRC_DECIMALS = Number(import.meta.env.VITE_BRIDGE_SRC_DECIMALS ?? 6);

/** Convert a human amount (e.g. "1.5") to micro units (e.g. "1500000"). */
export function toMicroAmount(human: string, decimals = BRIDGE_SRC_DECIMALS): string {
  const [whole, frac = ""] = human.trim().split(".");
  const fracPadded = (frac + "0".repeat(decimals)).slice(0, decimals);
  const joined = `${whole}${fracPadded}`.replace(/^0+(?=\d)/, "");
  return joined === "" ? "0" : joined;
}

/**
 * Build a MsgInitiateTokenDeposit for the L1 OP bridge.
 *
 * @param senderInitiaAddress  bech32 address on initiation-2 (init1...)
 * @param toHexAddress         destination hex address on elite-1 (0x...)
 * @param microAmount          amount in micro denom (uinit)
 */
export function buildInitiateTokenDepositMsg(
  senderInitiaAddress: string,
  toHexAddress: string,
  microAmount: string,
) {
  return {
    typeUrl: "/opinit.ophost.v1.MsgInitiateTokenDeposit",
    value: {
      sender: senderInitiaAddress,
      // proto field is uint64 → MUST be bigint, not string. passing a string
      // makes the encoder iterate chars and overflow ("value … too large").
      bridgeId: BigInt(OP_BRIDGE_ID),
      to: toHexAddress,
      amount: { denom: BRIDGE_SRC_DENOM, amount: microAmount },
      data: new Uint8Array(),
    },
  };
}
