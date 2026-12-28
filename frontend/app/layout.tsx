import type { Metadata } from "next";
import { Analytics } from "@vercel/analytics/next";
import "@rainbow-me/rainbowkit/styles.css";
import "./globals.css";
import { WalletProvider } from "@/components/wallet-provider";
import { GameProvider } from "@/components/game-provider";

export const metadata: Metadata = {
  title: "Proof of Luck · Arcade Sepolia",
  description: "La roulette à multiplicateurs en LUCK sur Ethereum Sepolia.",
};

export default function RootLayout({
  children,
}: Readonly<{ children: React.ReactNode }>) {
  return (
    <html lang="fr">
      <body>
        <WalletProvider>
          <GameProvider>{children}</GameProvider>
        </WalletProvider>
        <Analytics />
      </body>
    </html>
  );
}
