# Proof of Luck

Interface de la roulette pédagogique Alyra sur Ethereum Sepolia. Le jeton LUCK est fictif. Le dossier `docs/` contient les règles du jeu, le modèle de solvabilité et le plan de vérification.

## Lancer l’interface

Depuis la racine du projet, sous PowerShell avec Node.js 24 et npm :

```powershell
cd frontend
npm.cmd ci
npm.cmd run dev
```

Ouvrir l’adresse locale indiquée par Next.js. Les pages `/`, `/journal` et `/regles` partagent la session wallet. Le journal garde les 60 dernières entrées en mémoire jusqu’au rechargement. Les liens de navigation interne conservent la session.

La connexion utilise RainbowKit et wagmi. Une extension Ethereum injectée permet une connexion locale. Pour activer également WalletConnect, copier `frontend/.env.example` dans `frontend/.env.local`, renseigner l’identifiant **public** du projet Reown, configurer ses origines autorisées et redémarrer Next. Les wallets détectés dépendent du navigateur.

## Données affichées

| Disponible | Source |
|---|---|
| Compte connecté, changement de compte, réseau, refus et erreurs de connexion | État du connecteur et réponses du wallet |
| Mise de 10 LUCK, table des gains et règles du faucet | Cahier des charges |
| Solde, crédit retirable, faucet, mise et tirage | Attend les contrats compilés, testés et raccordés |

Une valeur inconnue apparaît avec un tiret. La roue de la salle de jeu est une illustration au repos. Le modèle de présentation dans `frontend/lib/round.ts` distingue signature, envoi, attente VRF, réponse reçue, règlement et erreur. Ces états du jeu resteront inaccessibles en production jusqu’au raccordement. Les tests de présentation emploient leurs propres données, sans transaction. Le halo suit les opérations wallet en cours et respecte la préférence de mouvement réduit.

## Choix techniques

Next.js fournit le routage React et le build pour Vercel. TypeScript décrit les états du wallet et du jeu. Tailwind et le bouton shadcn/ui servent aux composants, Lucide aux icônes. RainbowKit s’appuie sur wagmi, viem et TanStack Query pour les connecteurs et leur état. Les paquets `@x402/*` résolvent des imports du SDK Coinbase inclus dans cet arbre. L’interface ne propose aucun paiement x402. Le client ethers.js prévu pour le jeu sera intégré à partir des ABI compilées. Les commentaires NatSpec seront ajoutés aux contrats avec leur implémentation.

## Raccordement des contrats

1. Valider le stockage, l’autorité réelle sur le coordinateur VRF, le règlement différé et l’éventuel droit de pause. Ces décisions restent ouvertes.
2. Implémenter `LuckyToken` et son faucet. Vérifier la réserve initiale de 100 M LUCK, le plafond absolu de 110 M et la limite glissante de 24 heures par adresse.
3. Implémenter le jeu avec un coordinateur VRF local. Tester la couverture maximale, dix tirages à ×36, les réponses hors ordre, l’absence de double crédit et les retraits indépendants. Vérifier après chaque opération que le solde réel couvre les crédits et 360 LUCK par partie non réglée.
4. Après autorisation, vérifier le déploiement sur Sepolia, l’identité du token et du jeu, les paramètres VRF et le financement de l’abonnement. Exporter les ABI produites par la compilation, les adresses vérifiées et le bloc de déploiement.
5. Lire le solde et les gains sur les contrats. Autoriser exactement 10 LUCK par mise. Relier la demande wallet à son hash, contrôler le reçu et associer le requestId au joueur et à la partie. Relire le résultat et le crédit avant de les afficher. Traiter les changements de compte ou de réseau, les transactions remplacées et les réorganisations. Restaurer les parties en attente après rechargement à partir de la chaîne.

## Accès à préparer

| Service | Configuration nécessaire |
|---|---|
| GitHub | Le dépôt de la soutenance est [Proof-of-Luck-Project](https://github.com/Nabil-gir/Proof-of-Luck-Project). L’envoi utilise la connexion Git locale du porteur du projet. |
| Vercel | Compte ou équipe ayant accès au dépôt, racine du projet `frontend/`, préréglage Next.js. Fournir l’identifiant public Reown seulement si WalletConnect est activé. |
| Sepolia | Signataire de test contrôlé localement, ETH Sepolia pour le gas et RPC dédié au futur backend. Toute clé privée qui a été partagée ou publiée doit être remplacée avec un nouveau compte. |
| Chainlink VRF v2.5 | Abonnement Sepolia financé en LINK de test ou ETH Sepolia, contrat consommateur enregistré après déploiement. |
| Etherscan | Clé API locale pour la vérification automatisée future et publication des sources correspondant au bytecode déployé. |

Pour remplacer l’identifiant Infura exposé, créer une nouvelle clé dans le tableau de bord MetaMask Developer, sélectionner Ethereum Sepolia, mettre à jour les consommateurs légitimes puis supprimer l’ancienne clé. Conserver la nouvelle URL complète dans le coffre de configuration du futur backend sous le nom `SEPOLIA_RPC_URL`. Une variable `NEXT_PUBLIC_*` devient visible dans le navigateur. Le frontend actuel utilise le transport public Sepolia de viem.

[Créer une clé Infura](https://support.metamask.io/develop/account/api-keys/create-new-key) · [Supprimer une clé Infura](https://support.metamask.io/develop/account/api-keys/how-to-delete-a-key/) · [RainbowKit](https://rainbowkit.com/docs/installation) · [VRF sur Sepolia](https://docs.chain.link/vrf/v2-5/supported-networks#ethereum-sepolia-testnet)

## Vérifications locales

Depuis `frontend/` :

```powershell
npm.cmd test
npm.cmd run typecheck
npm.cmd run build
npx.cmd playwright install chromium
npm.cmd run test:e2e
```

Playwright démarre un serveur local si nécessaire. Pour utiliser Chrome déjà installé, définir `$env:PLAYWRIGHT_CHROMIUM_CHANNEL = 'chrome'` et lancer `npm.cmd run test:e2e`. Les scénarios contrôlent la navigation, la largeur de la page, la connexion et le changement de compte, le retour sur Sepolia, le refus et la préférence de mouvement réduit. Le fournisseur EIP-1193 injecté par les tests s’exécute hors chaîne.

L’audit npm de l’arbre de production a relevé 12 alertes hautes et 8 modérées après les mises à jour compatibles. Les alertes restantes concernent les dépendances des SDK wallet, principalement Zod et uuid. La version d’audit proposée de wagmi n’est pas dans la plage déclarée par RainbowKit. Le parcours de test couvre le portefeuille injecté. Le QR WalletConnect et les dépendances restantes sont à vérifier avant l’ouverture publique. [Avis de sécurité Zod](https://github.com/advisories/GHSA-mrhx-c7xc-m3w5) · [Avis de sécurité uuid](https://github.com/advisories/GHSA-w5hq-g745-h8pq) · [RainbowKit 2.2.11](https://www.npmjs.com/package/@rainbow-me/rainbowkit/v/2.2.11)
