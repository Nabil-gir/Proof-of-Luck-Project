import { createServer, type IncomingMessage, type ServerResponse } from "node:http";
import { mkdir, readFile, rename, writeFile } from "node:fs/promises";
import {
  Contract,
  ContractFactory,
  Interface,
  JsonRpcProvider,
  formatEther,
  getAddress,
  keccak256,
  parseEther,
  toQuantity,
  type TransactionReceipt,
} from "ethers";

const port = 3214;
const origin = `http://127.0.0.1:${port}`;
const wallet = getAddress(process.env.SEPOLIA_DEPLOYER ?? "");
const rpc = process.env.SEPOLIA_RPC_URL;
if (!rpc || new URL(rpc).protocol !== "https:") throw new Error("RPC Sepolia HTTPS requis.");
const subscriptionId = process.env.SEPOLIA_VRF_SUBSCRIPTION_ID?.trim() || undefined;
if (subscriptionId && (!/^\d+$/.test(subscriptionId) || BigInt(subscriptionId) === 0n)) {
  throw new Error("Identifiant Chainlink invalide.");
}
const deposit = parseEther(process.env.SEPOLIA_VRF_FUND_ETH || (subscriptionId ? "0" : "0.5"));
if (deposit < 0n || (deposit === 0n && !subscriptionId)) throw new Error("Financement VRF invalide.");

// Ethereum Sepolia, VRF v2.5, abonnement et gas lane à 500 gwei.
const coordinatorAddress = getAddress("0x9ddfaca8183c41ad55329bdeed9f6a8d53168b1b");
const keyHash = "0x787d74caea10b2b357790d5b5247c2f63d1d91572a9846f780606e4d953677ae";
const chain = 11155111;
const coordinatorAbi = [
  "function createSubscription() returns (uint256)",
  "function fundSubscriptionWithNative(uint256) payable",
  "function addConsumer(uint256,address)",
  "function getSubscription(uint256) view returns (uint96 balance,uint96 nativeBalance,uint64 reqCount,address subOwner,address[] consumers)",
  "event SubscriptionCreated(uint256 indexed subId,address owner)",
  "event SubscriptionFundedWithNative(uint256 indexed subId,uint256 oldNativeBalance,uint256 newNativeBalance)",
] as const;
const coordinatorInterface = new Interface(coordinatorAbi);
const provider = new JsonRpcProvider(rpc, chain, { cacheTimeout: -1 });
const coordinator = new Contract(coordinatorAddress, coordinatorAbi, provider);
const reserve = parseEther("100000000");
type Step = "subscription" | "fund" | "game" | "consumer";
const steps: Step[] = [];
if (!subscriptionId) steps.push("subscription");
if (deposit > 0n) steps.push("fund");
steps.push("game", "consumer");
type Addresses = { subscriptionId?: string; game?: string };
type Progress = Addresses & {
  fingerprint: string;
  done: Partial<Record<Step, string>>;
  pending?: { step: Step; hash: string };
};
type Prepared = { step: Step; title: string; detail: string; transaction: { from: string; to?: string; data: string; value: string } };

const artifactPath = new URL("../artifacts/contracts/ProofOfLuck.sol/ProofOfLuck.json", import.meta.url);
const [artifact, html, js] = await Promise.all([
  readFile(artifactPath, "utf8"),
  readFile(new URL("./deploy-sepolia.html", import.meta.url), "utf8"),
  readFile(new URL("./deploy-sepolia.js", import.meta.url), "utf8"),
]);
const gameArtifact = JSON.parse(artifact) as { abi: string[]; bytecode: string };
const folder = new URL("../../.qa/", import.meta.url);
await mkdir(folder, { recursive: true });
const progressPath = new URL("sepolia-credits-v2.json", folder);
const temporaryPath = new URL("sepolia-credits-v2.tmp", folder);
const fingerprint = [chain, wallet, coordinatorAddress, keyHash, deposit, keccak256(gameArtifact.bytecode), subscriptionId].join("/");
let progress: Progress = await readFile(progressPath, "utf8")
  .then((text) => JSON.parse(text) as Progress)
  .catch((error: NodeJS.ErrnoException) => {
    if (error.code === "ENOENT") return { fingerprint, subscriptionId, done: {} };
    throw error;
  });
if (progress.fingerprint !== fingerprint) throw new Error("Le suivi Sepolia existant correspond à une autre configuration.");

let lastFailure: string | undefined;
let queue = Promise.resolve();

function serial<T>(task: () => Promise<T>) {
  const result = queue.then(task);
  queue = result.then(() => undefined, () => undefined);
  return result;
}

