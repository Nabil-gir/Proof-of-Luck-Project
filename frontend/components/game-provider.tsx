"use client";

import { useQuery } from "@tanstack/react-query";
import { BrowserProvider, isError, type Eip1193Provider } from "ethers";
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { useConfig } from "wagmi";
import { getAccount } from "wagmi/actions";
import { gameChain, gameNetworkLabel, isLocalGame } from "@/lib/game-config";
import { checkDeployment, findGameTransaction, formatLuck, luckUnit, openGame, readPlayer, stake, waitForReceipt } from "@/lib/game";
import type { RoundState } from "@/lib/round";
import { isWalletRefusal, useLuckWallet } from "./wallet-provider";

type Action = "claim" | "approve" | "play" | "withdraw";
type Activity = {
  player: string;
  action: Action;
  phase: "signature" | "broadcast" | "confirmed" | "rejected" | "failed";
  message: string;
};

const actionLabels: Record<Exclude<Action, "play">, string> = {
  claim: "Réclamation de 100 LUCK",
  approve: "Approbation de 10 LUCK",
  withdraw: "Retrait des gains",
};
const failedCallbackMessage = "Chainlink a répondu, mais le callback a échoué. Aucun gain n’a été crédité.";

function useGameSession() {
  const { address, connected, chainId, record } = useLuckWallet();
  const walletConfig = useConfig();
  const [contracts] = useState(openGame);
  const [stakeChoice, setStakeChoice] = useState(10n);
  const [activity, setActivity] = useState<Activity>();
  const sending = useRef(false);
  const lastObservation = useRef<string>(undefined);
  const onGameChain = connected && chainId === gameChain.id;
  const deployment = useQuery({
    queryKey: ["deployment", gameChain.id, contracts?.gameAddress, contracts?.tokenAddress],
    queryFn: () => checkDeployment(contracts!),
    enabled: !!contracts && onGameChain,
    staleTime: 60_000,
    retry: 1,
  });
  const playerQuery = useQuery({
    queryKey: ["player", gameChain.id, contracts?.gameAddress, address],
    queryFn: () => readPlayer(contracts!, address!),
    enabled: deployment.isSuccess && onGameChain && !!address,
    refetchInterval: isLocalGame ? 1_000 : 6_000,
    retry: 1,
  });
  const player = onGameChain && deployment.isSuccess ? playerQuery.data : undefined;
  const direct = contracts?.direct === true;
  const options = deployment.data?.options ?? [10n];
  const selectedStake = options.includes(stakeChoice) ? stakeChoice : options[0];
  const selectedAmount = selectedStake * luckUnit;
  const lastGame = player?.lastGame;
  const pending = lastGame?.payout === 0n;
  const ready = !!player && !playerQuery.isError;
  const busy = activity?.phase === "signature" || activity?.phase === "broadcast";
  const currentActivity = onGameChain && activity?.player === address ? activity : undefined;
  const playAction: "play" | "approve" = direct || player?.allowance === stake ? "play" : "approve";
  const faucetEmpty = !!player && player.cap === player.supply;
  const playBlock = player && (
    player.balance < selectedAmount
      ? "Solde LUCK insuffisant pour cette mise."
      : direct && player.pendingGames >= 10n
        ? "Dix parties sont déjà en attente."
        : direct && player.freeReserve < selectedAmount * 35n
          ? "Réserve libre insuffisante pour couvrir cette mise."
          : undefined
  );
  const canPlay = ready && !pending && !busy && !playBlock;
  const canSelectStake = direct && ready && !busy && !pending;
  const canClaim = ready && !busy && !faucetEmpty && player.timestamp >= player.nextClaimAt;
  const canWithdraw = !direct && ready && !busy && player.credit > 0n;

  const availability = !contracts
    ? "Contrat de jeu non raccordé."
    : !connected
      ? "Connecte ton wallet pour jouer."
      : !onGameChain
        ? `Sélectionne ${gameNetworkLabel} dans ton wallet.`
        : deployment.isError
          ? "Impossible de vérifier les contrats sur le réseau."
          : playerQuery.isError
            ? "Lecture des contrats indisponible. Nouvelle tentative au prochain bloc."
            : !ready
              ? "Lecture du solde et des parties…"
              : undefined;

  let round: RoundState = lastGame
    ? lastGame.failedCallback
      ? { phase: "failed", message: failedCallbackMessage }
      : lastGame.payout === 0n
        ? { phase: "awaitingVrf", requestId: lastGame.requestId }
        : {
            phase: "settled",
            requestId: lastGame.requestId,
            payoutLuck: formatLuck(lastGame.payout),
            multiplierTenths: lastGame.multiplierTenths,
          }
    : { phase: "idle" };
  if (!contracts) round = { phase: "unavailable" };
  else if (availability) round = { phase: "failed", message: availability };

  useEffect(() => {
    if (!contracts || !address || !player || !lastGame) return;
    const key = `${address}:${lastGame.id}:${lastGame.requestId}:${lastGame.payout}:${lastGame.failedCallback ?? ""}`;
    if (key === lastObservation.current) return;
    lastObservation.current = key;
    const text = lastGame.failedCallback
      ? failedCallbackMessage
      : lastGame.payout === 0n
        ? `Partie n° ${lastGame.id}. Mise de ${formatLuck(lastGame.stakeLuck * luckUnit)} LUCK confirmée, couverture réservée. Requête ${isLocalGame ? "VRF simulée" : "Chainlink VRF"} n° ${lastGame.requestId} en attente.`
        : `${isLocalGame ? "Réponse VRF simulée" : "Réponse Chainlink VRF"} reçue. ${formatLuck(lastGame.payout)} LUCK ${contracts.direct ? "versés au solde" : "crédités"} pour la partie n° ${lastGame.id}.`;
    const tone = lastGame.failedCallback ? "error" : lastGame.payout === 0n ? "info" : "success";
    void findGameTransaction(contracts, address, player).catch(() => undefined).then((hash) => {
      if (lastObservation.current === key) record(text, tone, hash);
    });
  }, [address, contracts, player, lastGame, record]);

  async function execute(action: Action) {
    const allowed = action === "claim" ? canClaim : action === "withdraw" ? canWithdraw : canPlay && action === playAction;
    if (sending.current || !allowed || !address || !contracts) return;
    sending.current = true;
    const label = action === "play" ? `Mise de ${formatLuck(selectedAmount)} LUCK` : actionLabels[action];
    const update = (phase: Activity["phase"], message: string, hash?: string) => {
      setActivity({ action, phase, message, player: address });
      record(message, phase === "confirmed" ? "success" : phase === "failed" || phase === "rejected" ? "error" : "info", hash);
    };
    let hash: string | undefined;
    try {
      const account = getAccount(walletConfig);
      if (account.address !== address || account.chainId !== gameChain.id || !account.connector) {
        update("failed", `${label} · le compte ou le réseau a changé.`);
        return;
      }

      const transport = await account.connector.getProvider({ chainId: gameChain.id }) as Eip1193Provider;
      const wallet = new BrowserProvider(transport, gameChain.id);
      const signer = await wallet.getSigner(address);
      const active = getAccount(walletConfig);
      if (active.address !== address || active.chainId !== gameChain.id || active.connector !== account.connector) {
        update("failed", `${label} · le compte ou le réseau a changé.`);
        return;
      }
      const token = contracts.token.connect(signer) as typeof contracts.token;
      const game = contracts.game.connect(signer) as typeof contracts.game;
      update("signature", `${label} · confirme la transaction dans ton wallet.`);
      const transaction = await (
        action === "claim" ? token.claimDaily() :
        action === "approve" ? token.approve(contracts.gameAddress, stake) :
        action === "play" ? (contracts.direct ? game.play(selectedStake) : game.play()) : game.withdraw()
      );
      hash = transaction.hash;
      update("broadcast", `${label} · transaction envoyée, confirmation attendue sur ${gameNetworkLabel}.`, hash);
      const receipt = await waitForReceipt(transaction);
      await playerQuery.refetch();
      update("confirmed", `${label} · transaction confirmée sur ${gameNetworkLabel}.`, receipt.hash);
    } catch (error) {
      if (isWalletRefusal(error)) {
        update("rejected", `${label} · signature refusée.`);
      } else if (isError(error, "TRANSACTION_REPLACED")) {
        update("failed", `${label} · transaction remplacée ou annulée dans le wallet.`, hash);
      } else if (isError(error, "CALL_EXCEPTION")) {
        update("failed", `${label} · le contrat a rejeté l’opération.`, hash);
      } else {
        update("failed", hash
          ? `${label} · confirmation indisponible. Vérifie la transaction avant de réessayer.`
          : `${label} · envoi impossible. Vérifie le wallet et le réseau.`, hash);
      }
      void playerQuery.refetch();
    } finally {
      sending.current = false;
    }
  }
  return {
    player, availability, round, activity: currentActivity, canPlay, canClaim, canWithdraw,
    faucetEmpty, playAction, playBlock, direct, options, selectedStake, canSelectStake,
    setStakeChoice, execute,
  } as const;
}

const GameContext = createContext<ReturnType<typeof useGameSession> | null>(null);

export function GameProvider({ children }: { children: ReactNode }) {
  return <GameContext.Provider value={useGameSession()}>{children}</GameContext.Provider>;
}

export function useGame() {
  const game = useContext(GameContext);
  if (!game) throw new Error("useGame nécessite GameProvider.");
  return game;
}
