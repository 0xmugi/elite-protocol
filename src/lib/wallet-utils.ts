/**
 * Wallet utility helpers — framework-agnostic.
 * Used by the wallet context and any component performing on-chain actions.
 */

export function getShortAddress(address?: string | null, head = 6, tail = 4): string {
  if (!address) return "";
  if (address.length <= head + tail + 2) return address;
  return `${address.slice(0, head)}…${address.slice(-tail)}`;
}

/**
 * Guard before any contract interaction.
 * Throws if no address is connected. Returns the address otherwise.
 */
export function requireWallet(address?: string | null): string {
  if (!address) {
    throw new Error("WALLET_NOT_CONNECTED: connect a wallet before submitting a transaction.");
  }
  return address;
}

export const ELITE_DEFAULT_CHAIN_ID = "interwoven-1";