async function save(next: Progress) {
  await writeFile(temporaryPath, JSON.stringify(next, null, 2) + "\n");
  await rename(temporaryPath, progressPath);
  progress = next;
}

function describe(step: Step, title: string, detail: string, data: string, to?: string, value = 0n): Prepared {
  return { step, title, detail, transaction: { from: wallet, to, data, value: toQuantity(value) } };
}

async function prepare(): Promise<Prepared | undefined> {
  const step = steps.find((name) => !progress.done[name]);
  switch (step) {
    case "subscription":
      return describe(step, "Créer l’abonnement Chainlink VRF", "Le wallet connecté restera propriétaire de l’abonnement Sepolia.", coordinatorInterface.encodeFunctionData("createSubscription"), coordinatorAddress);
    case "fund":
      return describe(step, "Financer l’abonnement VRF", `Dépôt de ${formatEther(deposit)} ETH Sepolia. Les frais réseau sont indiqués par MetaMask.`, coordinatorInterface.encodeFunctionData("fundSubscriptionWithNative", [progress.subscriptionId]), coordinatorAddress, deposit);
    case "game": {
      const contract = new ContractFactory(gameArtifact.abi, gameArtifact.bytecode);
      return describe(step, "Déployer Proof of Luck V2 sur Sepolia", "Le contrat crée directement sa réserve de 100 millions de LUCK et fixe le coordinateur VRF.", (await contract.getDeployTransaction(coordinatorAddress, keyHash, progress.subscriptionId)).data);
    }
    case "consumer":
      return describe(step, "Inscrire le jeu comme consommateur VRF", `Le contrat ${progress.game} pourra demander des tirages avec cet abonnement.`, coordinatorInterface.encodeFunctionData("addConsumer", [progress.subscriptionId, progress.game]), coordinatorAddress);
  }
}

async function validateResult(step: Step, receipt: TransactionReceipt): Promise<Addresses> {
  switch (step) {
    case "subscription": {
      for (const log of receipt.logs) {
        if (log.address.toLowerCase() !== coordinatorAddress.toLowerCase()) continue;
        const event = coordinatorInterface.parseLog(log);
        if (event?.name === "SubscriptionCreated" && event.args.owner.toLowerCase() === wallet.toLowerCase()) {
          const subId = event.args.subId.toString();
          const sub = await coordinator.getSubscription(subId);
          if (sub.subOwner.toLowerCase() === wallet.toLowerCase()) return { subscriptionId: subId };
        }
      }
      throw new Error("Création d’abonnement introuvable dans le reçu.");
    }
    case "fund": {
      const sub = await coordinator.getSubscription(progress.subscriptionId);
      const verified = receipt.logs.some((log) => {
        if (getAddress(log.address) !== coordinatorAddress) return false;
        const event = coordinatorInterface.parseLog(log);
        return event?.name === "SubscriptionFundedWithNative"
          && event.args.subId.toString() === progress.subscriptionId
          && BigInt(event.args.newNativeBalance) - BigInt(event.args.oldNativeBalance) === deposit;
      });
      if (!verified || sub.nativeBalance < parseEther("0.4")) throw new Error("Financement VRF insuffisant ou non confirmé.");
      return {};
    }
    case "game": {
      if (!receipt.contractAddress) throw new Error("Adresse de jeu absente du reçu.");
      const game = new Contract(receipt.contractAddress, gameArtifact.abi, provider);
      const [vrf, sub] = await Promise.all([game.coordinator(), game.subscriptionId()]);
      if (getAddress(vrf) !== coordinatorAddress || sub.toString() !== progress.subscriptionId) {
        throw new Error("Configuration VRF inattendue.");
      }
      if (await game.GAME_VERSION() !== 2n || await game.keyHash() !== keyHash) throw new Error("Version ou clé VRF inattendue.");
      if (await game.balanceOf(receipt.contractAddress) !== reserve || await game.cap() !== parseEther("110000000")) {
        throw new Error("Réserve ou plafond du jeton inattendu.");
      }
      return { game: receipt.contractAddress };
    }
    case "consumer": {
      const sub = await coordinator.getSubscription(progress.subscriptionId);
      if (!sub.consumers.some((address: string) => getAddress(address) === progress.game) || sub.nativeBalance < parseEther("0.4")) {
        throw new Error("Abonnement VRF non prêt.");
      }
      return {};
    }
  }
}

