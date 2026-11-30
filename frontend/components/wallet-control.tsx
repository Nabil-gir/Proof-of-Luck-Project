"use client";

import {
  useAccountModal,
  useChainModal,
  useConnectModal,
} from "@rainbow-me/rainbowkit";
import { Wallet } from "lucide-react";
import { gameChain, gameNetworkLabel } from "@/lib/game-config";
import { useLuckWallet } from "./wallet-provider";

export function WalletControl() {
  const { address, connected, busy, chainId, activity } = useLuckWallet();
  const { openConnectModal } = useConnectModal();
  const { openAccountModal } = useAccountModal();
  const { openChainModal } = useChainModal();
  const wrongChain = connected && chainId !== gameChain.id;
  const action = wrongChain
    ? openChainModal
    : connected
      ? openAccountModal
      : openConnectModal;
  let label = "Connecter le wallet";
  if (busy) {
    label =
      activity === "Changement de réseau"
        ? "Réseau en cours…"
        : `${activity ?? "Connexion"}…`;
  } else if (wrongChain) label = `Passer sur ${gameNetworkLabel}`;
  else if (connected && address)
    label = `${address.slice(0, 6)}…${address.slice(-4)}`;

  return (
    <button
      type="button"
      className="wallet-button"
      aria-busy={busy}
      disabled={busy || !action}
      onClick={action}
      title={
        connected && !wrongChain ? "Gérer le portefeuille connecté" : undefined
      }
    >
      <Wallet size={17} aria-hidden="true" />
      <span>{label}</span>
    </button>
  );
}
