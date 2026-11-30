import { expect, test } from "@playwright/test";
import { Contract, JsonRpcProvider, parseEther, toBeHex } from "ethers";
import { readFile } from "node:fs/promises";
import { parseEnv } from "node:util";

type WalletRequest = { method: string; params?: unknown[] };
type TestWallet = {
  answer: (approve: boolean) => void;
};

declare global {
  interface Window {
    requestHardhat: (request: WalletRequest) => Promise<unknown>;
    testGameWallet: TestWallet;
  }
}

test.skip(process.env.PLAYWRIGHT_LOCAL_GAME !== "1", "Démarre le déploiement Hardhat de démonstration.");

test("faucet, approbation exacte, VRF simulé et retrait sur Hardhat", async ({ page }) => {
  test.setTimeout(110_000);
  const config = parseEnv(await readFile(new URL("../.env.development.local", import.meta.url), "utf8"));
  const rpc = new JsonRpcProvider("http://127.0.0.1:8545", 31337, { cacheTimeout: -1 });
  expect((await rpc.getNetwork()).chainId).toBe(31337n);
  const [deployer, player] = await rpc.listAccounts();
  const address = await player.getAddress();
  const gameAbi = JSON.parse(await readFile(new URL("../lib/abi/ProofOfLuck.json", import.meta.url), "utf8"));
  const tokenAbi = JSON.parse(await readFile(new URL("../lib/abi/LuckyToken.json", import.meta.url), "utf8"));
  const token = new Contract(config.NEXT_PUBLIC_LUCK_TOKEN_ADDRESS!, tokenAbi, rpc);
  const game = new Contract(config.NEXT_PUBLIC_PROOF_OF_LUCK_ADDRESS!, gameAbi, rpc);
  const coordinator = await game.coordinator();
  // Le slot 0 du mock contient le prochain requestId. Les IDs réels sont des uint256.
  await rpc.send("hardhat_setStorageAt", [coordinator, "0x0", toBeHex(1n << 255n, 32)]);

  const allowed = new Set([
    "eth_chainId", "eth_blockNumber", "eth_estimateGas", "eth_sendTransaction",
    "eth_getTransactionByHash", "eth_getTransactionReceipt", "eth_getBlockByNumber",
    "eth_getBlockByHash", "eth_gasPrice", "eth_maxPriorityFeePerGas", "eth_getTransactionCount",
  ]);
  await page.exposeFunction("requestHardhat", async ({ method, params = [] }: WalletRequest) => {
    if (!allowed.has(method)) throw new Error(`Méthode hors scénario : ${method}`);
    if (method === "eth_sendTransaction" && (params[0] as { from: string }).from.toLowerCase() !== address.toLowerCase()) {
      throw new Error("Compte de démonstration inattendu.");
    }
    return rpc.send(method, params);
  });
  await page.addInitScript((account) => {
    let answer: ((approve: boolean) => void) | undefined;
    let connected = sessionStorage.getItem("testGameConnected") === "1";
    Object.defineProperty(window, "ethereum", {
      value: {
        on() {},
        removeListener() {},
        async request({ method, params }: WalletRequest) {
          if (method === "eth_chainId") return "0x7a69";
          if (method === "eth_accounts") return connected ? [account] : [];
          if (method === "eth_requestAccounts") {
            connected = true;
            sessionStorage.setItem("testGameConnected", "1");
            return [account];
          }
          if (method === "eth_sendTransaction") {
            await new Promise<void>((resolve, reject) => {
              answer = (approve) => {
                answer = undefined;
                if (approve) resolve();
                else reject(Object.assign(new Error("User rejected the request"), { code: 4001 }));
              };
            });
          }
          return window.requestHardhat({ method, params });
        },
      },
    });
    window.testGameWallet = { answer: (approve) => answer?.(approve) };
  }, address);

  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/");
  await page.getByRole("button", { name: "Connecter le wallet" }).click();
  await page.getByRole("button", { name: /Portefeuille du navigateur/i }).click();
  await expect(page.getByText("VRF simulé · Hardhat")).toBeVisible();
  const faucet = page.getByRole("button", { name: "Réclamer 100 LUCK" });
  const faucetStatus = page.locator("#faucet-status");
  const round = page.locator("#round-status");
  const frame = page.locator(".game-card");
  const answer = (approve: boolean) => page.evaluate((choice) => window.testGameWallet.answer(choice), approve);

  await faucet.click();
  await expect(faucetStatus).toContainText("confirme la transaction");
  await expect.poll(async () => {
    await answer(false);
    return faucetStatus.textContent();
  }).toContain("signature refusée");
  await expect(page.locator(".faucet")).toHaveAttribute("data-busy", "false");
  expect(await token.balanceOf(player)).toBe(0n);

  await rpc.send("evm_setAutomine", [false]);
  try {
    await faucet.click();
    await expect.poll(async () => {
      await answer(true);
      return faucetStatus.textContent();
    }, { timeout: 15_000 }).toContain("transaction envoyée");
    await expect(page.locator(".faucet")).toHaveAttribute("data-busy", "true");
    expect(await token.balanceOf(player)).toBe(0n);
    await rpc.send("evm_mine", []);
  } finally {
    await rpc.send("evm_setAutomine", [true]);
  }
  await expect(faucetStatus).toContainText("transaction confirmée", { timeout: 15_000 });
  expect(await token.balanceOf(player)).toBe(parseEther("100"));

  await page.getByRole("button", { name: "Approuver 10 LUCK" }).click();
  await expect.poll(async () => {
    await answer(true);
    return token.allowance(player, game);
  }).toBe(parseEther("10"));
  await page.getByRole("button", { name: "Miser 10 LUCK" }).click();
  await expect.poll(async () => {
    await answer(true);
    return round.textContent();
  }, { timeout: 15_000 }).toContain("En attente du VRF simulé");
  await expect(frame).toHaveAttribute("data-busy", "true");
  await expect(page.locator(".wheel-result")).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);

  const gameId = await game.lastGameOf(player);
  const requestId = (await game.games(gameId)).requestId;
  expect((await game.games(gameId)).payoutLuck).toBe(0n);
  await page.reload();
  await expect(round).toContainText(`Requête VRF n° ${requestId}`);
  const mock = new Contract(coordinator, ["function fulfill(uint256,uint256)"], deployer);
  await (await mock.fulfill(requestId, 9_830)).wait();

  await expect(page.locator(".wheel-result")).toHaveText("×5 · 50 LUCK");
  await expect(frame).toHaveAttribute("data-busy", "false");
  await expect(page.getByText(/Réponse VRF simulée reçue/)).toBeVisible();
  expect(await game.credits(player)).toBe(parseEther("50"));
  await page.getByRole("button", { name: "Retirer les gains" }).click();
  await expect.poll(async () => {
    await answer(true);
    return game.credits(player);
  }).toBe(0n);
  await expect(page.locator(".amount")).toContainText("140");
  await page.getByRole("link", { name: "Journal", exact: true }).click();
  await expect(page).toHaveURL(/\/journal$/, { timeout: 20_000 });
  await expect(page.getByText(/Réponse VRF simulée reçue/)).toBeVisible();
  await expect(page.getByText(/Retrait des gains · transaction confirmée/)).toBeVisible();
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
  rpc.destroy();
});