async function checkPending() {
  const pending = progress.pending;
  if (!pending) return;
  const prepared = await prepare();
  if (!prepared || prepared.step !== pending.step) throw new Error("Étape de déploiement inattendue.");
  const [tx, receipt] = await Promise.all([provider.getTransaction(pending.hash), provider.getTransactionReceipt(pending.hash)]);
  if (!tx || !receipt || (await receipt.confirmations()) < 2) return;
  const expected = prepared.transaction;
  if (getAddress(tx.from) !== wallet || tx.chainId !== BigInt(chain) ||
      tx.to?.toLowerCase() !== expected.to?.toLowerCase() ||
      tx.data.toLowerCase() !== expected.data.toLowerCase() || tx.value !== BigInt(expected.value)) {
    lastFailure = "Le hash correspond à une autre transaction. Vérifie l’activité de MetaMask avant de reprendre.";
    await save({ ...progress, pending: undefined });
    return;
  }
  if (receipt.status !== 1) {
    lastFailure = "La chaîne indique un échec. La transaction peut être préparée de nouveau.";
    await save({ ...progress, pending: undefined });
    return;
  }
  const results = await validateResult(pending.step, receipt);
  await save({ ...progress, ...results, pending: undefined, done: { ...progress.done, [pending.step]: pending.hash } });
  lastFailure = undefined;
  console.log(`Étape ${pending.step} confirmée : ${pending.hash}`);
}

async function state() {
  await checkPending();
  const next = await prepare();
  return { wallet, chain, next, pending: progress.pending, done: progress.done, game: progress.game, total: steps.length, error: lastFailure };
}

async function acceptHash(request: IncomingMessage) {
  let body = "";
  for await (const chunk of request) {
    body += chunk.toString();
    if (body.length > 512) throw new Error("Requête trop grande.");
  }
  const { step, hash } = JSON.parse(body);
  if (typeof hash !== "string" || !/^0x[0-9a-f]{64}$/i.test(hash)) throw new Error("Hash invalide.");
  const next = await prepare();
  if (progress.done[step as Step] === hash) return;
  if (next?.step !== step || (progress.pending && progress.pending.hash !== hash)) throw new Error("Une autre transaction est déjà suivie.");
  if (progress.pending?.hash === hash) return;
  await save({ ...progress, pending: { step, hash } });
  lastFailure = undefined;
}

function send(response: ServerResponse, status: number, type: string, data: string) {
  response.writeHead(status, {
    "Content-Type": type,
    "Cache-Control": "no-store",
    "X-Content-Type-Options": "nosniff",
    "Content-Security-Policy": "default-src 'self'; style-src 'self' 'unsafe-inline'; frame-ancestors 'none'; base-uri 'none'",
  });
  response.end(data);
}

try {
  if ((await provider.getNetwork()).chainId !== BigInt(chain) || await provider.getCode(coordinatorAddress) === "0x") {
    throw new Error();
  }
  const balance = await provider.getBalance(wallet);
  if (!progress.done.fund && balance <= deposit) throw new Error();
  if (progress.subscriptionId) {
    const sub = await coordinator.getSubscription(progress.subscriptionId);
    if (getAddress(sub.subOwner) !== wallet) throw new Error();
    if (!progress.done.fund && sub.nativeBalance + deposit < parseEther("0.4")) throw new Error();
  } else if (deposit < parseEther("0.4")) {
    throw new Error();
  }
} catch {
  console.error("Impossible de vérifier le réseau Sepolia, le coordinateur ou le solde de financement.");
  provider.destroy();
  process.exit(1);
}

createServer(async (request, response) => {
  if (request.headers.host !== new URL(origin).host) {
    send(response, 403, "text/plain", "Hôte inattendu.");
    return;
  }
  try {
    if (request.method === "GET" && request.url === "/") {
      send(response, 200, "text/html; charset=utf-8", html);
    } else if (request.method === "GET" && request.url === "/deploy.js") {
      send(response, 200, "text/javascript; charset=utf-8", js);
    } else if (request.method === "GET" && request.url === "/api/state") {
      send(response, 200, "application/json", JSON.stringify(await serial(state)));
    } else if (request.method === "POST" && request.url === "/api/submitted" && request.headers.origin === origin) {
      await serial(() => acceptHash(request));
      send(response, 200, "application/json", "{}");
    } else {
      send(response, 404, "text/plain", "Non trouvé.");
    }
  } catch {
    send(response, 503, "application/json", JSON.stringify({ error: "Suivi momentanément indisponible. Vérifie le hash dans MetaMask avant de signer à nouveau." }));
  }
}).listen(port, "127.0.0.1", () => console.log(`Signature Sepolia : ${origin}`));
