import { FetchRequest, JsonRpcProvider, toQuantity, zeroPadValue } from "ethers";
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

function historyProvider(url: string) {
  const request = new FetchRequest(url);
  request.timeout = 6000;
  request.setThrottleParams({ maxAttempts: 1 });
  return new JsonRpcProvider(request, gameChain.id, { staticNetwork: true, batchMaxCount: 1 });
}

export async function readHistory(player: string, signal: AbortSignal) {
  const contracts = openGame();
  if (!contracts) throw new Error("Contrat indisponible");
  const { provider, game, gameAddress } = contracts;
  const primary = isLocalGame ? provider : historyProvider("https://rpc.sepolia.ethpandaops.io");
  const archive = isLocalGame ? undefined : historyProvider("https://sepolia.gateway.tenderly.co");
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
    const blockRange = isLocalGame ? 1400 : 9500;
    const fallbackRange = 1400;
    const parallel = isLocalGame ? 1 : 3;

    const getLogs = async (rpc: JsonRpcProvider, from: number, to: number): Promise<GameLog[]> => {
      signal.throwIfAborted();
      const filter = { address: gameAddress, topics, fromBlock: toQuantity(from), toBlock: toQuantity(to) };
      return rpc.send("eth_getLogs", [filter]);
    };

    const readRange = async (from: number) => {
      const to = Math.min(end, from + blockRange - 1);
      try {
        return await getLogs(primary, from, to);
      } catch (error) {
        if (!archive || signal.aborted) throw error;
        const logs: GameLog[] = [];
        for (let block = from; block <= to; block += fallbackRange) {
          logs.push(...await getLogs(archive, block, Math.min(to, block + fallbackRange - 1)));
        }
        return logs;
      }
    };

    for (let from = start; from <= end; from += parallel * blockRange) {
      const batch: Promise<GameLog[]>[] = [];
      for (let i = 0; i < parallel && from + i * blockRange <= end; i++) {
        batch.push(readRange(from + i * blockRange));
      }
      const logs = (await Promise.all(batch)).flat();
      signal.throwIfAborted();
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
    if (primary !== provider) primary.destroy();
    archive?.destroy();
    provider.destroy();
  }
}
