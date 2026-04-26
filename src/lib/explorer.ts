/**
 * Build explorer URLs for Initia testnet chains. Initiascan uses a single
 * domain that namespaces by chain id: `/<chainId>/txs/<hash>`.
 *
 * Falls back to a generic format for unknown chains.
 */
const SCAN_BASE = "https://scan.testnet.initia.xyz";

export function getTxExplorerUrl(chainId: string, txHash: string): string {
  return `${SCAN_BASE}/${encodeURIComponent(chainId)}/txs/${encodeURIComponent(txHash)}`;
}

export function getAddressExplorerUrl(chainId: string, address: string): string {
  return `${SCAN_BASE}/${encodeURIComponent(chainId)}/accounts/${encodeURIComponent(address)}`;
}
