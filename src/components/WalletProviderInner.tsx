import { useEffect, useRef, useMemo, useState, useCallback, type PropsWithChildren } from "react";
import { createConfig, http, WagmiProvider, useDisconnect } from "wagmi";
import { defineChain, createPublicClient, http as viemHttp, getAddress } from "viem";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import {
  initiaPrivyWalletConnector,
  injectStyles,
  InterwovenKitProvider,
  TESTNET,
  useInterwovenKit,
} from "@initia/interwovenkit-react";
import interwovenKitStyles from "@initia/interwovenkit-react/styles.js";
import { WalletContext } from "../context/wallet-context";
import { getShortAddress } from "../lib/wallet-utils";
import { bech32ToHexLower, MINI_BANK_ADDRESS } from "../lib/minibank";

const APPCHAIN_ID = (import.meta.env.VITE_APPCHAIN_ID ?? "elite-1") as string;
const NATIVE_DENOM = (import.meta.env.VITE_NATIVE_DENOM ?? "GAS") as string;
const NATIVE_SYMBOL = (import.meta.env.VITE_NATIVE_SYMBOL ?? "GAS") as string;
const NATIVE_DECIMALS = Number(import.meta.env.VITE_NATIVE_DECIMALS ?? 18);
const JSON_RPC_URL = (import.meta.env.VITE_JSON_RPC_URL ?? "http://127.0.0.1:8545") as string;
const RPC_URL = (import.meta.env.VITE_RPC_URL ?? "http://localhost:26657") as string;
const REST_URL = (import.meta.env.VITE_REST_URL ?? "http://localhost:1317") as string;
const OP_BRIDGE_ID = (import.meta.env.VITE_OP_BRIDGE_ID ?? "1846") as string;
const EXECUTOR_URL = (import.meta.env.VITE_EXECUTOR_URL ?? "http://localhost:3000") as string;
const MOCK_ETH_CONTRACT  = (import.meta.env.VITE_MOCK_ETH_CONTRACT  ?? "0xd9bc4964454D8Eb64c9EA5958b3FB400a43b31A5") as string;
const MOCK_USDC_CONTRACT = (import.meta.env.VITE_MOCK_USDC_CONTRACT ?? "0x3aD8284aF57006B98A1c67664fC44BCf3CfD6A00") as string;

const AUTOSIGN_WHITELIST: Record<string, string[]> = {
  "elite-1": [
    "/cosmos.bank.v1beta1.MsgSend",
    "/minievm.evm.v1.MsgCall",
    "/minievm.evm.v1.MsgCreate",
    "/ibc.applications.transfer.v1.MsgTransfer",
  ],
  "initiation-2": [
    "/cosmos.bank.v1beta1.MsgSend",
    "/initia.move.v1.MsgExecute",
    "/opinit.ophost.v1.MsgInitiateTokenDeposit",
    "/ibc.applications.transfer.v1.MsgTransfer",
  ],
  "inertiation-13": [
    "/cosmos.bank.v1beta1.MsgSend",
    "/initia.move.v1.MsgExecute",
    "/cosmwasm.wasm.v1.MsgExecuteContract",
    "/ibc.applications.transfer.v1.MsgTransfer",
  ],
  "echelon-1": [
    "/cosmos.bank.v1beta1.MsgSend",
    "/initia.move.v1.MsgExecute",
    "/cosmwasm.wasm.v1.MsgExecuteContract",
    "/ibc.applications.transfer.v1.MsgTransfer",
  ],
  "evm-1": [
    "/cosmos.bank.v1beta1.MsgSend",
    "/minievm.evm.v1.MsgCall",
    "/minievm.evm.v1.MsgCreate",
    "/ibc.applications.transfer.v1.MsgTransfer",
  ],
  "move-1": [
    "/cosmos.bank.v1beta1.MsgSend",
    "/initia.move.v1.MsgExecute",
    "/ibc.applications.transfer.v1.MsgTransfer",
  ],
  "strat-testnet-1": [
    "/cosmos.bank.v1beta1.MsgSend",
    "/initia.move.v1.MsgExecute",
    "/cosmwasm.wasm.v1.MsgExecuteContract",
    "/ibc.applications.transfer.v1.MsgTransfer",
  ],
  "wasm-1": [
    "/cosmos.bank.v1beta1.MsgSend",
    "/cosmwasm.wasm.v1.MsgExecuteContract",
    "/ibc.applications.transfer.v1.MsgTransfer",
  ],
};

