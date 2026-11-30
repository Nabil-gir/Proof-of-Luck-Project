import { readFile, writeFile } from "node:fs/promises";
import { network } from "hardhat";

const { ethers } = await network.create();
if ((await ethers.provider.getNetwork()).chainId !== 31337n) {
  throw new Error("Ce script utilise exclusivement le réseau Hardhat local.");
}

const config = new URL("../../frontend/.env.development.local", import.meta.url);
const marker = "# Adresses de démonstration générées sur Hardhat.";
const player = process.env.DEMO_PLAYER_ADDRESS ? ethers.getAddress(process.env.DEMO_PLAYER_ADDRESS) : undefined;
const existing = await readFile(config, "utf8").catch((error: NodeJS.ErrnoException) => {
  if (error.code === "ENOENT") return "";
  throw error;
});
if (existing && !existing.startsWith(marker + "\n")) {
  throw new Error("Le fichier .env.development.local existe déjà. Conserve tes variables et ajoute les adresses manuellement.");
}

const [deployer] = await ethers.getSigners();
const token = await ethers.deployContract("LuckyToken", [deployer]);
const coordinator = await ethers.deployContract("MockVrfCoordinator");
const game = await ethers.deployContract("ProofOfLuck", [
  token,
  coordinator,
  ethers.id("VRF Hardhat"),
  1n,
]);
const reserve = await token.INITIAL_RESERVE();
await (await token.transfer(game, reserve)).wait();
if (await token.balanceOf(game) !== reserve) throw new Error("Réserve initiale incomplète.");
if (player) {
  await (await deployer.sendTransaction({ to: player, value: ethers.parseEther("1") })).wait();
}

const tokenAddress = await token.getAddress();
const gameAddress = await game.getAddress();
await writeFile(config, [
  marker,
  "NEXT_PUBLIC_PROOF_OF_LUCK_NETWORK=local",
  `NEXT_PUBLIC_LUCK_TOKEN_ADDRESS=${tokenAddress}`,
  `NEXT_PUBLIC_PROOF_OF_LUCK_ADDRESS=${gameAddress}`,
  "",
].join("\n"));
console.log(`LUCK ${tokenAddress}\nProof of Luck ${gameAddress}\nRéserve initiale : ${ethers.formatEther(reserve)} LUCK`);
