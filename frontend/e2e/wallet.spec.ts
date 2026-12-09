import { expect, test, type Page } from "@playwright/test";

declare global {
  interface Window {
    walletFixture: {
      answer: (accept: boolean) => void;
      changeAccount: () => void;
      changeNetwork: () => void;
      pending: () => boolean;
    };
  }
}

async function openWallet(page: Page) {
  // Ce fournisseur de test est isolé du RPC. Il permet de contrôler le moment
  // où le portefeuille répond et émet les événements prévus par EIP-1193.
  await page.addInitScript(() => {
    let accounts: string[] = [];
    let chainId = "0xaa36a7";
    let answer: ((accept: boolean) => void) | undefined;
    type Listener = (data: unknown) => void;
    const listeners = new Map<string, Set<Listener>>();
    const emit = (event: string, value: unknown) => {
      for (const listener of listeners.get(event) ?? []) listener(value);
    };
    const provider = {
      on(event: string, listener: Listener) {
        const group = listeners.get(event) ?? new Set<Listener>();
        group.add(listener);
        listeners.set(event, group);
      },
      removeListener(event: string, listener: Listener) {
        listeners.get(event)?.delete(listener);
      },
      async request({
        method,
        params,
      }: {
        method: string;
        params?: { chainId: string }[];
      }) {
        switch (method) {
          case "eth_chainId":
            return chainId;
          case "eth_accounts":
            return accounts;
          case "eth_requestAccounts":
            return new Promise<string[]>((resolve, reject) => {
              answer = (accept) => {
                answer = undefined;
                if (!accept) {
                  reject(
                    Object.assign(new Error("User rejected the request"), {
                      code: 4001,
                    }),
                  );
                  return;
                }
                accounts = ["0x0000000000000000000000000000000000000001"];
                resolve(accounts);
              };
            });
          case "wallet_switchEthereumChain":
            chainId = params![0].chainId;
            emit("chainChanged", chainId);
            return null;
          case "wallet_revokePermissions":
            accounts = [];
            return null;
          default:
            throw Object.assign(
              new Error(`Méthode de test indisponible : ${method}`),
              { code: 4200 },
            );
        }
      },
    };
    Object.defineProperty(window, "ethereum", { value: provider });
    window.walletFixture = {
      answer: (accept) => {
        if (!answer) throw new Error("Aucune demande en attente");
        answer(accept);
      },
      pending: () => !!answer,
      changeAccount: () => {
        accounts = ["0x0000000000000000000000000000000000000002"];
        emit("accountsChanged", accounts);
      },
      changeNetwork: () => {
        chainId = "0x1";
        emit("chainChanged", chainId);
      },
    };
  });
  const origin = new URL(
    process.env.PLAYWRIGHT_BASE_URL ?? "http://127.0.0.1:3210",
  ).origin;
  await page.route(/^https?:/, (route) =>
    new URL(route.request().url()).origin === origin
      ? route.continue()
      : route.abort(),
  );
  await page.goto("/journal");
  await page.getByRole("button", { name: "Connecter le wallet" }).click();
  await page
    .getByRole("button", { name: /Portefeuille du navigateur/i })
    .click();
  await expect
    .poll(() => page.evaluate(() => window.walletFixture.pending()))
    .toBe(true);
  await expect(page.locator(".wallet-wrap")).toHaveAttribute(
    "data-busy",
    "true",
  );
}

test("refus de connexion et arrêt du halo en mouvement réduit", async ({
  page,
}) => {
  await page.setViewportSize({ width: 320, height: 740 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openWallet(page);
  const frame = page.locator(".wallet-wrap");
  expect(
    await frame.evaluate(
      (element) => getComputedStyle(element, "::after").animationName,
    ),
  ).toBe("none");
  await expect
    .poll(() =>
      page.evaluate(
        () => document.documentElement.scrollWidth <= window.innerWidth,
      ),
    )
    .toBe(true);
  await page.evaluate(() => window.walletFixture.answer(false));
  await expect(frame).toHaveAttribute("data-busy", "false");
  await expect(page.locator("li[data-tone=error]")).toContainText(
    "demande refusée",
  );
  await expect(page.locator(".wallet-button")).toHaveText(
    "Connecter le wallet",
  );
});

test("connexion, changement de compte, retour sur Sepolia et déconnexion", async ({
  page,
}) => {
  await openWallet(page);
  const frame = page.locator(".wallet-wrap");
  await expect
    .poll(() =>
      frame.evaluate(
        (element) => getComputedStyle(element, "::after").animationName,
      ),
    )
    .toBe("orbit");
  await page.evaluate(() => window.walletFixture.answer(true));
  await expect(frame).toHaveAttribute("data-busy", "false");
  const button = page.locator(".wallet-button");
  await expect(button).toHaveText("0x0000…0001");
  await expect(
    page.getByText("Réseau Sepolia confirmé par le portefeuille."),
  ).toBeVisible();
  await page.evaluate(() => window.walletFixture.changeAccount());
  await expect(button).toHaveText("0x0000…0002");
  await page.evaluate(() => window.walletFixture.changeNetwork());
  await expect(button).toHaveText("Passer sur Sepolia");
  await button.click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: /Sepolia/i })
    .click();
  await expect(button).toHaveText("0x0000…0002");
  await button.click();
  await page
    .getByRole("dialog")
    .getByRole("button", { name: /déconnecter|déconnexion/i })
    .click();
  await expect(button).toHaveText("Connecter le wallet");
  await expect(
    page.getByText("Portefeuille déconnecté.", { exact: true }),
  ).toBeVisible();
});
