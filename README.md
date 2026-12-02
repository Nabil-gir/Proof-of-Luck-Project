# Proof of Luck

Interface de la roulette pédagogique Alyra sur Ethereum Sepolia. Le jeton LUCK est fictif. Le dossier `docs/` contient les règles du jeu, le modèle de solvabilité et le plan de vérification.

[Ouvrir la démonstration publique](https://proof-of-luck.vercel.app)

## Règles du jeu

`ProofOfLuck` permet de choisir **10, 20, 30, 50, 75, 100, 150, 200, 300, 400, 500, 700 ou 1 000 LUCK**. Le jeu et le jeton partagent une adresse. L’appel `play` débite la mise du signataire, couvre son gain maximal et demande le tirage en une transaction. Au règlement, le contrat transfère les LUCK directement au solde du joueur par une écriture dans son registre ERC-20.

Le maximum de **36 000 LUCK** pour une mise de 1 000 exige **35 000 LUCK libres avant encaissement**. Le contrat réserve le maximum de chaque partie et le libère lors du paiement.

Le parcours local conserve le barème et teste le paiement de 36 000 LUCK à un joueur dont le solde vient de tomber à zéro. Avec cet état de test, une simulation en lecture seule sur Sepolia a estimé le callback à **170 522 gas**. Le budget configuré est de **400 000 gas**.

## Déploiement Sepolia

Le jeton et le jeu partagent l’adresse `0xBAf9D7F821c58f5aA6474C526D7c14587077A010`. Le déploiement a créé 100 millions de LUCK de réserve et l’abonnement Chainlink existant a enregistré le contrat comme consommateur. Sourcify fournit les sources et réglages de compilation correspondant au bytecode déployé. [Déploiement](https://sepolia.etherscan.io/tx/0xc26512eee31d573ed54897446804bb42eb00d768e43f8e71155c83e77b64d3d0) · [Inscription auprès de Chainlink](https://sepolia.etherscan.io/tx/0x0cd6de41e535cce0cc77478ee9af0f31e7defdf755070ef55ee20b2544075b6d) · [Sources vérifiées](https://repo.sourcify.dev/11155111/0xBAf9D7F821c58f5aA6474C526D7c14587077A010)

La partie de vérification a débité **100 LUCK** en une transaction de mise sans autorisation ERC-20. Le callback Chainlink a donné **×1** et versé **100 LUCK** au solde du joueur dans son propre reçu. Après le règlement, le solde du joueur est de 100 LUCK, la réserve du jeu de 100 millions de LUCK et les engagements de zéro. [Faucet](https://sepolia.etherscan.io/tx/0x767b67c67b8e2c2c9287275d529925b8f767f1b2fa0a49c12445d4baf602dc20) · [Mise](https://sepolia.etherscan.io/tx/0x405fee02b393e300cf93ef9faf26159108cd7a7bd76da64ed22ef730f3ea64e3) · [Réponse Chainlink et versement](https://sepolia.etherscan.io/tx/0x2d631ac80ba5d5973fd9840465782832d33c37b6e335317f584ea3626eea1ca1)

## Lancer l’interface

Depuis la racine du projet, sous PowerShell avec Node.js 24 et npm :

```powershell
cd frontend
npm.cmd ci
npm.cmd run dev
```

Ouvrir l’adresse locale indiquée par Next.js. Les pages `/`, `/journal` et `/regles` partagent la session wallet. Le journal garde les 60 dernières entrées en mémoire jusqu’au rechargement. Les liens de navigation interne conservent la session.

La connexion utilise RainbowKit et wagmi. Une extension Ethereum injectée permet une connexion locale. Pour activer également WalletConnect, copier `frontend/.env.example` dans `frontend/.env.local`, renseigner l’identifiant **public** du projet Reown, configurer ses origines autorisées et redémarrer Next. Les wallets détectés dépendent du navigateur.

## Démonstration du jeu sur Hardhat

Depuis la racine, installe les dépendances des contrats et laisse tourner le nœud local dans un terminal.

```powershell
npm.cmd --prefix backend ci
npm.cmd --prefix backend run node | Where-Object { $_ -notmatch 'Private Key:' }
```

Dans un deuxième terminal, déploie les contrats sur Hardhat. Pour utiliser ton propre compte MetaMask sur ce réseau, définis d’abord `DEMO_PLAYER_ADDRESS` avec son adresse publique. Le script lui enverra 1 ETH simulé pour le gas local.

```powershell
npm.cmd --prefix backend run demo:deploy
npm.cmd --prefix frontend run dev
```

Le script vérifie la réserve et configure l’adresse du jeu et du jeton dans `frontend/.env.development.local`. Connecte le wallet au RPC local `http://127.0.0.1:8545`, identifiant de chaîne **31337**, symbole ETH. Réclame 100 LUCK, sélectionne **75 LUCK** puis signe la mise. Le journal indique le numéro de requête à utiliser dans un troisième terminal.

```powershell
$env:DEMO_REQUEST_ID = '1' # Remplacer par l’identifiant affiché.
$env:DEMO_VRF_WORD = '4000'
npm.cmd --prefix backend run demo:fulfill
```

Ce mot de démonstration donne **×0,7**, soit **52,5 LUCK**. Le wallet passe de 100 à 25 LUCK à la mise, puis à **77,5 LUCK** au règlement. L’interface indique **VRF simulé · Hardhat**. L’attente et le gain affichés viennent de la requête et du règlement exécutés sur le nœud local.

## Choix techniques

Next.js fournit le routage React et le build pour Vercel. Tailwind et shadcn/ui servent aux composants, Lucide aux icônes. RainbowKit et wagmi relient le wallet. Ethers utilise l’ABI exportée par `npm.cmd --prefix backend run export:abi`. Les paquets `@x402/*` résolvent les imports du SDK Coinbase dans les dépendances wallet.

Le front lit le solde et la dernière partie à la hauteur d’un même bloc. Il attend deux confirmations sur Sepolia pour afficher les reçus réussis et compte une confirmation sur Hardhat. Il retrouve la dernière partie à la reconnexion. Le journal de session conserve les hashes observés et affiche des liens Etherscan sur Sepolia. Les résultats anciens peuvent être restaurés à partir du stockage même si leurs événements sortent des 128 blocs interrogés pour retrouver le hash. Le halo suit les signatures, les confirmations et la requête VRF. La révélation du résultat respecte le mouvement réduit.

## Solvabilité et Chainlink

- À la mise, le contrat vérifie que le solde après encaissement couvre la somme des gains maximaux des parties en attente. Chaque partie réserve 36 fois sa mise. Si la demande VRF échoue, toute la mise est annulée.
- Au règlement, le contrat libère la réserve maximale de la partie et verse le gain depuis son registre ERC-20. Les transferts directs vers le jeu augmentent sa réserve.
- Le coordinateur Chainlink VRF v2.5 est immuable et seul autorisé à livrer les résultats. Les probabilités résultent de seuils fixes sur `word % 10000`. Le biais absolu est inférieur à `1 / 2**256` par case.
- Une requête sans réponse occupe une place et conserve sa réserve. Dix requêtes en attente bloquent les nouvelles mises. Sur Sepolia, surveiller le financement et attendre l’inscription du consommateur avant de miser. [Sécurité VRF](https://docs.chain.link/vrf/v2-5/security)

## Signer le déploiement sur Sepolia

Compile les contrats, configure `backend/.env` avec le RPC de test et l’adresse publique `SEPOLIA_DEPLOYER`, puis démarre la page locale.

```powershell
npm.cmd --prefix backend run build
npm.cmd --prefix backend run sepolia:prepare
```

Ouvre `http://127.0.0.1:3214` avec MetaMask. La page affiche le réseau, le destinataire et l’action à confirmer. Elle attend deux confirmations par transaction puis vérifie la configuration on-chain. Le suivi dans `.qa/sepolia-deployment.json` permet de reprendre depuis la même configuration et les mêmes artefacts compilés.

Pour utiliser un abonnement existant, renseigne `SEPOLIA_VRF_SUBSCRIPTION_ID` dans `backend/.env`. Le script vérifie que le signataire est propriétaire. Renseigne `SEPOLIA_VRF_FUND_ETH` pour compléter son solde. Un nouvel abonnement utilise par défaut 0,5 ETH Sepolia. Le contrat crée les 100 millions de LUCK de réserve dès son déploiement. Après avoir inscrit le consommateur et vérifié les sources, configure `NEXT_PUBLIC_PROOF_OF_LUCK_ADDRESS` dans le frontend. [Facturation VRF](https://docs.chain.link/vrf/v2-5/billing) · [Paramètres Sepolia](https://docs.chain.link/vrf/v2-5/supported-networks#ethereum-sepolia-testnet)

## Accès à préparer

| Service | Configuration nécessaire |
|---|---|
| GitHub | Le dépôt de la soutenance est [Proof-of-Luck-Project](https://github.com/Nabil-gir/Proof-of-Luck-Project). L’envoi utilise la connexion Git locale du porteur du projet. |
| Vercel | Compte ou équipe ayant accès au dépôt, racine du projet `frontend/`, préréglage Next.js. Fournir l’identifiant public Reown seulement si WalletConnect est activé. |
| Sepolia | Signatures dans MetaMask, ETH Sepolia pour le gas et `SEPOLIA_RPC_URL` configurée en local. |
| Chainlink VRF v2.5 | Abonnement Sepolia financé en ETH de test, contrat consommateur enregistré après déploiement. |
| Etherscan | Publication des sources correspondant au bytecode déployé, avec une clé API locale si la vérification est automatisée. |

Conserver `SEPOLIA_RPC_URL` dans `backend/.env`, ignoré par Git. Une variable `NEXT_PUBLIC_*` devient visible dans le navigateur. Le frontend utilise un RPC public pour les lectures.

[Créer une clé Infura](https://support.metamask.io/develop/account/api-keys/create-new-key) · [Supprimer une clé Infura](https://support.metamask.io/develop/account/api-keys/how-to-delete-a-key/) · [RainbowKit](https://rainbowkit.com/docs/installation) · [VRF sur Sepolia](https://docs.chain.link/vrf/v2-5/supported-networks#ethereum-sepolia-testnet)

## Vérifications locales

Depuis la racine, Hardhat 3 compile avec Solidity 0.8.39 et exécute les tests du faucet, des seuils, des cas limites VRF et de la solvabilité.

```powershell
npm.cmd --prefix backend run build
npm.cmd --prefix backend run typecheck
npm.cmd --prefix backend run coverage
npm.cmd --prefix backend run gas
```

Le rapport HTML de couverture est disponible dans `backend/coverage/html/`. Dans le scénario des dix gains ×36, le mock exécute chaque callback avec la limite de gas configurée pour le jeu. Les mesures de gas avec le mock ne prédisent pas le coût de la requête sur Sepolia.

La revue Slither 0.11.6 a relevé la comparaison de timestamp du faucet pour le délai de 24 heures et les écritures qui suivent la demande au coordinateur. Le coordinateur fournit l’identifiant à la demande et livre le résultat dans une transaction ultérieure. Le garde anti-réentrance couvre les mises. Le callback vérifie l’appelant et ignore les requêtes inconnues ou déjà réglées.

Depuis `frontend/` :

```powershell
npm.cmd test
npm.cmd run typecheck
npm.cmd run build
npx.cmd playwright install chromium
npm.cmd run test:e2e
```

Playwright démarre un serveur local si nécessaire. Pour utiliser Chrome déjà installé, définir `$env:PLAYWRIGHT_CHROMIUM_CHANNEL = 'chrome'` et lancer `npm.cmd run test:e2e`. Les scénarios contrôlent la navigation, la largeur de la page, la connexion et le changement de compte, le retour sur Sepolia, le refus et la préférence de mouvement réduit. Le fournisseur EIP-1193 injecté par les tests s’exécute hors chaîne.

Pour le parcours du jeu complet, déploie de nouveau les contrats sur Hardhat, lance le front en mode développement et exécute `game.spec.ts` avec `PLAYWRIGHT_LOCAL_GAME=1` et `PLAYWRIGHT_BASE_URL` pointant sur le serveur lancé. Ce test contrôle les reçus locaux et le solde en plus du rendu. Les tests d’interface Sepolia s’exécutent avec la configuration locale du jeu désactivée.

L’audit npm de l’arbre de production a relevé 12 alertes hautes et 8 modérées après les mises à jour compatibles. Les alertes restantes concernent les dépendances des SDK wallet, principalement Zod et uuid. La version d’audit proposée de wagmi n’est pas dans la plage déclarée par RainbowKit. Le parcours de test couvre le portefeuille injecté. Le QR WalletConnect et les dépendances restantes sont à vérifier avant l’ouverture publique. [Avis de sécurité Zod](https://github.com/advisories/GHSA-mrhx-c7xc-m3w5) · [Avis de sécurité uuid](https://github.com/advisories/GHSA-w5hq-g745-h8pq) · [RainbowKit 2.2.11](https://www.npmjs.com/package/@rainbow-me/rainbowkit/v/2.2.11)
