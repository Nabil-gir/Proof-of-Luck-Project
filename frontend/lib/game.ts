import {
  Contract,
  JsonRpcProvider,
  formatEther,
  isError,
  parseEther,
  type TransactionReceipt,
  type TransactionResponse,
} from "ethers";
import gameAbi from "./abi/ProofOfLuck.json";
import {
  confirmations,
  gameAddress,
  gameChain,
  gameRpc,
  isLocalGame,
  sepoliaCoordinator,
} from "./game-config";

export const luckUnit = parseEther("1");
const number = new Intl.NumberFormat("fr-FR");
const fulfillmentAbi = [
  "event RandomWordsFulfilled(uint256 indexed requestId,uint256 outputSeed,uint256 indexed subId,uint96 payment,bool nativePayment,bool success,bool onlyPremium)",
];

export function formatLuck(amount: bigint | undefined) {
  if (amount === undefined) return "—";
  const [whole, fraction] = formatEther(amount).split(".");
  return number.format(BigInt(whole)) + (fraction === "0" ? "" : `,${fraction}`);
}

export function openGame() {
  if (!gameAddress) return undefined;
  const provider = new JsonRpcProvider(gameRpc, gameChain.id, { cacheTimeout: -1 });
  return {
    provider,
    game: new Contract(gameAddress, gameAbi, provider),
    coordinator: isLocalGame ? undefined : new Contract(sepoliaCoordinator, fulfillmentAbi, provider),
    gameAddress,
  };
}

type Contracts = NonNullable<ReturnType<typeof openGame>>;

export async function checkDeployment(contracts: Contracts) {
  const { provider, game, gameAddress } = contracts;
  if (await provider.getCode(gameAddress) === "0x") throw new Error("Contrat absent du réseau.");
  const [coordinator, options, maxMultiplier, maxPending, decimals, requestConfirmations, version] = await Promise.all([
    game.coordinator() as Promise<string>,
    game.stakeOptions() as Promise<bigint[]>,
    game.MAX_MULTIPLIER() as Promise<bigint>,
    game.MAX_PENDING() as Promise<bigint>,
    game.decimals() as Promise<bigint>,
    game.REQUEST_CONFIRMATIONS() as Promise<bigint>,
    game.GAME_VERSION() as Promise<bigint>,
  ]);
  if (
    (!isLocalGame && coordinator.toLowerCase() !== sepoliaCoordinator) ||
    options.length === 0 || options.some((amount) => amount <= 0n || amount > 1000n) ||
    maxMultiplier !== 36n || maxPending !== 10n ||
    version !== 2n || decimals !== 18n || requestConfirmations < 1n
  ) throw new Error("Déploiement inattendu.");
  return { requestConfirmations: Number(requestConfirmations), options: Array.from(options) as bigint[] };
}

export async function readPlayer({ provider, game, gameAddress, coordinator }: Contracts, player: string) {
  const blockNumber = await provider.getBlockNumber();
  const blockTag = Math.max(0, blockNumber - confirmations + 1);
  const atBlock = { blockTag };
  const [balance, nextClaimAt, supply, cap, lastId, block, treasury, reserved, pendingGames, gasBalance] = await Promise.all([
    game.balanceOf(player, atBlock) as Promise<bigint>,
    game.nextClaimAt(player, atBlock) as Promise<bigint>,
    game.totalSupply(atBlock) as Promise<bigint>,
    game.cap(atBlock) as Promise<bigint>,
    game.lastGameOf(player, atBlock) as Promise<bigint>,
    provider.getBlock(blockTag),
    game.balanceOf(gameAddress, atBlock) as Promise<bigint>,
    game.reservedMaxPayouts(atBlock) as Promise<bigint>,
    game.pendingGames(atBlock) as Promise<bigint>,
    provider.getBalance(player, blockTag).catch(() => undefined),
  ]);
  if (!block) throw new Error("Bloc indisponible.");
  let lastGame: { id: bigint; requestId: bigint; payout: bigint; multiplierTenths: bigint; stakeLuck: bigint; failedCallback?: string } | undefined;
  if (lastId) {
    const round = await game.games(lastId, atBlock);
    if (round.player.toLowerCase() !== player.toLowerCase()) throw new Error("Partie incohérente.");
    lastGame = {
      id: lastId,
      requestId: round.requestId,
      payout: round.payout,
      multiplierTenths: round.multiplierTenths,
      stakeLuck: round.stakeLuck,
    };
    if (lastGame.payout === 0n && coordinator) {
      const filter = coordinator.filters.RandomWordsFulfilled(lastGame.requestId);
      const replies = await coordinator.queryFilter(filter, Math.max(0, blockTag - 127), blockTag).catch(() => []);
      for (const log of replies) {
        const reply = coordinator.interface.parseLog(log);
        if (reply?.args.success === false) lastGame.failedCallback = log.transactionHash;
      }
    }
  }
  return { balance, gasBalance, nextClaimAt, supply, cap, lastGame, blockTag, blockNumber, freeReserve: treasury - reserved, pendingGames, timestamp: BigInt(block.timestamp) };
}

export async function findGameTransaction(
  { game }: Contracts,
  player: string,
  snapshot: Awaited<ReturnType<typeof readPlayer>>,
) {
  const { lastGame, blockTag } = snapshot;
  if (!lastGame) return undefined;
  if (lastGame.failedCallback) return lastGame.failedCallback;
  const event = lastGame.payout === 0n ? "GameRequested" : "GameSettled";
  const filter = game.filters[event](lastGame.id, player, lastGame.requestId);
  const events = await game.queryFilter(filter, Math.max(0, blockTag - 127), blockTag);
  return events[0]?.transactionHash;
}

export function requestedGameFromReceipt(contracts: Contracts, player: string, receipt: TransactionReceipt) {
  const { game, gameAddress } = contracts;
  const topic = game.getEvent("GameRequested").fragment.topicHash;
  for (const log of receipt.logs) {
    if (log.address.toLowerCase() !== gameAddress.toLowerCase() || log.topics[0] !== topic) continue;
    const request = game.interface.parseLog(log);
    if (request?.args.player.toLowerCase() === player.toLowerCase()) {
      return { id: request.args.gameId as bigint, requestId: request.args.requestId as bigint };
    }
  }
}

export async function readBetReceipt(contracts: Contracts, player: string, hash: string) {
  const { provider } = contracts;
  const [receipt, head] = await Promise.all([
    provider.getTransactionReceipt(hash),
    provider.getBlockNumber(),
  ]);
  if (!receipt || receipt.status !== 1 || receipt.blockNumber > head) return { head };
  const request = requestedGameFromReceipt(contracts, player, receipt);
  if (!request) return { head };
  return { head, request, blockNumber: receipt.blockNumber, blockHash: receipt.blockHash };
}

export async function waitForReceipt(transaction: TransactionResponse): Promise<TransactionReceipt> {
  try {
    const receipt = await transaction.wait(confirmations, 180_000);
    if (!receipt || receipt.status !== 1) throw new Error("Reçu absent ou échec.");
    return receipt;
  } catch (error) {
    if (isError(error, "TRANSACTION_REPLACED") && error.reason === "repriced" && error.receipt.status === 1) {
      return error.receipt;
    }
    throw error;
  }
}
