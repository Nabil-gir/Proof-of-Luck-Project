import { JsonRpcProvider, toQuantity, zeroPadValue } from "ethers";
import { confirmations, gameChain, isLocalGame } from "./game-config";
import { openGame } from "./game";

type GameLog = {
  topics: string[];
  data: string;
  blockNumber: string;
  blockTimestamp?: string;
  transactionHash: string;
};

export type HistoryRow = {
  id: bigint;
  stake: bigint;
  block: number;
  timestamp?: number;
  hash: string;
  result?: { multiplier: bigint; payout: bigint; hash: string };
};

export async function readHistory(player: string, signal: AbortSignal) {
  const contracts = openGame();
  if (!contracts) throw new Error("Contrat indisponible");
  const { provider, game, gameAddress } = contracts;
  const archive = isLocalGame ? undefined : new JsonRpcProvider("https://sepolia.gateway.tenderly.co", gameChain.id);
  try {
    const end = Math.max(0, await provider.getBlockNumber() - confirmations + 1);
    const lastId: bigint = await game.lastGameOf(player, { blockTag: end });
    if (lastId === 0n) return { rows: [], end };

    // Bloc du déploiement Sepolia référencé dans le README.
    let start = 0;
    if (!isLocalGame && gameAddress.toLowerCase() === "0x569c40de03c05d6b90bd53844efa1d6fd2b3ee77") {
      start = 12_282_169;
    } else if (!isLocalGame) {
      let high = end;
      while (start < high) {
        signal.throwIfAborted();
        const mid = Math.floor((start + high) / 2);
        if (await provider.getCode(gameAddress, mid) === "0x") start = mid + 1;
        else high = mid;
      }
    }

    const events = ["GameRequested", "GameSettled"].map(name => game.getEvent(name).fragment.topicHash);
    const topics = [events, null, zeroPadValue(player, 32)];
    const games = new Map<bigint, HistoryRow>();
    const blockRange = 1400;
    for (let from = start; from <= end; from += blockRange) {
      const to = Math.min(end, from + blockRange - 1);
      signal.throwIfAborted();
      const filter = { address: gameAddress, topics, fromBlock: toQuantity(from), toBlock: toQuantity(to) };
      let logs: GameLog[];
      try {
        logs = await provider.send("eth_getLogs", [filter]);
      } catch (error) {
        // Certains nœuds publics ne conservent plus les anciens événements.
        if (!archive || signal.aborted) throw error;
        logs = await archive.send("eth_getLogs", [filter]);
      }
      for (const log of logs) {
        const event = game.interface.parseLog(log);
        if (!event || event.args.player.toLowerCase() !== player.toLowerCase()) continue;
        const id: bigint = event.args.gameId;
        if (event.name === "GameRequested") {
          games.set(id, {
            id, stake: event.args.stakeLuck, hash: log.transactionHash,
            block: Number(log.blockNumber),
            timestamp: log.blockTimestamp ? Number(log.blockTimestamp) * 1000 : undefined,
          });
        } else {
          const row = games.get(id);
          if (!row) throw new Error("Mise introuvable");
          row.result = {
            multiplier: event.args.multiplierTenths, payout: event.args.payout, hash: log.transactionHash,
          };
        }
      }
    }
    const rows = Array.from(games.values()).reverse();
    if (rows[0]?.id !== lastId || rows.slice(1).some(row => !row.result)) {
      throw new Error("Historique incomplet");
    }
    return { rows, end };
  } finally {
    archive?.destroy();
    provider.destroy();
  }
}
