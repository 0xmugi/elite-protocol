import { createContext } from "react";

export type RequestTxBlockFn = (args: {
  chainId: string;
  messages: Array<{ typeUrl: string; value: Record<string, unknown> }>;
}) => Promise<unknown>;

export type OpenBridgeFn = (args: { srcChainId: string; srcDenom: string }) => void | Promise<void>;

export type AutoSignApi = {
  isLoading: boolean;
  isEnabledByChain: Record<string, boolean>;
  expiredAtByChain: Record<string, Date | null | undefined>;
  // ← tambah granteeByChain supaya savings.tsx bisa akses grantee address
  granteeByChain: Record<string, string | undefined>;
  enable: (chainId?: string) => Promise<void>;
  disable: (chainId?: string) => Promise<void>;
};

export type WalletContextValue = {
  address: string | null;
  initiaAddress: string | null;
  username: string | null;
  isConnected: boolean;
  short: string;
  connect: () => void;
  disconnect: () => Promise<void>;
  openWallet: () => void;
  openBridge: OpenBridgeFn;
  requestTxBlock: RequestTxBlockFn;
  autoSign: AutoSignApi;
  error: string | null;
};

export const walletContextDefaultValue: WalletContextValue = {
  address: null,
  initiaAddress: null,
  username: null,
  isConnected: false,
  short: "",
  connect: () => {
    console.warn("[wallet] connect unavailable — provider not mounted yet");
  },
  disconnect: async () => undefined,
  openWallet: () => undefined,
  openBridge: () => undefined,
  requestTxBlock: async () => {
    throw new Error("WALLET_NOT_READY: requestTxBlock unavailable.");
  },
  autoSign: {
    isLoading: false,
    isEnabledByChain: {},
    expiredAtByChain: {},
    granteeByChain: {},
    enable: async () => {
      throw new Error("WALLET_NOT_READY");
    },
    disable: async () => {
      throw new Error("WALLET_NOT_READY");
    },
  },
  error: null,
};

export const WalletContext = createContext<WalletContextValue>(walletContextDefaultValue);