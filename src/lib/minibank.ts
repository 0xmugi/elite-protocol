/**
 * MiniBank contract bindings for the ELITE app-chain.
 *
 * Uses viem's `createPublicClient` + `readContract` for reads, and the
 * InterwovenKit `requestTxBlock` helper (via wallet context) for writes.
 */
import {
  createPublicClient,
  http,
  encodeFunctionData,
  parseUnits,
  formatUnits,
  getAddress,
  type PublicClient,
  type Address,
} from "viem";
import { AccAddress } from "@initia/initia.js";

export const MINI_BANK_ADDRESS = getAddress(
  (import.meta.env.VITE_MINIBANK_CONTRACT ??
    "0x5C06e3aFfD13aDAAccDE29Ab601BCB05025F2dDA") as string,
);
export const APPCHAIN_ID = (import.meta.env.VITE_APPCHAIN_ID ?? "elite-1") as string;
export const NATIVE_DENOM = (import.meta.env.VITE_NATIVE_DENOM ?? "GAS") as string;
export const NATIVE_SYMBOL = (import.meta.env.VITE_NATIVE_SYMBOL ?? "GAS") as string;
export const NATIVE_DECIMALS = Number(import.meta.env.VITE_NATIVE_DECIMALS ?? 18);
export const JSON_RPC_URL = (import.meta.env.VITE_JSON_RPC_URL ??
  "http://127.0.0.1:8545") as string;

// EVM gas limit untuk MsgCall via authz (autosign grantee).
// withdrawFor butuh sedikit lebih banyak dari withdraw biasa karena ada
// pengecekan operator tambahan.
const WITHDRAW_FOR_EVM_GAS = 120_000;

export const MINI_BANK_ABI = [
  // ── Write functions ──────────────────────────────────────────────
  {
    name: "deposit",
    type: "function",
    stateMutability: "payable",
    inputs: [],
    outputs: [],
  },
  {
    // Direct withdraw — untuk autosign OFF (msg.sender = granter langsung)
    name: "withdraw",
    type: "function",
    stateMutability: "nonpayable",
    inputs: [{ name: "amount", type: "uint256" }],
    outputs: [],
  },
  {
    // Operator withdraw — untuk autosign ON (msg.sender = grantee, user = granter)
    name: "withdrawFor",
    type: "function",
    stateMutability: "nonpayable",
    inputs: [
      { name: "user", type: "address" },
      { name: "amount", type: "uint256" },
    ],
    outputs: [],
  },
  {
    // Approve/revoke grantee sebagai operator — dipanggil sekali saat autosign enable
    name: "setOperator",
    type: "function",
    stateMutability: "nonpayable",
    inputs: [
      { name: "operator", type: "address" },
      { name: "approved", type: "bool" },
    ],
    outputs: [],
  },
  // ── Read functions ───────────────────────────────────────────────
  {
    name: "myBalance",
    type: "function",
    stateMutability: "view",
    inputs: [],
    outputs: [{ name: "", type: "uint256" }],
  },
  {
    name: "totalSavingsOf",
    type: "function",
    stateMutability: "view",
    inputs: [{ name: "user", type: "address" }],
    outputs: [{ type: "uint256" }],
  },
  {
    name: "isOperator",
    type: "function",
    stateMutability: "view",
    inputs: [
      { name: "user", type: "address" },
      { name: "operator", type: "address" },
    ],
    outputs: [{ type: "bool" }],
  },
  // ── Events ───────────────────────────────────────────────────────
  {
    name: "Deposited",
    type: "event",
    anonymous: false,
    inputs: [
      { indexed: true, name: "user", type: "address" },
      { indexed: false, name: "amount", type: "uint256" },
    ],
  },
  {
    name: "Withdrawn",
    type: "event",
    anonymous: false,
    inputs: [
      { indexed: true, name: "user", type: "address" },
      { indexed: false, name: "amount", type: "uint256" },
    ],
  },
  {
    name: "OperatorSet",
    type: "event",
    anonymous: false,
    inputs: [
      { indexed: true, name: "user", type: "address" },
      { indexed: true, name: "operator", type: "address" },
      { indexed: false, name: "approved", type: "bool" },
    ],
  },
] as const;