const DISABLE_GAS = "150000";


const FEE_DENOM_BY_CHAIN: Record<string, string> = {
  "elite-1":         NATIVE_DENOM,
  "initiation-2":    "uinit",
  "inertiation-13":  "uinit",
  "echelon-1":       "uinit",
  "evm-1":           "uinit",
  "move-1":          "uinit",
  "strat-testnet-1": "uinit",
  "wasm-1":          "uinit",
};

const eliteChain = defineChain({
  id: 3425921216023969,
  name: "ELITE",
  nativeCurrency: { name: "Elite", symbol: NATIVE_SYMBOL, decimals: NATIVE_DECIMALS },
  rpcUrls: { default: { http: [JSON_RPC_URL] } },
});

const wagmiConfig = createConfig({
  connectors: [initiaPrivyWalletConnector],
  chains: [eliteChain],
  transports: { [eliteChain.id]: http(JSON_RPC_URL) },
  ssr: false,
});

const queryClient = new QueryClient();

function buildCustomChain() {
  const assetlistUrl =
    typeof window !== "undefined"
      ? new URL(
          "elite-1-assetlist.json",
          window.location.origin + (import.meta.env.BASE_URL || "/"),
        ).href
      : "";

  return {
    chain_id: APPCHAIN_ID,
    chain_name: "elite-1",
    pretty_name: "Elite",
    network_type: "testnet",
    bech32_prefix: "init",
    logo_URIs: {
      png: "https://raw.githubusercontent.com/initia-labs/initia-registry/main/testnets/initia/images/initia.png",
      svg: "https://raw.githubusercontent.com/initia-labs/initia-registry/main/testnets/initia/images/initia.svg",
    },
    apis: {
      rpc: [{ address: RPC_URL }],
      rest: [{ address: REST_URL }],
      indexer: [{ address: "http://localhost:8080" }],
      "json-rpc": [{ address: JSON_RPC_URL }],
    },
    fees: {
      fee_tokens: [
        {
          denom: NATIVE_DENOM,
          fixed_min_gas_price: 0,
          low_gas_price: 0,
          average_gas_price: 0,
          high_gas_price: 0,
          gas_costs: { cosmos_send: 500_000, ibc_transfer: 300_000 },
        },
      ],
    },
    staking: { staking_tokens: [{ denom: NATIVE_DENOM }] },
    metadata: {
      is_l1: false,
      minitia: { type: "minievm" },
      op_bridge_id: OP_BRIDGE_ID,
      executor_uri: EXECUTOR_URL,
      ...(assetlistUrl ? { assetlist: assetlistUrl } : {}),
    },
    native_assets: [
      { denom: NATIVE_DENOM,                name: "Elite",     symbol: NATIVE_SYMBOL, decimals: NATIVE_DECIMALS },
      { denom: "uinit",                     name: "Initia",    symbol: "INIT",        decimals: 6 },
      {
        denom: `evm/${MOCK_ETH_CONTRACT}`,
        name: "Mock ETH",
        symbol: "ETH",
        decimals: 18,
        type_asset: "erc20",          // ✅ wajib ada
        address: MOCK_ETH_CONTRACT,   // ✅ wajib ada
      },
      {
        denom: `evm/${MOCK_USDC_CONTRACT}`,
        name: "Mock USDC",
        symbol: "USDC",
        decimals: 18,
        type_asset: "erc20",          // ✅ wajib ada
        address: MOCK_USDC_CONTRACT,  // ✅ wajib ada
      },
    ],
  };
}

async function withGasBoost<T>(fn: () => Promise<T>, multiplier = 1.8): Promise<T> {
  const originalFetch = window.fetch;
  window.fetch = async (...args: Parameters<typeof fetch>) => {
    const res = await originalFetch(...args);
    const url = typeof args[0] === "string" ? args[0] : (args[0] as Request).url;
    if (!url.includes("/simulate")) return res;
    try {
      const body = await res.clone().json();
      if (body?.gas_info?.gas_used) {
        const boosted = Math.ceil(body.gas_info.gas_used * multiplier);
        return new Response(
          JSON.stringify({ ...body, gas_info: { ...body.gas_info, gas_used: boosted } }),
          { status: res.status, statusText: res.statusText, headers: res.headers },
        );
      }
    } catch { /* parse failed, return original */ }
    return res;
  };
  try {
    return await fn();
  } finally {
    window.fetch = originalFetch;
  }
}

