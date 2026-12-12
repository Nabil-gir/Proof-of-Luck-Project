import { expect, test } from "@playwright/test";

for (const width of [320, 390, 768, 1440]) {
  test(`salle, journal, historique et règles à ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height: 900 });
    await page.goto("/");

    const wallet = page.getByRole("button", { name: "Connecter le wallet" });
    await expect(wallet).toBeEnabled();
    await expect(
      page.getByRole("button", { name: "Miser 10 LUCK" }),
    ).toBeDisabled();
    await expect(
      page.getByRole("button", { name: "Réclamer 100 LUCK" }),
    ).toBeDisabled();
    await expect(page.getByText("Contrat de jeu non raccordé.")).toBeVisible();
    await expect
      .poll(() =>
        page.evaluate(
          () => document.documentElement.scrollWidth <= window.innerWidth,
        ),
      )
      .toBe(true);

    await wallet.click();
    await expect(page.getByRole("dialog")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);

    const navigation = page.getByRole("navigation");
    await navigation.getByRole("link", { name: "Journal" }).click();
    await expect(
      page.getByText("Sélection du portefeuille ouverte."),
    ).toBeVisible();
    await navigation.getByRole("link", { name: "Historique" }).click();
    await expect(page.getByLabel("Adresse du joueur")).toBeVisible({ timeout: 15000 });
    await expect(page.getByRole("button", { name: "Rechercher" })).toBeDisabled();
    await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth)).toBe(width);
    await navigation.getByRole("link", { name: "Règles" }).click();
    await expect(
      page.getByRole("cell", { name: "360 LUCK", exact: true }),
    ).toBeVisible({ timeout: 15000 });
  });
}
