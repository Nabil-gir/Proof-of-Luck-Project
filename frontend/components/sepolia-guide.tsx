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
            <h2>Demande des ETH de test</h2>
            <p>Ouvre le faucet externe de PK910, colle ton adresse puis sélectionne <strong>Start Mining</strong>. Le calcul utilise ton processeur et consomme de l’énergie. Tu peux aussi choisir un autre faucet.</p>
            <a className="gas-external" href="https://sepolia-faucet.pk910.de/" target="_blank" rel="noopener noreferrer">
              Ouvrir le faucet PK910 <ArrowUpRight size={16} />
            </a>
            <a className="gas-alternative" href="https://ethereum.org/fr/developers/docs/networks/#sepolia" target="_blank" rel="noopener noreferrer">
              Autres faucets sur ethereum.org <ArrowUpRight size={13} />
            </a>
          </li>
          <li>
            <h2>Récupère les ETH Sepolia</h2>
            <p>Une fois le minimum indiqué par le faucet atteint, arrête le calcul et réclame les ETH. Vérifie leur arrivée sur le même compte Sepolia. La disponibilité et le délai dépendent du faucet.</p>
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
          <p>Le faucet PK910 est indépendant de Proof of Luck. Vérifie le domaine <strong>sepolia-faucet.pk910.de</strong> avant de coller ton adresse.</p>
        </section>
      </div>
    </div>
  );
}
