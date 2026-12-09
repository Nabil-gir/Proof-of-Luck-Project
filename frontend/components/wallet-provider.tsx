"use client";

import {
  connectorsForWallets,
  darkTheme,
  RainbowKitProvider,
  useConnectModal,
} from "@rainbow-me/rainbowkit";
import {
  injectedWallet,
  walletConnectWallet,
} from "@rainbow-me/rainbowkit/wallets";
import {
  QueryClient,
  QueryClientProvider,
  useMutationState,
  useQueryClient,
} from "@tanstack/react-query";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  createConfig,
  http,
  useAccount,
  useConfig,
  WagmiProvider,
} from "wagmi";
import { getAccount, watchAccount } from "wagmi/actions";
import { hardhat, sepolia } from "wagmi/chains";
import { gameChain, gameNetworkLabel, localRpc, sepoliaRpc } from "@/lib/game-config";

type WalletEntry = {
  id: number;
  message: string;
  time: string;
  tone: "info" | "success" | "error";
  transactionHash?: string;
};

interface WalletSession {
  address?: `0x${string}`;
  chainId?: number;
  connected: boolean;
  busy: boolean;
  activity?: string;
  entries: WalletEntry[];
  record: (message: string, tone: WalletEntry["tone"], transactionHash?: string) => void;
}

const WalletContext = createContext<WalletSession | null>(null);
const clock = new Intl.DateTimeFormat("fr-FR", { timeStyle: "medium" });
const theme = darkTheme({
  accentColor: "#f6a4ef",
  accentColorForeground: "#1d1125",
});

function createWalletConfig() {
  const projectId =
    process.env.NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID?.trim() ?? "";
  const browserWallet = () => ({
    ...injectedWallet(),
    name: "Portefeuille du navigateur",
    installed:
      typeof window !== "undefined" &&
      "ethereum" in window &&
      !!window.ethereum,
    downloadUrls: {
      browserExtension: "https://metamask.io/download/",
      mobile: "https://metamask.io/download/",
    },
  });
  const connectors = connectorsForWallets(
    [
      {
        groupName: "Portefeuilles",
        wallets: projectId
          ? [browserWallet, walletConnectWallet]
          : [browserWallet],
      },
    ],
    { appName: "Proof of Luck", projectId },
  );
  return createConfig({
    chains: [gameChain],
    connectors,
    transports: { [sepolia.id]: http(sepoliaRpc), [hardhat.id]: http(localRpc) },
    ssr: true,
  });
}

function walletOperation(key: unknown) {
  if (key === "connect") return "Connexion";
  if (key === "switchChain") return "Changement de réseau";
  if (key === "disconnect") return "Déconnexion";
  return undefined;
}

export function isWalletRefusal(error: unknown): boolean {
  const visited = new Set<object>();
  while (error && typeof error === "object" && !visited.has(error)) {
    if ("code" in error && (error.code === 4001 || error.code === "ACTION_REJECTED")) return true;
    if ("name" in error && error.name === "UserRejectedRequestError")
      return true;
    visited.add(error);
    error = "cause" in error ? error.cause : undefined;
  }
  return false;
}

function WalletEvents({ children }: { children: ReactNode }) {
  const config = useConfig();
  const account = useAccount();
  const queryClient = useQueryClient();
  const { connectModalOpen } = useConnectModal();
  const pending = useMutationState({
    filters: {
      status: "pending",
      predicate: (mutation) =>
        !!walletOperation(mutation.options.mutationKey?.[0]),
    },
    select: (mutation) => walletOperation(mutation.options.mutationKey?.[0]),
  });
  const [entries, setEntries] = useState<WalletEntry[]>([]);
  const nextId = useRef(0);
  const previous = useRef<{ address: string; chainId: number } | null>(null);
  const selectorWasOpen = useRef(false);

  const record = useCallback((message: string, tone: WalletEntry["tone"], transactionHash?: string) => {
    const entry = {
      id: ++nextId.current,
      message,
      tone,
      transactionHash,
      time: clock.format(new Date()),
    };
    setEntries((history) => [entry, ...history].slice(0, 60));
  }, []);

  useEffect(() => {
    if (connectModalOpen && !selectorWasOpen.current) {
      record("Sélection du portefeuille ouverte.", "info");
    }
    selectorWasOpen.current = connectModalOpen;
  }, [connectModalOpen, record]);

  useEffect(() => {
    function observe(current: ReturnType<typeof getAccount>) {
      if (current.status === "disconnected" && previous.current) {
        previous.current = null;
        record("Portefeuille déconnecté.", "info");
      }
      if (current.status !== "connected") return;
      const last = previous.current;
      if (last?.address !== current.address) {
        const label = last ? "Compte actif" : "Portefeuille connecté";
        record(`${label} · ${current.address}`, "success");
      }
      if (last?.chainId !== current.chainId) {
        const supported = current.chainId === gameChain.id;
        record(
          supported
            ? `Réseau ${gameNetworkLabel} confirmé par le portefeuille.`
            : `Réseau ${current.chainId} détecté. Sélectionne ${gameNetworkLabel}.`,
          supported ? "success" : "error",
        );
      }
      previous.current = { address: current.address, chainId: current.chainId };
    }

    observe(getAccount(config));
    return watchAccount(config, { onChange: observe });
  }, [config, record]);

  useEffect(
    () =>
      queryClient.getMutationCache().subscribe((event) => {
        if (event.type !== "updated") return;
        const label = walletOperation(event.mutation.options.mutationKey?.[0]);
        if (!label) return;
        if (event.action.type === "pending") {
          record(`${label} en cours…`, "info");
        } else if (event.action.type === "error") {
          const reason = isWalletRefusal(event.action.error)
            ? "demande refusée"
            : "opération en échec";
          record(`${label} · ${reason}.`, "error");
        }
      }),
    [queryClient, record],
  );

  return (
    <WalletContext.Provider
      value={{
        address: account.status === "connected" ? account.address : undefined,
        chainId: account.status === "connected" ? account.chainId : undefined,
        connected: account.status === "connected",
        busy:
          pending.length > 0 || account.isConnecting || account.isReconnecting,
        activity:
          pending.at(-1) ??
          (account.isReconnecting ? "Reconnexion" : undefined),
        entries,
        record,
      }}
    >
      {children}
    </WalletContext.Provider>
  );
}

export function WalletProvider({ children }: { children: ReactNode }) {
  const [config] = useState(createWalletConfig);
  const [queryClient] = useState(() => new QueryClient());
  return (
    <WagmiProvider config={config}>
      <QueryClientProvider client={queryClient}>
        <RainbowKitProvider initialChain={gameChain} locale="fr-FR" theme={theme}>
          <WalletEvents>{children}</WalletEvents>
        </RainbowKitProvider>
      </QueryClientProvider>
    </WagmiProvider>
  );
}

export function useLuckWallet(): WalletSession {
  const session = useContext(WalletContext);
  if (!session) throw new Error("useLuckWallet nécessite WalletProvider.");
  return session;
}
