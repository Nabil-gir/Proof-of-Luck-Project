"use client";

import Link from "next/link";
import { ArrowUpRight, Check, Copy, Diamond, Gamepad2, ShieldCheck } from "lucide-react";
import { formatEther } from "ethers";
import { useState } from "react";
import { useGame } from "./game-provider";
import { useLuckWallet } from "./wallet-provider";
import { isLocalGame } from "@/lib/game-config";

export function SepoliaGuide() {
  const { address } = useLuckWallet();
  const { player } = useGame();
  const [copied, setCopied] = useState<string>();
  const [copyError, setCopyError] = useState(false);
  const balance = !isLocalGame ? player?.gasBalance : undefined;
  async function copyAddress() {
    if (!address) return;
    try {
      await navigator.clipboard.writeText(address);
      setCopied(address);
      setCopyError(false);
      setTimeout(() => setCopied(undefined), 2500);
    } catch {
      setCopyError(true);
    }
  }

  return (
    <div className="gas-layout">
      <section className="card panel gas-steps" aria-label="Guide de démarrage">
        <ol>
          <li>
            <h2>Prépare ton wallet de test</h2>
            <p>Dans MetaMask, affiche les réseaux de test et choisis Ethereum Sepolia. Copie l’adresse publique du compte que tu utiliseras pour jouer. Elle commence par 0x.</p>
            {address && (
              <div className="gas-address">
                <code>{address}</code>
                <button type="button" onClick={copyAddress}>
                  {copied === address ? <Check size={14} /> : <Copy size={14} />}
                  {copied === address ? "Copiée" : "Copier"}
                </button>
              </div>
            )}
            {copyError && <p role="status">Sélectionne et copie ton adresse manuellement.</p>}
          </li>
          <li>
            <h2>Demande 0,05 ETH Sepolia</h2>
            <p>Sur Google Cloud, vérifie que le réseau sélectionné est <strong>Ethereum Sepolia</strong>. Colle ton adresse publique dans le champ <strong>Wallet address or ENS name</strong>, puis clique sur <strong>Get 0.05 Sepolia ETH</strong>.</p>
            <a className="gas-external" href="https://cloud.google.com/application/web3/faucet/ethereum/sepolia" target="_blank" rel="noopener noreferrer">
              Ouvrir le faucet Google Cloud <ArrowUpRight size={16} />
            </a>
            <p>Google limite les demandes par compte et par adresse. Si Google exige un solde en ETH sur le réseau principal, choisis un autre faucet gratuit. N’achète rien.</p>
            <a className="gas-alternative" href="https://ethereum.org/fr/developers/docs/networks/#sepolia" target="_blank" rel="noopener noreferrer">
              Autres faucets sur ethereum.org <ArrowUpRight size={13} />
            </a>
          </li>
          <li>
            <h2>Vérifie ton solde</h2>
            <p>Dans MetaMask, vérifie que les ETH sont arrivés sur le même compte, sur Sepolia. Le délai dépend du réseau. Ces ETH de test servent à payer les frais de réclamation et de mise.</p>
          </li>
          <li>
            <h2>Réclame tes 100 LUCK</h2>
            <p>Retourne dans la salle de jeu, connecte ton wallet et choisis <strong>Réclamer 100 LUCK</strong>. Vérifie les frais dans le wallet. Une fois la transaction confirmée, choisis ta mise et signe la partie.</p>
          </li>
        </ol>
      </section>
      <div className="gas-side">
        <section className="card panel balance">
          <div className="section-title">
            <span className="icon-tile violet"><Diamond /></span>
            <h2>Frais de réseau</h2>
          </div>
          <p className="gas-value" role="status">
            {balance === undefined ? "Solde non disponible" : formatEther(balance).replace(".", ",") + " ETH Sepolia"}
          </p>
          <p>{isLocalGame ? "Le mode local utilise uniquement les ETH Hardhat."
            : balance === undefined ? (address ? "Vérifie le réseau Sepolia et le solde de ton wallet." : "Connecte ton wallet sur Sepolia pour afficher ton solde.")
            : balance === 0n ? "Il te faut des ETH de test pour envoyer ta première transaction."
            : "Garde de quoi couvrir la réclamation et chaque mise. Ton wallet estime les frais avant signature."}</p>
          <Link className="gas-external" href="/"><Gamepad2 size={17} /> Retour à la salle de jeu</Link>
        </section>
        <section className="card panel faucet">
          <div className="section-title">
            <span className="icon-tile cyan"><ShieldCheck /></span>
            <h2>À vérifier avant de jouer</h2>
          </div>
          <p>Utilise un compte de test distinct, sans fonds réels. Ne paie rien pour obtenir des ETH de test. Ne communique jamais ta phrase de récupération ni ta clé privée.</p>
          <p>Vérifie que tu es sur <strong>cloud.google.com</strong> avant de coller ton adresse. Proof of Luck ne la transmet pas automatiquement au faucet.</p>
        </section>
      </div>
    </div>
  );
}
