import { readFile } from "node:fs/promises";
import { parseEnv } from "node:util";
import { network } from "hardhat";

const target = parseEnv(await readFile(new URL("../../frontend/.env.development.local", import.meta.url), "utf8"));
const request = process.env.DEMO_REQUEST_ID ?? "";
const word = process.env.DEMO_VRF_WORD ?? "";
if (!/^\d+$/.test(request) || !/^\d+$/.test(word)) {
  throw new Error("Indique DEMO_REQUEST_ID et DEMO_VRF_WORD sous forme d'entiers positifs ou nuls.");
}

const { ethers } = await network.create();
if ((await ethers.provider.getNetwork()).chainId !== 31337n || target.NEXT_PUBLIC_PROOF_OF_LUCK_NETWORK !== "local") {
  throw new Error("Ce script utilise exclusivement le VRF simulé sur Hardhat.");
}

const address = ethers.getAddress(target.NEXT_PUBLIC_PROOF_OF_LUCK_ADDRESS ?? "");
if (address !== ethers.getAddress(target.NEXT_PUBLIC_LUCK_TOKEN_ADDRESS ?? "")) {
  throw new Error("Démarre la démo du nouveau jeu avec npm run demo:deploy.");
}
const game = await ethers.getContractAt("ProofOfLuckV2", address);
const gameId = await game.gameByRequest(BigInt(request));
if (gameId === 0n || (await game.games(gameId)).payout !== 0n) {
  throw new Error("La requête indiquée doit correspondre à une partie en attente.");
}
const coordinator = await ethers.getContractAt("MockVrfCoordinator", await game.coordinator());
const receipt = await (await coordinator.fulfill(BigInt(request), BigInt(word))).wait();
console.log(`Réponse simulée confirmée sur Hardhat dans la transaction ${receipt?.hash}.`);
