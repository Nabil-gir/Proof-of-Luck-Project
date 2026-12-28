"use client";

import { useQuery } from "@tanstack/react-query";
import { BrowserProvider, isError, type Eip1193Provider } from "ethers";
import { createContext, useContext, useEffect, useRef, useState, type ReactNode } from "react";
import { useConfig } from "wagmi";
import { getAccount } from "wagmi/actions";
import { gameChain, gameNetworkLabel, isLocalGame } from "@/lib/game-config";
import { checkDeployment, findGameTransaction, formatLuck, luckUnit, openGame, readBetReceipt, readPlayer, requestedGameFromReceipt, waitForReceipt } from "@/lib/game";
import { betConfirmations, type RoundState } from "@/lib/round";
import { isWalletRefusal, useLuckWallet } from "./wallet-provider";

type Action = "claim" | "play";
type Activity = {
  player: string;
  action: Action;
  phase: "signature" | "broadcast" | "confirmed" | "rejected" | "failed";
  message: string;
  hash?: string;
  sentAt?: number;
  requestedGame?: { id: bigint; requestId: bigint };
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
    queryKey: ["deployment", gameChain.id, contracts?.gameAddress],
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
  const options = deployment.data?.options ?? [10n];
  const selectedStake = options.includes(stakeChoice) ? stakeChoice : options[0];
  const selectedAmount = selectedStake * luckUnit;
  const lastGame = player?.lastGame;
  const ready = !!player && !playerQuery.isError;
  const busy = activity?.phase === "signature" || activity?.phase === "broadcast";
  const currentActivity = onGameChain && activity?.player === address ? activity : undefined;
  const requestedGame = currentActivity?.requestedGame;
  const confirmedRequest = requestedGame && (!lastGame || lastGame.id < requestedGame.id) ? requestedGame : undefined;
  const observationKey = lastGame && address
    ? `${address}:${lastGame.id}:${lastGame.requestId}:${lastGame.payout}:${lastGame.failedCallback ?? ""}`
    : undefined;
  const knownGameHash = lastGame?.failedCallback ?? (
    lastGame?.payout === 0n && requestedGame?.id === lastGame.id && requestedGame.requestId === lastGame.requestId ? currentActivity?.hash : undefined
  );
  const gameProof = useQuery({
    queryKey: ["game-proof", gameChain.id, contracts?.gameAddress, observationKey],
    queryFn: async () => (await findGameTransaction(contracts!, address!, player!)) ?? null,
    enabled: !!contracts && !!observationKey && !knownGameHash,
    staleTime: Infinity,
    retry: 2,
    refetchInterval: ({ state }) => lastGame?.payout === 0n && state.status === "error" ? 15_000 : false,
  });
  const observedHash = knownGameHash ?? gameProof.data ?? undefined;
  const pending = !!confirmedRequest || lastGame?.payout === 0n;
  const faucetEmpty = !!player && player.cap === player.supply;
  const playBlock = player && (
    player.balance < selectedAmount
      ? "Solde LUCK insuffisant pour cette mise."
      : player.pendingGames >= 10n
        ? "Dix parties sont déjà en attente."
        : player.freeReserve < selectedAmount * 35n
          ? "Réserve libre insuffisante pour couvrir cette mise."
          : undefined
  );
  const noGas = !isLocalGame && player?.gasBalance === 0n;
  const canPlay = ready && !noGas && !pending && !busy && !playBlock;
  const canSelectStake = ready && !busy && !pending;
  const canClaim = ready && !noGas && !busy && !confirmedRequest && !faucetEmpty && player.timestamp >= player.nextClaimAt;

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
  else if (confirmedRequest) round = { phase: "awaitingVrf", requestId: confirmedRequest.requestId };
  else if (availability && round.phase !== "awaitingVrf") round = { phase: "failed", message: availability };
  const roundHash = confirmedRequest && round.phase === "awaitingVrf"
    ? currentActivity?.hash
    : round.phase === "awaitingVrf" || round.phase === "settled"
      ? observedHash
      : round.phase === "failed" && round.message === failedCallbackMessage ? lastGame?.failedCallback : undefined;

  const broadcasting = currentActivity?.action === "play" && currentActivity.phase === "broadcast";
  const betHash = broadcasting ? currentActivity.hash : round.phase === "awaitingVrf" ? roundHash : undefined;
  const sentAt = betHash && betHash === currentActivity?.hash ? currentActivity?.sentAt : undefined;
  const target = isLocalGame ? 1 : deployment.data?.requestConfirmations;
  const receiptQuery = useQuery({
    queryKey: ["bet-receipt", gameChain.id, contracts?.gameAddress, address, betHash],
    queryFn: () => readBetReceipt(contracts!, address!, betHash!),
    enabled: !!contracts && !!address && !!betHash && !!target,
    refetchInterval: ({ state: { data } }) =>
      data && target && betConfirmations(data.head, data.blockNumber, target) === target ? false : 4_000,
    retry: 1,
  });
  const receipt = receiptQuery.data;
  const blockHash = receipt?.blockHash;
  const inclusionTime = useQuery({
    queryKey: ["bet-time", gameChain.id, blockHash],
    enabled: !!contracts && !!blockHash && !sentAt,
    queryFn: async () => {
      const block = await contracts!.provider.getBlock(blockHash!);
      return block ? block.timestamp * 1000 : null;
    },
    staleTime: Infinity,
  });
  const head = receipt && (!player || receipt.head > player.blockNumber) ? receipt.head : player?.blockNumber;
  const progress = {
    head,
    target,
    count: head !== undefined && target && receipt?.request && (broadcasting ||
      (round.phase === "awaitingVrf" && receipt.request.requestId === round.requestId))
      ? betConfirmations(head, receipt.blockNumber, target) : undefined,
    sentAt,
    minedAt: inclusionTime.data,
    unavailable: playerQuery.isError || receiptQuery.isError || (!betHash && gameProof.isError),
  };

  useEffect(() => {
    if (!lastGame || !observationKey || (!observedHash && !gameProof.isFetched)) return;
    if (observationKey === lastObservation.current) return;
    lastObservation.current = observationKey;
    const text = lastGame.failedCallback
      ? failedCallbackMessage
      : lastGame.payout === 0n
        ? `Partie n° ${lastGame.id}. Mise de ${formatLuck(lastGame.stakeLuck * luckUnit)} LUCK confirmée, couverture réservée. Requête ${isLocalGame ? "VRF simulée" : "Chainlink VRF"} n° ${lastGame.requestId} en attente.`
        : `${isLocalGame ? "Réponse VRF simulée" : "Réponse Chainlink VRF"} reçue. ${formatLuck(lastGame.payout)} LUCK versés au solde pour la partie n° ${lastGame.id}.`;
    const tone = lastGame.failedCallback ? "error" : lastGame.payout === 0n ? "info" : "success";
    record(text, tone, observedHash);
  }, [gameProof.isFetched, lastGame, observationKey, observedHash, record]);

  async function execute(action: Action) {
    const allowed = action === "claim" ? canClaim : canPlay;
    if (sending.current || !allowed || !address || !contracts) return;
    sending.current = true;
    const label = action === "play" ? `Mise de ${formatLuck(selectedAmount)} LUCK` : "Réclamation de 100 LUCK";
    let sentAt: number | undefined;
    const update = (phase: Activity["phase"], message: string, hash?: string, requestedGame?: Activity["requestedGame"]) => {
      setActivity({ action, phase, message, hash, sentAt, requestedGame, player: address });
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
      const game = contracts.game.connect(signer) as typeof contracts.game;
      update("signature", `${label} · confirme la transaction dans ton wallet.`);
      const transaction = await (action === "claim" ? game.claimDaily() : game.play(selectedStake));
      hash = transaction.hash;
      sentAt = Date.now();
      update("broadcast", `${label} · transaction envoyée, confirmation attendue sur ${gameNetworkLabel}.`, hash);
      const receipt = await waitForReceipt(transaction);
      const confirmed = `${label} · transaction confirmée sur ${gameNetworkLabel}.`;
      if (action === "play") {
        update("confirmed", confirmed, receipt.hash, requestedGameFromReceipt(contracts, address, receipt));
      }
      await playerQuery.refetch();
      if (action === "claim") update("confirmed", confirmed, receipt.hash);
    } catch (error) {
      if (isWalletRefusal(error)) {
        update("rejected", `${label} · signature refusée.`);
      } else if (isError(error, "TRANSACTION_REPLACED")) {
        update("failed", `${label} · transaction remplacée ou annulée dans le wallet.`, error.receipt.hash);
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
    player, noGas, availability, round, roundHash, progress, activity: currentActivity, canPlay, canClaim,
    faucetEmpty, playBlock, options, selectedStake, canSelectStake,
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
