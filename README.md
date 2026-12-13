# Proof of Luck

Roulette pédagogique sur Ethereum Sepolia. Le joueur mise des LUCK, un jeton de test sans valeur monétaire. Il peut vérifier sur la blockchain ce qu’il a misé et ce que le contrat lui a versé.

[Ouvrir la salle de jeu](https://proof-of-luck.vercel.app) · [Retrouver une partie](https://proof-of-luck.vercel.app/historique) · [Consulter les règles](https://proof-of-luck.vercel.app/regles)

## Choisir une démonstration

| Objectif | Point de départ |
| --- | --- |
| Consulter une partie sans installer le projet | Ouvrir l’historique et saisir une adresse publique. Aucun wallet requis. |
| Jouer en local avec un tirage reproductible | [Installer les dépendances](#installation), puis suivre les [trois terminaux Hardhat](#démonstration-du-jeu-sur-hardhat). |
| Lancer le site sur son ordinateur avec le jeu déjà déployé sur Sepolia | Après l’installation, suivre [Interface locale sur Sepolia](#interface-locale-sur-sepolia). |

## Installation

Prérequis pour les commandes ci-dessous : Node.js 24, npm et PowerShell. Pour jouer, utiliser un compte de test dans MetaMask.

Après avoir cloné ou téléchargé le dépôt, ouvrir PowerShell **à la racine du projet**, dans le dossier contenant `backend`, `frontend` et `docs`. Toutes les commandes partent de ce dossier.

```powershell
npm.cmd --prefix backend ci
npm.cmd --prefix frontend ci
```

Ces commandes installent les versions enregistrées dans les deux fichiers `package-lock.json`. Les dossiers `node_modules` sont exclus du dépôt. Si les dépendances sont déjà installées et à jour, passer directement à la démonstration choisie.

## Démonstration du jeu sur Hardhat

Ouvrir trois terminaux à la racine. Le nœud local gère les soldes et les transactions. Un contrat de test simule la réponse de Chainlink. Aucune clé Infura ni aucun abonnement VRF ne sont nécessaires.

### Terminal 1 — Démarrer le nœud

```powershell
npm.cmd --prefix backend run node | Where-Object { $_ -notmatch 'Private Key:' }
```

Attendre que le serveur écoute sur `http://127.0.0.1:8545`. Laisser ce terminal ouvert.

### Terminal 2 — Déployer, financer le joueur et lancer le site

Copier l’adresse **publique** du compte MetaMask qui servira à jouer. Exécuter les lignes une par une dans ce même terminal. À la première invite, coller l’adresse complète commençant par `0x`.

```powershell
$env:DEMO_PLAYER_ADDRESS = Read-Host "Adresse publique du joueur"
npm.cmd --prefix backend run demo:deploy
npm.cmd --prefix frontend run dev
```

Le [script de déploiement](backend/scripts/demo-deploy.ts) déploie le coordinateur simulé puis le jeu. Il vérifie la réserve de 100 millions de LUCK, envoie **1 ETH local** à l’adresse indiquée pour payer le gas et configure `frontend/.env.development.local`. Attendre la fin du déploiement avant de démarrer Next.js.

### Navigateur — Réclamer 100 LUCK et miser 75 LUCK

1. Ouvrir l’adresse affichée par Next.js, généralement [localhost:3000](http://localhost:3000).
2. Dans MetaMask, sélectionner le compte financé et le réseau **Hardhat**. Si nécessaire, ajouter le réseau avec le RPC `http://127.0.0.1:8545`, l’identifiant `31337` et le symbole `ETH`.
3. Connecter le wallet. Vérifier la mention **Hardhat local** sur le site et le solde en ETH dans MetaMask.
4. Cliquer sur **Réclamer 100 LUCK** et confirmer dans MetaMask. Attendre que le site affiche 100 LUCK.
5. Sélectionner **75 LUCK**, signer la mise et attendre sa confirmation. Il reste 25 LUCK.
6. Ouvrir le journal et relever le numéro après **Requête VRF simulée n°**. Seule la mise crée cette demande de tirage.

### Terminal 3 — Répondre à la requête en attente

Saisir le numéro de requête du journal, par exemple `1` pour la première demande d’un nouveau simulateur.

```powershell
$env:DEMO_REQUEST_ID = Read-Host "Numéro de requête VRF"
$env:DEMO_VRF_WORD = "4000"
npm.cmd --prefix backend run demo:fulfill
```

Le [simulateur](backend/scripts/demo-fulfill.ts) transmet le nombre 4 000. Le jeu applique le barème ×0,7 et verse 52,5 LUCK. Après règlement, le solde attendu est de **77,5 LUCK** (100 − 75 + 52,5). Le site affiche le résultat enregistré par le contrat.

<details>
<summary>En cas de blocage pendant la démo</summary>

- **0 ETH dans MetaMask** — Vérifier le réseau et l’adresse du compte. Si l’adresse a été omise, arrêter Next.js avec Ctrl+C et reprendre le terminal 2. Un nouveau déploiement crée un nouveau jeu.
- **Aucune partie en attente** — Vérifier que la mise est confirmée et utiliser le `requestId` affiché dans le journal. Le numéro de partie et le hash de transaction sont des identifiants distincts.
- **Nœud redémarré** — Le réseau local repart de zéro. Arrêter le site, redéployer et relancer le site depuis le terminal 2.

</details>

## Interface locale sur Sepolia

Cette option lance Next.js sur l’ordinateur et utilise le contrat public. Si la démo Hardhat tourne, arrêter Next.js et mettre de côté le fichier généré `frontend/.env.development.local` pour éviter qu’il prenne la priorité.

Dans `frontend/.env.local`, ajouter ou mettre à jour cette variable en conservant les autres réglages. Le [fichier d’exemple](frontend/.env.example) indique les variables disponibles.

```dotenv
NEXT_PUBLIC_PROOF_OF_LUCK_ADDRESS=0x569c40DE03c05d6b90Bd53844efa1D6fD2B3Ee77
```

```powershell
npm.cmd --prefix frontend run dev
```

Sélectionner **Sepolia** dans MetaMask. Les transactions utilisent de l’ETH de test sur Sepolia. Le tirage arrive via Chainlink VRF, sans commande de simulation.

L’extension MetaMask suffit pour cette démo. Pour activer WalletConnect, renseigner l’identifiant public `NEXT_PUBLIC_WALLETCONNECT_PROJECT_ID` et autoriser les origines du site dans Reown. Redémarrer Next.js après un changement de configuration.

## Architecture et règles du jeu

```text
Joueur → Next.js → MetaMask → ProofOfLuck.play()
                                  ↓
                       Coordinateur VRF (ou simulateur local)
                                  ↓
                       ProofOfLuck.rawFulfillRandomWords()
                                  ↓
                       Versement en LUCK et événement GameSettled
```

- **Interface** — Next.js et React gèrent les pages, Tailwind et shadcn/ui les composants visuels. RainbowKit et wagmi gèrent la connexion. Ethers utilise l’ABI pour lire les soldes via RPC et demander au wallet de signer les transactions. [Appels au contrat](frontend/lib/game.ts) · [Gestion des transactions](frontend/components/game-provider.tsx)
- **Jeu et jeton** — [ProofOfLuck](backend/contracts/ProofOfLuck.sol) hérite de [LuckyToken](backend/contracts/LuckyToken.sol). Le même registre ERC-20 sert aux mises et aux versements. Une mise demande une seule signature, sans autorisation `approve` préalable.
- **Tirage** — Le site attend deux confirmations de la transaction sur Sepolia. Le contrat demande trois confirmations à Chainlink VRF. Le reçu de la mise ne suffit donc pas à connaître le résultat. Le contrat associe la réponse à la partie par son `requestId`.
- **Suivi** — Le [journal](https://proof-of-luck.vercel.app/journal) garde les 60 dernières actions de la session jusqu’au rechargement. L’[historique](frontend/lib/history.ts) filtre les événements `GameRequested` et `GameSettled` par adresse avec `eth_getLogs` et les rapproche par `gameId`.

### Émission et solvabilité

Le jeu reçoit 100 millions de LUCK au déploiement. Le faucet distribue 100 LUCK par adresse toutes les 24 heures, dans la limite de 110 millions de LUCK émis au total.

Le joueur choisit parmi 13 mises de 10 à 1 000 LUCK. Le contrat applique l’un des neuf multiplicateurs de ×0,4 à ×36 selon le reste de la division du nombre reçu par 10 000. Le contrat vérifie après encaissement que son solde couvre **36 fois la somme des mises en attente**. Pour accepter 1 000 LUCK, il faut donc au moins 35 000 LUCK libres avant la mise. Au règlement, le jeu libère les 36 000 LUCK réservés et verse le montant calculé.

Si le coordinateur refuse immédiatement la demande, la transaction est annulée. Si une demande acceptée reste sans réponse, les fonds restent réservés. Une adresse peut avoir une partie en attente et le jeu en accepte dix au total. Il n’existe pas de remboursement automatique.

## Déploiement Sepolia

Le jeton et le jeu partagent l’adresse `0x569c40DE03c05d6b90Bd53844efa1D6fD2B3Ee77`. Le contrat demande trois confirmations à Chainlink, détient une réserve initiale de 100 millions de LUCK et est inscrit comme consommateur VRF. [Déploiement](https://sepolia.etherscan.io/tx/0xc01ed509b32debe0acdc53cdda7e8b7f7078d2a16676fa85002f8ba0e6929196) · [Inscription auprès de Chainlink](https://sepolia.etherscan.io/tx/0xc28b17bf64d2dbb1b45bf4121ab804f82ed0cc607863bb9d8e25d1c4ad49712f) · [Sources vérifiées](https://repo.sourcify.dev/11155111/0x569c40DE03c05d6b90Bd53844efa1D6fD2B3Ee77) · [Code sur Etherscan](https://sepolia.etherscan.io/address/0x569c40DE03c05d6b90Bd53844efa1D6fD2B3Ee77#code) · [Jeton LUCK](https://sepolia.etherscan.io/token/0x569c40DE03c05d6b90Bd53844efa1D6fD2B3Ee77)

### Déployer un nouveau jeu

Pour utiliser le contrat existant, cette étape est inutile. Pour un nouveau déploiement, créer `backend/.env` à partir de [backend/.env.example](backend/.env.example). Renseigner `SEPOLIA_RPC_URL` et `SEPOLIA_DEPLOYER` avec le RPC de test et l’adresse publique du signataire.

- **Abonnement existant** — Indiquer son numéro dans `SEPOLIA_VRF_SUBSCRIPTION_ID`. Le signataire doit en être propriétaire. Par défaut, le script ne rajoute pas de fonds.
- **Nouvel abonnement** — Sans numéro, le script prévoit un financement de 0,5 ETH Sepolia. Le montant peut être configuré avec `SEPOLIA_VRF_FUND_ETH`.

```powershell
npm.cmd --prefix backend run build
npm.cmd --prefix backend run sepolia:prepare
```

Ouvrir [la page locale de signature](http://127.0.0.1:3214) et vérifier chaque transaction dans MetaMask. Le script attend deux confirmations et vérifie la configuration sur la chaîne. Le fichier `.qa/sepolia-deployment.json` permet de reprendre un déploiement avec la même configuration et les mêmes artefacts.

Contrôler le reçu sur Etherscan, inscrire le nouveau jeu comme consommateur VRF et vérifier le financement de l’abonnement avant de miser. Pour raccorder le site, mettre à jour `NEXT_PUBLIC_PROOF_OF_LUCK_ADDRESS` puis relancer le front. Sur Vercel, choisir `frontend/` comme racine du projet Next.js et redéployer après modification des variables.

[Paramètres Chainlink sur Sepolia](https://docs.chain.link/vrf/v2-5/supported-networks#ethereum-sepolia-testnet) · [Facturation VRF](https://docs.chain.link/vrf/v2-5/billing) · [Sécurité VRF](https://docs.chain.link/vrf/v2-5/security)

## Tests et couverture

Les tests Hardhat utilisent une chaîne en mémoire. Ils peuvent être lancés sans ouvrir les trois terminaux de démonstration.

```powershell
npm.cmd --prefix backend test
npm.cmd --prefix backend run coverage
Invoke-Item .\backend\coverage\html\index.html
```

Pour isoler le [scénario des dix paiements maximaux](backend/test/ProofOfLuck.test.ts), lancer uniquement cette ligne. La onzième demande doit échouer, puis les dix versements de 36 000 LUCK doivent réussir dans l’ordre inverse des demandes.

```powershell
npm.cmd --prefix backend test -- mocha --grep "paye dix gains maximaux"
```

Pour vérifier la protection contre la réentrance, lancer le [test d’appel imbriqué](backend/test/Reentrancy.test.ts).

```powershell
npm.cmd --prefix backend test -- mocha --grep "appel imbriqué"
```

Le [coordinateur de test](backend/contracts/mocks/ReentrantVrfMock.sol) tente de miser pendant la première demande de tirage. Le test vérifie que le verrou d’OpenZeppelin rejette ce second appel, qu’une seule mise de 10 LUCK est débitée et que les 360 LUCK réservés sont libérés au règlement.

### Résultats

Les 11 tests Hardhat (3 pour le jeton et 8 pour le jeu) et les 3 tests unitaires du front-end ont réussi.

| Contrat | Lignes couvertes | Instructions couvertes |
| --- | ---: | ---: |
| LuckyToken | 9/9 | 100 % |
| ProofOfLuck | 74/74 | 100 % |

La mesure exclut les contrats de simulation. Elle indique quelles lignes ont été exécutées et ne garantit pas que tous les cas sont testés.

### Vérifier le front-end

Arrêter le serveur de développement avant la compilation. Installer Chromium une première fois pour Playwright.

```powershell
npm.cmd --prefix frontend test
npm.cmd --prefix frontend run typecheck
npm.cmd --prefix frontend run build
npm.cmd --prefix frontend exec -- playwright install chromium
npm.cmd --prefix frontend run test:e2e
```

Playwright vérifie la navigation sur quatre largeurs d’écran, la connexion du wallet, le refus, le changement de compte et la préférence de mouvement réduit. Ces scénarios utilisent un wallet simulé.

<details>
<summary>Test complet sur un nœud Hardhat et commandes complémentaires</summary>

Pour [game.spec.ts](frontend/e2e/game.spec.ts), utiliser un nouveau déploiement local réservé au test. Lancer les terminaux 1 et 2, puis exécuter ces commandes dans un terminal dédié. Adapter le port à celui de Next.js. Le test modifie l’état du simulateur.

```powershell
$env:PLAYWRIGHT_LOCAL_GAME = "1"
$env:PLAYWRIGHT_BASE_URL = "http://localhost:3000"
npm.cmd --prefix frontend run test:e2e -- game.spec.ts
```

Pour contrôler les types du backend, mesurer le gas sur le réseau de test local ou régénérer les ABI après une modification des contrats :

```powershell
npm.cmd --prefix backend run typecheck
npm.cmd --prefix backend run gas
npm.cmd --prefix backend run export:abi
```

Les mesures de gas avec le simulateur ne prédisent pas le coût sur Sepolia. La limite du callback VRF est fixée à 400 000 unités de gas.

</details>

## Intégration continue

À chaque push ou pull request, [GitHub Actions](https://github.com/Nabil-gir/Proof-of-Luck-Project/actions) lance deux jobs en parallèle, définis dans [tests.yml](.github/workflows/tests.yml).

| Job | Contrôles |
| --- | --- |
| `contracts` | Compilation Solidity, vérification TypeScript, tests avec couverture et comparaison des ABI du front avec celles issues de la compilation. |
| `frontend` | Tests unitaires, vérification TypeScript, compilation Next.js et tests Playwright sur Chromium. |

Le contrôle de l’ABI porte sur le code du dépôt. La vérification du contrat déployé sur Sepolia se fait séparément.

## Sécurité et documentation

Les signatures passent par MetaMask. Garder les clés privées et les URL RPC contenant des identifiants hors du dépôt. Toute variable `NEXT_PUBLIC_*` est accessible depuis le navigateur.

Le 13 décembre 2026, `npm.cmd --prefix frontend audit --omit=dev` a signalé 16 alertes de niveau élevé et 10 de niveau modéré dans les dépendances de production. Leur impact sur l’application reste à analyser. La connexion par QR code WalletConnect reste à tester.

- [Cahier des charges, barème et arborescence](docs/CAHIER_DES_CHARGES.md)
- [Risques, protections et analyse Slither](docs/SECURITE_ET_TESTS.md)
- [Plan de développement](docs/PLAN_DEVELOPPEMENT.md)