let _client: PublicClient | null = null;
function getClient(): PublicClient {
  if (!_client) {
    _client = createPublicClient({ transport: http(JSON_RPC_URL) });
  }
  return _client;
}

export function bech32ToHexLower(initiaAddress: string): Address {
  const hex = AccAddress.toHex(initiaAddress);
  const with0x = hex.startsWith("0x") ? hex : `0x${hex}`;
  return getAddress(with0x.toLowerCase());
}

/** Read the user's MiniBank vault balance (formatted, in native token units). */
export async function readMyBalance(initiaAddress: string): Promise<string> {
  const from = bech32ToHexLower(initiaAddress);
  const raw = (await getClient().readContract({
    address: MINI_BANK_ADDRESS,
    abi: MINI_BANK_ABI,
    functionName: "myBalance",
    args: [],
    account: from,
  })) as bigint;
  return formatUnits(raw, NATIVE_DECIMALS);
}

/** Read the user's native GAS balance via eth_getBalance. */
export async function readNativeBalance(initiaAddress: string): Promise<string> {
  const addr = bech32ToHexLower(initiaAddress);
  const raw = await getClient().getBalance({ address: addr });
  return formatUnits(raw, NATIVE_DECIMALS);
}

/**
 * Cek apakah grantee sudah di-approve sebagai operator untuk user (granter).
 * Dipanggil sebelum autosign withdraw untuk pastikan setOperator sudah dijalankan.
 */
export async function readIsOperator(
  granterBech32: string,
  granteeBech32: string,
): Promise<boolean> {
  const user = bech32ToHexLower(granterBech32);
  const operator = bech32ToHexLower(granteeBech32);
  return (await getClient().readContract({
    address: MINI_BANK_ADDRESS,
    abi: MINI_BANK_ABI,
    functionName: "isOperator",
    args: [user, operator],
  })) as boolean;
}

// ── Message builders ─────────────────────────────────────────────────────────

/** Deposit native token ke vault. Untuk autosign ON maupun OFF. */
export function buildDepositMsg(initiaAddress: string, amount: string) {
  const data = encodeFunctionData({ abi: MINI_BANK_ABI, functionName: "deposit" });
  return {
    typeUrl: "/minievm.evm.v1.MsgCall",
    value: {
      sender: initiaAddress.toLowerCase(),
      contractAddr: MINI_BANK_ADDRESS,
      input: data,
      value: parseUnits(amount, NATIVE_DECIMALS).toString(),
      accessList: [],
      authList: [],
    },
  };
}

/**
 * Withdraw langsung — untuk autosign OFF.
 * msg.sender = granter (langsung, lewat modal konfirmasi).
 */
export function buildWithdrawMsg(initiaAddress: string, amount: string) {
  const data = encodeFunctionData({
    abi: MINI_BANK_ABI,
    functionName: "withdraw",
    args: [parseUnits(amount, NATIVE_DECIMALS)],
  });
  return {
    typeUrl: "/minievm.evm.v1.MsgCall",
    value: {
      sender: initiaAddress.toLowerCase(),
      contractAddr: MINI_BANK_ADDRESS,
      input: data,
      value: "0",
      accessList: [],
      authList: [],
    },
  };
}

/**
 * Withdraw via operator — untuk autosign ON.
 * msg.sender saat authz = grantee (operator), user = granter (pemilik balance).
 * Native token dikirim ke `user` (granter), bukan ke grantee.
 */