async function withBroadcastDebug<T>(label: string, fn: () => Promise<T>): Promise<T> {
  const originalFetch = window.fetch;
  window.fetch = async (...args: Parameters<typeof fetch>) => {
    const url = typeof args[0] === "string" ? args[0] : (args[0] as Request).url;
    const isInteresting =
      url.includes("/broadcast_tx") ||
      url.includes("/cosmos/tx/v1beta1/txs") ||
      url.includes("/simulate");
    if (isInteresting) {
      try {
        const reqInit = args[1];
        const body = reqInit?.body;
        if (typeof body === "string") {
          try {
            const parsed = JSON.parse(body);
          } catch {
          }
        } else if (body instanceof Uint8Array || body instanceof ArrayBuffer) {
          const bytes = body instanceof ArrayBuffer ? new Uint8Array(body) : body;
          const hex = Array.from(bytes.slice(0, 80)).map(b => b.toString(16).padStart(2, "0")).join(" ");
        } else if (body) {
        }
      } catch (logErr) {
      }
    }
    return originalFetch(...args);
  };
  try {
    return await fn();
  } finally {
    window.fetch = originalFetch;
  }
}


async function debugContractBalances(
  granterBech32: string | undefined,
  granteeBech32: string | undefined,
) {
  const SELECTOR = "0x43d8e7c1";

  async function callBalance(hexAddr: string, label: string) {
    const padded = hexAddr.toLowerCase().replace("0x", "").padStart(64, "0");
    const data = SELECTOR + padded;

    try {
      const res = await fetch(JSON_RPC_URL, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "eth_call",
          params: [
            { to: MINI_BANK_ADDRESS, data },
            "latest",
          ],
        }),
      });
      const json = await res.json();
      if (json.error) {
        return;
      }
      // result is 32-byte hex uint256
      const wei = BigInt(json.result ?? "0x0");
      if (wei === 0n) {
      }
    } catch (e) {
    }
  }

  if (granterBech32) {
    const hex = bech32ToHexLower(granterBech32);
    await callBalance(hex, "granter");
  }
  if (granteeBech32) {
    const hex = bech32ToHexLower(granteeBech32);
    await callBalance(hex, "grantee");
  }
}
// ═══════════════════════════════════════════════════════════════════

