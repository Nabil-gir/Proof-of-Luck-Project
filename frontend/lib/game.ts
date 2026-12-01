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
import directGameAbi from "./abi/ProofOfLuckV2.json";
import tokenAbi from "./abi/LuckyToken.json";
import {
  confirmations,
  gameAddress,
  gameChain,
  gameRpc,
  isLocalGame,
  sepoliaCoordinator,
  tokenAddress,
} from "./game-config";

export const stake = parseEther("10");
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
  if (!tokenAddress || !gameAddress) return undefined;
  const direct = tokenAddress === gameAddress;
  const provider = new JsonRpcProvider(gameRpc, gameChain.id, { cacheTimeout: -1 });
  return {
    provider,
    token: new Contract(tokenAddress, tokenAbi, provider),
    game: new Contract(gameAddress, direct ? directGameAbi : gameAbi, provider),
    coordinator: isLocalGame ? undefined : new Contract(sepoliaCoordinator, fulfillmentAbi, provider),
    tokenAddress,
    gameAddress,
    direct,
  };
}

type Contracts = NonNullable<ReturnType<typeof openGame>>;

export async function checkDeployment(contracts: Contracts) {
  const { provider, token, game, tokenAddress, gameAddress, direct } = contracts;
  const [gameCode, tokenCode] = await Promise.all([
    provider.getCode(gameAddress),
    direct ? undefined : provider.getCode(tokenAddress),
  ]);
  if (tokenCode === "0x" || gameCode === "0x") throw new Error("Contrats absents du réseau.");
  const [linkedToken, coordinator, options, maxMultiplier, maxPending, decimals] = await Promise.all([
    direct ? gameAddress : game.luck() as Promise<string>,
    game.coordinator() as Promise<string>,
    direct
      ? game.stakeOptions() as Promise<bigint[]>
      : (game.STAKE() as Promise<bigint>).then((amount) => amount === stake ? [10n] : []),
    direct ? game.MAX_MULTIPLIER() as Promise<bigint> : 36n,
    game.MAX_PENDING() as Promise<bigint>,
    token.decimals() as Promise<bigint>,
  ]);
  if (
    linkedToken.toLowerCase() !== tokenAddress.toLowerCase() ||
    (!isLocalGame && coordinator.toLowerCase() !== sepoliaCoordinator) ||
    (direct ? options.length === 0 || options.some((amount: bigint) => amount <= 0n || amount > 1000n) : options[0] !== 10n) ||
    maxMultiplier !== 36n || maxPending !== 10n ||
    decimals !== 18n
  ) throw new Error("Déploiement inattendu.");
  return { options: Array.from(options) as bigint[] };
}

export async function readPlayer({ provider, token, game, gameAddress, coordinator, direct }: Contracts, player: string) {
  const blockNumber = await provider.getBlockNumber();
  const blockTag = Math.max(0, blockNumber - confirmations + 1);
  const atBlock = { blockTag };
  const [balance, allowance, nextClaimAt, supply, cap, credit, lastId, block, treasury, reserved, pendingGames] = await Promise.all([
    token.balanceOf(player, atBlock) as Promise<bigint>,
    direct ? 0n : token.allowance(player, gameAddress, atBlock) as Promise<bigint>,
    token.nextClaimAt(player, atBlock) as Promise<bigint>,
    token.totalSupply(atBlock) as Promise<bigint>,
    token.cap(atBlock) as Promise<bigint>,
    direct ? 0n : game.credits(player, atBlock) as Promise<bigint>,
    game.lastGameOf(player, atBlock) as Promise<bigint>,
    provider.getBlock(blockTag),
    direct ? token.balanceOf(gameAddress, atBlock) as Promise<bigint> : 0n,
    direct ? game.reservedMaxPayouts(atBlock) as Promise<bigint> : 0n,
    direct ? game.pendingGames(atBlock) as Promise<bigint> : 0n,
  ]);
  if (!block) throw new Error("Bloc indisponible.");
  let lastGame: { id: bigint; requestId: bigint; payout: bigint; multiplierTenths: bigint; stakeLuck: bigint; failedCallback?: string } | undefined;
  if (lastId) {
    const round = await game.games(lastId, atBlock);
    if (round.player.toLowerCase() !== player.toLowerCase()) throw new Error("Partie incohérente.");
    lastGame = {
      id: lastId,
      requestId: round.requestId,
      payout: direct ? round.payout : round.payoutLuck * luckUnit,
      multiplierTenths: direct ? round.multiplierTenths : round.payoutLuck,
      stakeLuck: direct ? round.stakeLuck : 10n,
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
  return { balance, allowance, nextClaimAt, supply, cap, credit, lastGame, blockTag, freeReserve: treasury - reserved, pendingGames, timestamp: BigInt(block.timestamp) };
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