export function buildWithdrawForMsg(
  granterBech32: string,  // pemilik balance
  granteeBech32: string,  // yang sign tx via autosign (msg.sender saat authz)
  amount: string,
) {
  const userHex = bech32ToHexLower(granterBech32);
  const data = encodeFunctionData({
    abi: MINI_BANK_ABI,
    functionName: "withdrawFor",
    args: [userHex, parseUnits(amount, NATIVE_DECIMALS)],
  });
  return {
    typeUrl: "/minievm.evm.v1.MsgCall",
    value: {
      // sender = grantee karena ini yang sign tx saat autosign ON via authz MsgExec
      sender: granteeBech32.toLowerCase(),
      contractAddr: MINI_BANK_ADDRESS,
      input: data,
      value: "0",
      gas: WITHDRAW_FOR_EVM_GAS,
      accessList: [],
      authList: [],
    },
  };
}

/**
 * Approve/revoke grantee sebagai operator di contract.
 * Dipanggil SEKALI oleh granter (modal konfirmasi) setelah autosign enable.
 * Setelah ini, withdrawFor bisa dipakai tanpa konfirmasi.
 */
export function buildSetOperatorMsg(
  granterBech32: string,  // yang approve (granter, sign via modal)
  granteeBech32: string,  // yang di-approve sebagai operator (grantee)
  approved: boolean,
) {
  const operatorHex = bech32ToHexLower(granteeBech32);
  const data = encodeFunctionData({
    abi: MINI_BANK_ABI,
    functionName: "setOperator",
    args: [operatorHex, approved],
  });
  return {
    typeUrl: "/minievm.evm.v1.MsgCall",
    value: {
      // sender = granter karena setOperator dipanggil langsung oleh user (bukan via authz)
      sender: granterBech32.toLowerCase(),
      contractAddr: MINI_BANK_ADDRESS,
      input: data,
      value: "0",
      accessList: [],
      authList: [],
    },
  };
}

// ── Event history ─────────────────────────────────────────────────────────────

export type MiniBankEvent = {
  [x: string]: any;
  kind: "deposit" | "withdraw";
  amount: string;
  user: Address;
  blockNumber: bigint;
  txHash: `0x${string}`;
};

/**
 * Fetch Deposit + Withdraw events untuk `initiaAddress` dari MiniBank contract.
 * Scan `lookback` block terakhir (default ~10k).
 */
export async function readMiniBankHistory(
  initiaAddress: string,
  lookback = 10_000n,
): Promise<MiniBankEvent[]> {
  const user = bech32ToHexLower(initiaAddress);
  const client = getClient();
  const head = await client.getBlockNumber();
  const fromBlock = head > lookback ? head - lookback : 0n;

  const [deposits, withdraws] = await Promise.all([
    client.getContractEvents({
      address: MINI_BANK_ADDRESS,
      abi: MINI_BANK_ABI,
      eventName: "Deposited",
      args: { user },
      fromBlock,
      toBlock: head,
    }),
    client.getContractEvents({
      address: MINI_BANK_ADDRESS,
      abi: MINI_BANK_ABI,
      eventName: "Withdrawn",
      args: { user },
      fromBlock,
      toBlock: head,
    }),
  ]);

  type RawLog = {
    args?: { amount?: bigint; user?: Address };
    blockNumber: bigint | null;
    transactionHash: string | null;
  };

  const map = (kind: "deposit" | "withdraw", logs: RawLog[]): MiniBankEvent[] =>
    logs.map((l) => ({
      kind,
      amount: formatUnits(l.args?.amount ?? 0n, NATIVE_DECIMALS),
      user: (l.args?.user ?? user) as Address,
      blockNumber: l.blockNumber ?? 0n,
      txHash: (l.transactionHash ?? "0x") as `0x${string}`,
    }));

  return [
    ...map("deposit", deposits as RawLog[]),
    ...map("withdraw", withdraws as RawLog[]),
  ].sort((a, b) =>
    a.blockNumber > b.blockNumber ? -1 : a.blockNumber < b.blockNumber ? 1 : 0,
  );
}