function WalletContextBridge({ children }: PropsWithChildren) {
  const kit = useInterwovenKit() as unknown as {
    address?: string;
    initiaAddress?: string;
    username?: string;
    isConnected?: boolean;
    openConnect: () => void;
    openWallet?: () => void;
    openBridge?: (args: { srcChainId: string; srcDenom: string }) => void | Promise<void>;
    requestTxBlock?: (args: {
      chainId: string;
      messages: Array<{ typeUrl: string; value: Record<string, unknown> }>;
    }) => Promise<unknown>;
    submitTxBlock?: (args: {
      chainId?: string;   
      messages: Array<{ typeUrl: string; value: Record<string, unknown> }>;
      fee?: unknown;
    }) => Promise<{ transactionHash: string }>;
    estimateGas?: (args: {
      messages: Array<{ typeUrl: string; value: Record<string, unknown> }>;
    }) => Promise<number>;
    autoSign?: {
      isLoading?: boolean;
      isEnabledByChain?: Record<string, boolean>;
      expiredAtByChain?: Record<string, Date | null | undefined>;
      granteeByChain?: Record<string, string | undefined>;
      enable?: (chainId?: string) => Promise<void>;
      disable?: (chainId?: string) => Promise<void>;
    };
  };

  const kitRef = useRef(kit);
  kitRef.current = kit;

  const mergedIsEnabledRef = useRef<Record<string, boolean>>({});
  const { disconnectAsync } = useDisconnect();

  const [optimisticOff, setOptimisticOff] = useState<Set<string>>(new Set());
  const [optimisticOn, setOptimisticOn] = useState<Set<string>>(new Set());

  const kitEnabled = kit.autoSign?.isEnabledByChain ?? {};
  const kitIsLoading = kit.autoSign?.isLoading ?? false;

  useEffect(() => {
    if (kitIsLoading) return;
    setOptimisticOff((prev) => {
      const next = new Set(prev);
      let changed = false;
      for (const chainId of prev) {
        if (!kitEnabled[chainId]) { next.delete(chainId); changed = true; }
      }
      return changed ? next : prev;
    });
    setOptimisticOn((prev) => {
      const next = new Set(prev);
      let changed = false;
      for (const chainId of prev) {
        if (kitEnabled[chainId]) { next.delete(chainId); changed = true; }
      }
      return changed ? next : prev;
    });
  }, [JSON.stringify(kitEnabled), kitIsLoading]);

  const mergedIsEnabled = useMemo(() => {
    const base = kit.autoSign?.isEnabledByChain ?? {};
    const merged: Record<string, boolean> = { ...base };
    for (const chainId of optimisticOff) merged[chainId] = false;
    for (const chainId of optimisticOn) merged[chainId] = true;
    mergedIsEnabledRef.current = merged;
    return merged;
  }, [kit.autoSign?.isEnabledByChain, optimisticOff, optimisticOn]);

  const customDisable = useCallback(async (chainId?: string): Promise<void> => {
    const cid = chainId ?? APPCHAIN_ID;
    const liveKit = kitRef.current;
    const granter = liveKit.initiaAddress;
    const grantee = liveKit.autoSign?.granteeByChain?.[cid];
  
    if (!granter || !grantee) {
      return liveKit.autoSign?.disable?.(chainId);
    }
    if (!liveKit.submitTxBlock) throw new Error("WALLET_NOT_READY: submitTxBlock unavailable");
  
    // Untuk chain non-elite: biarkan kit handle disable-nya sendiri
    // Kit lebih tahu grant apa saja yang actually ada on-chain
    if (cid !== APPCHAIN_ID) {
      return liveKit.autoSign?.disable?.(chainId);
    }
  
    // Hanya elite-1 yang pakai custom disable (karena fee denom custom)
    const msgTypes = AUTOSIGN_WHITELIST[cid] ?? [];
    const messages: Array<{ typeUrl: string; value: Record<string, unknown> }> = [
      { typeUrl: "/cosmos.feegrant.v1beta1.MsgRevokeAllowance", value: { granter, grantee } },
      ...msgTypes.map((msgTypeUrl) => ({
        typeUrl: "/cosmos.authz.v1beta1.MsgRevoke",
        value: { granter, grantee, msgTypeUrl },
      })),
    ];
  
    const feeDenom = FEE_DENOM_BY_CHAIN[cid] ?? "uinit";
    const fee = { amount: [{ denom: feeDenom, amount: "0" }], gas: DISABLE_GAS };
    await liveKit.submitTxBlock({ messages, fee });
    setOptimisticOff((prev) => new Set([...prev, cid]));
  }, []);

const requestTxBlock = useCallback(
  async (args: {
    chainId: string;
    messages: Array<{ typeUrl: string; value: Record<string, unknown> }>;
  }) => {
    const liveKit = kitRef.current;

    if (!args.messages.length) {
      throw new Error("requestTxBlock called with empty messages");
    }

    const allowed = AUTOSIGN_WHITELIST[args.chainId] ?? [];
    const isAutoSignOn = mergedIsEnabledRef.current[args.chainId] ?? false;
    const grantee = liveKit.autoSign?.granteeByChain?.[args.chainId];
    const types = args.messages.map((m) => m.typeUrl);
    const allAllowed = types.every((t) => allowed.includes(t));

    // Auto sign hanya pakai submitTxBlock untuk elite-1
    // Chain lain: kit's requestTxBlock sudah handle auto sign internally
    if (isAutoSignOn && grantee && allAllowed && liveKit.submitTxBlock) {
      try {
        const isEvmCall = args.messages.some(
          (m) => m.typeUrl === "/minievm.evm.v1.MsgCall" || m.typeUrl === "/minievm.evm.v1.MsgCreate",
        );

        let gas: string;
        if (isEvmCall) {
          try {
            const gasEstimate = await liveKit.estimateGas!({ messages: args.messages });
            const boosted = Math.ceil(gasEstimate * 20);
            gas = Math.max(boosted, 10_000_000).toString();
          } catch {
            gas = "10000000";
          }
        } else {
          try {
            const gasEstimate = await liveKit.estimateGas!({ messages: args.messages });
            gas = Math.ceil(gasEstimate * 1.5).toString();
          } catch {
            gas = "500000";
          }
        }

        const feeDenom = FEE_DENOM_BY_CHAIN[args.chainId] ?? "uinit";
        const isWithdraw = args.messages.some(
          (m) => typeof m.value?.input === "string" &&
            (m.value.input as string).startsWith("0x2e1a7d4d"),
        );
        if (isWithdraw) {
          debugContractBalances(liveKit.initiaAddress, grantee).catch(() => {});
        }

        return await withBroadcastDebug("wallet/wd", () =>
          liveKit.submitTxBlock!({
            chainId: args.chainId,  
            messages: args.messages,
            fee: { amount: [{ denom: feeDenom, amount: "0" }], gas },
          })
        );
      } catch (e) {
        throw e;
      }
    }

    // Chain non-elite atau auto sign off → kit handle semuanya
    if (!liveKit.requestTxBlock) throw new Error("WALLET_NOT_READY: requestTxBlock unavailable.");
    return liveKit.requestTxBlock({ chainId: args.chainId, messages: args.messages });
  },
  [],
);

  const autoSignApi = useMemo(
    () => ({
      isLoading: kit.autoSign?.isLoading ?? false,
      isEnabledByChain: mergedIsEnabled,
      expiredAtByChain: kit.autoSign?.expiredAtByChain ?? {},
      granteeByChain: kit.autoSign?.granteeByChain ?? {},

      enable: kit.autoSign?.enable
        ? async (chainId?: string) => {
            const cid = chainId ?? APPCHAIN_ID;
            await withGasBoost(() => kit.autoSign!.enable!(chainId), 1.8);
            setOptimisticOn((prev) => new Set([...prev, cid]));
          }
        : async () => { throw new Error("AUTOSIGN_UNAVAILABLE"); },

      disable: kit.autoSign?.disable
        ? customDisable
        : async () => { throw new Error("AUTOSIGN_UNAVAILABLE"); },
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      kit.autoSign?.isLoading,
      mergedIsEnabled,
      kit.autoSign?.expiredAtByChain,
      kit.autoSign?.granteeByChain, 
      kit.autoSign?.enable,
      kit.autoSign?.disable,
      customDisable,
    ],
  );

  const value = useMemo(
    () => ({
      address: kit.address ?? null,
      initiaAddress: kit.initiaAddress ?? null,
      username: kit.username ?? null,
      isConnected: kit.isConnected ?? !!kit.address,
      short: getShortAddress(kit.address ?? null),
      connect: () => kit.openConnect(),
      disconnect: async () => { await disconnectAsync(); },
      openWallet: kit.openWallet ?? (() => undefined),
      openBridge: kit.openBridge ?? (() => undefined),
      requestTxBlock,
      autoSign: autoSignApi,
      error: null,
    }),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [
      kit.address, kit.initiaAddress, kit.username, kit.isConnected,
      kit.openConnect, kit.openWallet, kit.openBridge,
      requestTxBlock, autoSignApi, disconnectAsync,
    ],
  );

  return <WalletContext.Provider value={value}>{children}</WalletContext.Provider>;
}

export function WalletProviderInner({ children }: PropsWithChildren) {
  const [ready, setReady] = useState(false);
  const [initError, setInitError] = useState<Error | null>(null);

  useEffect(() => {
    try {
      injectStyles(interwovenKitStyles);
      setReady(true);
    } catch (e) {
      setInitError(e as Error);
    }
  }, []);

  const customChain = useMemo(() => (ready ? buildCustomChain() : null), [ready]);

  if (initError || !ready || !customChain) {
    return (
      <WalletContext.Provider
        value={{
          address: null, initiaAddress: null, username: null,
          isConnected: false, short: "",
          connect: () => undefined,
          disconnect: async () => undefined,
          openWallet: () => undefined,
          openBridge: () => undefined,
          requestTxBlock: async () => { throw new Error("WALLET_NOT_READY"); },
          autoSign: {
            isLoading: false,
            isEnabledByChain: {},
            expiredAtByChain: {},
            granteeByChain: {}, 
            enable: async () => { throw new Error("WALLET_NOT_READY"); },
            disable: async () => { throw new Error("WALLET_NOT_READY"); },
          },
          error: initError?.message ?? null,
        }}
      >
        {children}
      </WalletContext.Provider>
    );
  }

  return (
    <QueryClientProvider client={queryClient}>
      <WagmiProvider config={wagmiConfig}>
      <InterwovenKitProvider
  {...TESTNET}
  defaultChainId={APPCHAIN_ID}
  customChain={customChain}
  enableAutoSign={AUTOSIGN_WHITELIST}
>
          <WalletContextBridge>{children}</WalletContextBridge>
        </InterwovenKitProvider>
      </WagmiProvider>
    </QueryClientProvider>
  );
}