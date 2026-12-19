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

test("mise variable en une signature et gain versé au solde sur Hardhat", async ({ page }) => {
  test.setTimeout(110_000);
  const config = parseEnv(await readFile(new URL("../.env.development.local", import.meta.url), "utf8"));
  const rpc = new JsonRpcProvider("http://127.0.0.1:8545", 31337, { cacheTimeout: -1 });
  page.once("close", () => rpc.destroy());
  expect((await rpc.getNetwork()).chainId).toBe(31337n);
  const [deployer, player] = await rpc.listAccounts();
  const address = await player.getAddress();
  const gameAbi = JSON.parse(await readFile(new URL("../lib/abi/ProofOfLuck.json", import.meta.url), "utf8"));
  const game = new Contract(config.NEXT_PUBLIC_PROOF_OF_LUCK_ADDRESS!, gameAbi, rpc);
  const coordinator = await game.coordinator();
  const sentCalls: string[] = [];
  // Le slot 0 du mock contient le prochain requestId. Les IDs réels sont des uint256.
  await rpc.send("hardhat_setStorageAt", [coordinator, "0x0", toBeHex(1n << 255n, 32)]);

  const allowed = new Set([
    "eth_chainId", "eth_blockNumber", "eth_estimateGas", "eth_sendTransaction",
    "eth_getTransactionByHash", "eth_getTransactionReceipt", "eth_getBlockByNumber",
    "eth_getBlockByHash", "eth_gasPrice", "eth_maxPriorityFeePerGas", "eth_getTransactionCount",
  ]);
  await page.exposeFunction("requestHardhat", async ({ method, params = [] }: WalletRequest) => {
    if (!allowed.has(method)) throw new Error(`Méthode hors scénario : ${method}`);
    if (method === "eth_sendTransaction") {
      const transaction = params[0] as { from: string; to: string; data: string };
      if (transaction.from.toLowerCase() !== address.toLowerCase() ||
          transaction.to.toLowerCase() !== config.NEXT_PUBLIC_PROOF_OF_LUCK_ADDRESS!.toLowerCase()) {
        throw new Error("Compte ou contrat de démonstration inattendu.");
      }
      const call = game.interface.parseTransaction({ data: transaction.data });
      if (!call) throw new Error("Appel du jeu inconnu.");
      sentCalls.push(call.name);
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
  expect(await game.balanceOf(player)).toBe(0n);

  await rpc.send("evm_setAutomine", [false]);
  try {
    await faucet.click();
    await expect.poll(async () => {
      await answer(true);
      return faucetStatus.textContent();
    }, { timeout: 15_000 }).toContain("transaction envoyée");
    await expect(page.locator(".faucet")).toHaveAttribute("data-busy", "true");
    expect(await game.balanceOf(player)).toBe(0n);
    await rpc.send("evm_mine", []);
  } finally {
    await rpc.send("evm_setAutomine", [true]);
  }
  await expect(faucetStatus).toContainText("transaction confirmée", { timeout: 15_000 });
  expect(await game.balanceOf(player)).toBe(parseEther("100"));

  const picker = page.getByRole("combobox", { name: "Montant de la mise" });
  await expect(picker.locator("option")).toHaveCount(13);
  await expect(picker.locator('option[value="1000"]')).toBeDisabled();
  await picker.selectOption("75");
  await expect(page.getByRole("button", { name: /Approuver/ })).toHaveCount(0);
  const play = page.getByRole("button", { name: "Miser 75 LUCK" });
  const track = page.locator(".bet-track");
  const orbit = page.locator(".game-status .draw-orbit");
  const proof = round.locator(".round-proof");
  await play.click();
  await expect(round).toContainText("confirme la transaction dans ton wallet");
  await expect(proof).toHaveCount(0);
  await expect.poll(async () => {
    await answer(false);
    return round.textContent();
  }).toContain("signature refusée");
  await expect(proof).toHaveCount(0);
  await expect(frame).toHaveAttribute("data-busy", "false");
  await expect(orbit).toHaveCount(0);
  await expect(track).toHaveCount(0);

  await rpc.send("evm_setAutomine", [false]);
  let stakeHash: string | null = null;
  try {
    await play.click();
    await expect.poll(async () => {
      await answer(true);
      return round.textContent();
    }, { timeout: 15_000 }).toContain("Confirmation de la mise en cours");
    await expect(round).toContainText("confirmation attendue sur Hardhat local");
    await expect(proof).toHaveAttribute("title", /^0x[0-9a-f]{64}$/i);
    stakeHash = await proof.getAttribute("title");
    await expect(orbit).toBeVisible();
    await expect(track.locator("[data-state=done]")).toHaveCount(0);
    await expect(page.getByRole("timer")).toContainText("depuis l’envoi");
    await expect(frame).toHaveAttribute("data-busy", "true");
    await expect(page.getByText("Tirage en cours", { exact: true })).toHaveCount(0);
    await expect(page.locator(".wheel-result")).toHaveCount(0);
    expect(await game.lastGameOf(player)).toBe(0n);
    await rpc.send("evm_mine", []);
  } finally {
    await rpc.send("evm_setAutomine", [true]);
  }
  await expect(round).toContainText("En attente du VRF simulé", { timeout: 15_000 });
  await expect(round).not.toContainText("Confirmation de la mise en cours");
  await expect(track.locator("[data-state=done]")).toHaveCount(1);
  await expect(frame).toHaveAttribute("data-busy", "true");
  await expect(page.getByText("Tirage en cours", { exact: true })).toBeVisible();
  await expect(page.getByRole("link", { name: "Suivre dans le journal" })).toHaveAttribute("href", "/journal");
  await expect(page.locator(".scene").locator(".draw-orbit")).toHaveCount(0);
  await expect(page.locator(".game-status").locator(".draw-orbit")).toBeVisible();
  await expect(orbit).toHaveCSS("width", "36px");
  await page.setViewportSize({ width: 1440, height: 900 });
  await expect(orbit).toBeVisible();
  await expect(orbit).toHaveCSS("width", "36px");
  await page.setViewportSize({ width: 390, height: 844 });
  await expect.poll(() => orbit.evaluate((el) => getComputedStyle(el, "::before").animationName)).toBe("draw-orbit-spin");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect.poll(() => orbit.evaluate((el) => getComputedStyle(el, "::before").animationName)).toBe("none");
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await expect(page.locator(".wheel-result")).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);

  const gameId = await game.lastGameOf(player);
  const pendingGame = await game.games(gameId);
  const requestId = pendingGame.requestId;
  const requestEvents = await game.queryFilter(game.filters.GameRequested(gameId, address, requestId));
  expect(stakeHash).toBe(requestEvents[0].transactionHash);
  await expect(proof).toHaveAttribute("title", stakeHash!);
  expect(pendingGame.stakeLuck).toBe(75n);
  expect(pendingGame.payout).toBe(0n);
  expect(await game.balanceOf(player)).toBe(parseEther("25"));
  expect(await game.allowance(player, game)).toBe(0n);
  expect(sentCalls).toEqual(["claimDaily", "play"]);
  await page.reload();
  await expect(round).toContainText(`Requête VRF n° ${requestId}`);
  await expect(proof).toHaveAttribute("title", stakeHash!);
  await expect(page.getByRole("timer")).toContainText("depuis l’inclusion");
  const mock = new Contract(coordinator, ["function fulfill(uint256,uint256)"], deployer);
  const fulfillment = await mock.fulfill(requestId, 3_999);
  await fulfillment.wait();

  const result = page.locator(".bet-row .wheel-result");
  const multiplier = result.locator(".wheel-multiplier");
  await expect(multiplier).toHaveText("×0,4");
  await expect(track).toHaveCount(0);
  await expect(page.getByRole("timer")).toHaveCount(0);
  await expect(multiplier).toHaveCSS("font-weight", "800");
  await expect(page.locator(".scene .wheel-result")).toHaveCount(0);
  await expect(multiplier).toHaveCSS("animation-name", "result-colors");
  await expect(multiplier).toHaveCSS("animation-iteration-count", "infinite");
  await expect(result.locator(".wheel-payout")).toHaveText("30 LUCK versés");
  await expect(proof).toHaveAttribute("title", fulfillment.hash);
  await expect.poll(() => result.evaluate((el) => getComputedStyle(el, "::after").animationName)).toBe("orbit");
  await expect.poll(() => result.evaluate((el) => getComputedStyle(el, "::after").animationIterationCount)).toBe("infinite");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(multiplier).toHaveCSS("animation-name", "none");
  await expect.poll(() => result.evaluate((el) => getComputedStyle(el, "::after").animationName)).toBe("none");
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await expect(result).toHaveCSS("opacity", "1");
  for (const width of [320, 390, 768, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    const [select, button, badge] = await Promise.all([
      picker.boundingBox(),
      page.locator(".bet-button").boundingBox(),
      result.boundingBox(),
    ]);
    expect(select).not.toBeNull();
    expect(button).not.toBeNull();
    expect(badge).not.toBeNull();
    const stake = select!;
    const submit = button!;
    const payout = badge!;
    expect(stake.height).toBe(submit.height);
    expect(stake.y).toBeCloseTo(submit.y, 0);
    expect(payout.y + payout.height / 2).toBeCloseTo(submit.y + submit.height / 2, 0);
    expect(payout.x + payout.width / 2).toBeCloseTo((stake.x + stake.width + submit.x) / 2, 0);
    expect(payout.x).toBeGreaterThan(stake.x + stake.width);
    expect(payout.x + payout.width).toBeLessThan(submit.x);
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
  }
  await page.setViewportSize({ width: 390, height: 844 });
  await expect(page.getByText("Tirage en cours", { exact: true })).toHaveCount(0);
  await expect(frame).toHaveAttribute("data-busy", "false");
  await expect(page.getByText(/Réponse VRF simulée reçue/)).toBeVisible();
  expect(await game.balanceOf(player)).toBe(parseEther("55"));
  expect(await game.reservedMaxPayouts()).toBe(0n);
  await expect(page.getByRole("button", { name: "Retirer les gains" })).toHaveCount(0);
  await expect(page.locator(".amount")).toContainText("55");
  await page.getByRole("button", { name: "Miser 10 LUCK" }).click();
  await expect(round).toContainText("confirme la transaction dans ton wallet");
  await expect(result).toHaveCount(0);
  await expect.poll(async () => {
    await answer(false);
    return round.textContent();
  }).toContain("signature refusée");
  await expect(multiplier).toHaveCSS("animation-iteration-count", "infinite");
  expect(sentCalls).toEqual(["claimDaily", "play"]);
  await page.getByRole("link", { name: "Journal", exact: true }).click();
  await expect(page).toHaveURL(/\/journal$/, { timeout: 20_000 });
  await expect(page.getByText(/Réponse VRF simulée reçue/)).toBeVisible();
  await expect(page.getByText(/30 LUCK versés au solde/)).toBeVisible();
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(390);
});
