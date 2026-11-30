# Proof of Luck

Interface de la roulette pédagogique Alyra sur Ethereum Sepolia. Le jeton LUCK est fictif. Le dossier `docs/` contient les règles du jeu, le modèle de solvabilité et le plan de vérification.

[Ouvrir la démonstration publique](https://proof-of-luck.vercel.app)

## Premier déploiement sur Sepolia

| Contrat | Adresse et activité | Sources vérifiées |
|---|---|---|
| LuckyToken | [0xBAE1…8a24](https://sepolia.etherscan.io/address/0xBAE1F76185DE7383ca590d24fEC41e619a008a24) | [LuckyToken sur Sourcify](https://sourcify.dev/server/repo-ui/11155111/0xBAE1F76185DE7383ca590d24fEC41e619a008a24) |
| ProofOfLuck | [0x7ce9…ffe3](https://sepolia.etherscan.io/address/0x7ce9ea6AC0260ed57d58F08B79BAC3A9fE77ffe3) | [ProofOfLuck sur Sourcify](https://sourcify.dev/server/repo-ui/11155111/0x7ce9ea6AC0260ed57d58F08B79BAC3A9fE77ffe3) |

La réserve de **100 millions de LUCK** a été transférée au premier jeu. Chainlink a confirmé une réponse dont le callback a épuisé sa limite de 150 000 gas. La mise de test reste à régler dans ce contrat, qui est immuable. Le code fixe désormais la limite à 400 000 gas après une mesure d’environ 247 000 gas en `eth_call` sur Sepolia. [Réserve du premier jeu](https://sepolia.etherscan.io/tx/0x7c5e3b924b203b9b197d566283c213205c5d11e86bd533e551507140c903a597) · [Reçu du callback](https://sepolia.etherscan.io/tx/0x5567e4549986f4660d2a0b49ae3e94d39bfe5292145adac4c863609cb7e1ad62)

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

Le script vérifie la réserve du jeu et configure les deux adresses publiques dans `frontend/.env.development.local`. Connecte le wallet au RPC local `http://127.0.0.1:8545`, identifiant de chaîne **31337**, symbole ETH. Réclame 100 LUCK, approuve 10 LUCK puis mise. Le journal indique le numéro de requête à utiliser dans un troisième terminal.

```powershell
$env:DEMO_REQUEST_ID = '1' # Remplacer par l’identifiant affiché.
$env:DEMO_VRF_WORD = '9830'
npm.cmd --prefix backend run demo:fulfill
```

Ce mot de démonstration donne **×5**, soit **50 LUCK**, suivant les seuils du contrat. Vérifie le crédit, puis retire-le pour obtenir 140 LUCK si le wallet a commencé à zéro. L’interface indique **VRF simulé · Hardhat**. L’attente et le gain affichés viennent respectivement de la requête et du règlement exécutés sur le nœud local.

## Choix techniques

Next.js fournit le routage React et le build pour Vercel. Tailwind et shadcn/ui servent aux composants, Lucide aux icônes. RainbowKit et wagmi relient le wallet. Ethers utilise les ABI exportées par `npm.cmd --prefix backend run export:abi`. Les paquets `@x402/*` résolvent les imports du SDK Coinbase dans les dépendances wallet.

Le front lit le solde, le crédit et la dernière partie à la hauteur d’un même bloc. Il attend deux confirmations sur Sepolia pour afficher les reçus réussis et compte une confirmation sur Hardhat. Il retrouve la dernière partie à la reconnexion. Le journal de session conserve les hashes observés et affiche des liens Etherscan sur Sepolia. Les résultats anciens peuvent être restaurés à partir du stockage même si leurs événements sortent des 128 blocs interrogés pour retrouver le hash. Le halo suit les signatures, les confirmations et la requête VRF. La révélation du résultat respecte le mouvement réduit.

## Solvabilité et Chainlink

- À la mise, le contrat vérifie que le solde après encaissement couvre les gains dus et **360 LUCK par partie en attente**. Si la demande VRF échoue, toute la mise est annulée.
- Au règlement, la réserve de 360 LUCK est remplacée par une créance comprise entre 4 et 360 LUCK. Au retrait, la créance et le solde du jeu diminuent du même montant. Les transferts directs vers le jeu augmentent sa réserve et ne sont pas comptés comme des recettes.
- La requête correspond à l’ABI de Chainlink VRF v2.5. Le jeu fige l’adresse du coordinateur et autorise celle-ci à livrer les résultats. Le callback crédite le gain sans transfert externe. Le retrait appartient au joueur. Les probabilités résultent de seuils fixes sur `word % 10000`. Le biais absolu est inférieur à `1 / 2**256` par case.
- Une requête sans réponse occupe une place et conserve sa réserve. Au bout de dix requêtes en attente, les nouvelles mises sont suspendues par cette limite. Les gains déjà crédités restent retirables. Sur Sepolia, surveiller le financement et éviter de démarrer la démo avant l’enregistrement du consommateur. [Sécurité VRF](https://docs.chain.link/vrf/v2-5/security)
- Pour le déploiement Sepolia, créer et financer l’abonnement v2.5 en ETH natif de test, déployer les deux contrats, transférer la réserve, ajouter le jeu comme consommateur puis vérifier les sources. Renseigner les deux adresses publiques côté Vercel avant le build. [Paramètres VRF Sepolia](https://docs.chain.link/vrf/v2-5/supported-networks#ethereum-sepolia-testnet)

## Signer le déploiement sur Sepolia

Compile les contrats, configure `backend/.env` avec le RPC de test et l’adresse publique `SEPOLIA_DEPLOYER`, puis démarre la page locale.

```powershell
npm.cmd --prefix backend run build
npm.cmd --prefix backend run sepolia:prepare
```

Ouvre `http://127.0.0.1:3214` avec MetaMask. La page affiche le réseau, le destinataire et l’action à confirmer. Elle attend deux confirmations par transaction puis vérifie la configuration on-chain avant de passer à la suivante. Le suivi dans `.qa/sepolia-progress.json` permet de reprendre depuis la même configuration et les mêmes artefacts compilés. Si le wallet enveloppe le transfert de réserve dans un appel de compte intelligent, le suivi retrouve le reçu à partir de l’événement ERC-20 et du solde du jeu.

Le financement VRF proposé est de 0,5 ETH Sepolia pour un abonnement neuf. Il tient compte de la limite callback de 400 000 gas et de la gas lane de 500 gwei. MetaMask affiche les frais de la transaction de financement séparément. Vérifie le solde de l’abonnement et le coût maximal indiqué par Chainlink avant une démonstration. [Facturation VRF](https://docs.chain.link/vrf/v2-5/billing)

Le mode `SEPOLIA_REUSE_SUBSCRIPTION=1` réutilise l’abonnement du suivi initial. Avec ce mode, le suivi est enregistré dans `.qa/sepolia-redeployment.json`. Le parcours retire l’ancien consommateur, complète le financement puis déploie et inscrit le nouveau jeu.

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

La suite locale couvre 100 % des lignes et instructions de `LuckyToken.sol` et `ProofOfLuck.sol` sur 11 tests. Le nœud Sepolia a reconnu l’ABI de la requête VRF au cours d’un `eth_call` avec un abonnement inexistant. Le parcours avec l’abonnement réel reste à vérifier.

Slither 0.11.6 signale la comparaison de timestamp du faucet et les écritures qui suivent l’appel au coordinateur. Le timestamp sert à la période de 24 heures. Le coordinateur fournit l’identifiant après la demande et livre le résultat dans une transaction ultérieure. Le jeu filtre l’appelant et ignore les identifiants inconnus. Le garde anti-réentrance couvre les mises et les retraits. Cette revue dépend du caractère asynchrone du coordinateur Chainlink configuré.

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
