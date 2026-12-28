import { expect, test } from "@playwright/test";

test.skip(process.env.PLAYWRIGHT_LOCAL_GAME === "1", "Guide destiné à Sepolia");

for (const width of [320, 390, 768, 1440]) {
  test(`guide Sepolia sans wallet à ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    const external: string[] = [];
    page.on("request", r => {
      if (new URL(r.url()).hostname === "cloud.google.com") external.push(r.url());
    });
    await page.goto("/");
    await page.getByRole("link", { name: "Obtenir des ETH Sepolia gratuits" }).click();
    await expect(page).toHaveURL(/\/sepolia$/, { timeout: 20_000 });
    const faucet = page.getByRole("link", { name: "Ouvrir le faucet Google Cloud" });
    await expect(faucet).toHaveAttribute("href", "https://cloud.google.com/application/web3/faucet/ethereum/sepolia");
    await expect(faucet).toHaveAttribute("rel", /noreferrer/);
    await expect(faucet).toHaveAttribute("target", "_blank");
    await expect(page.getByText("Get 0.05 Sepolia ETH", { exact: true })).toBeVisible();
    await expect(page.getByRole("link", { name: /Autres faucets/ })).toHaveAttribute("href", "https://ethereum.org/fr/developers/docs/networks/#sepolia");
    await expect(page.getByText(/phrase de récupération/)).toBeVisible();
    await expect(page.getByRole("button", { name: "Copier" })).toHaveCount(0);
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    expect(external).toEqual([]);
    await page.getByRole("link", { name: "Retour à la salle de jeu" }).click();
    await expect(page.getByRole("button", { name: "Réclamer 100 LUCK" })).toBeDisabled();
  });
}
