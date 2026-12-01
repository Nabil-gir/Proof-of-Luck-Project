# Proof of Luck — Cahier des charges consolidé

**Version documentaire : 28 novembre 2026**  
**Statut** — Règles validées lors des échanges préparatoires. Le [README](../README.md) décrit le code, les tests et la démonstration locale.

**Contexte :** projet de soutenance blockchain Alyra sur le testnet Ethereum Sepolia. Sujet accueilli favorablement par le formateur, avec réserves sur la solvabilité et le cadre juridique. L'acceptation formelle au regard du référentiel exact doit être confirmée par Alyra (RS6515/RS7746 selon la promotion).

## Version à mise variable

La nouvelle version regroupe le jeu et le jeton LUCK à la même adresse. Le joueur choisit **10, 20, 30, 50, 75, 100, 150, 200, 300, 400, 500, 700 ou 1 000 LUCK**, puis signe une seule transaction `play`. Cette transaction débite son solde et demande le tirage VRF. Le gain est versé directement au solde du joueur dans le callback. La réserve initiale est créée dans le contrat dès le déploiement.

Pour une mise de montant `s`, le gain maximal vaut `36 × s`. La réserve libre requise avant la mise est `35 × s`, complétée par la mise encaissée. Le barème, le plafond d’émission, le faucet, les limites de parties et l’absence de retrait de trésorerie par un administrateur s’appliquent à cette version. Les sections sur la mise fixe, l’approbation et le retrait ci-dessous décrivent le déploiement historique.

## A. Objectif et intérêt de la blockchain
Une dApp de roulette à multiplicateurs, alimentée par un jeton de démonstration ERC-20 sans valeur réelle. Démontrer la transparence des règles, le caractère vérifiable du hasard, les transferts automatisés de récompenses et la protection des fonds par un smart contract. Ne pas présenter le prototype comme un casino légal exploitable ni promettre une sécurité parfaite.

## B. Décisions fonctionnelles validées
- Réseau : **Ethereum Sepolia**. Wallet : **MetaMask** (ou wallet EIP-1193 compatible, sans obligation d'intégrer plusieurs wallets).
- Token **LuckyToken / LUCK** conforme à ERC-20 via OpenZeppelin, **18 décimales** si convention standard retenue à l'implémentation.
- Plafond maximal du total émis : **110 000 000 LUCK**. Création initiale de **100 000 000 LUCK**, transférés au smart contract de jeu après le déploiement ; **10 000 000 LUCK** disponibles pour émission future par le faucet. Le plafond est absolu et ne se recharge pas automatiquement.
- `claimDaily()` : création de **100 LUCK** pour le wallet appelant, au plus une fois **par période glissante de 24 h** et dans la limite de la supply restante. Un wallet a besoin d'ETH Sepolia pour le gas. Plusieurs adresses appartenant à une même personne peuvent chacune réclamer leurs LUCK : l'anti-Sybil n'est pas garanti.
- Mise **fixe** : **10 LUCK**. Pas de pari avec ETH natif, pas de frais opérateur supplémentaires ni conversion DEX.
- **Chaque mise validée lance une partie individuelle immédiatement** et déclenche une requête aléatoire **Chainlink VRF**. « Immédiatement » décrit le déclenchement de la requête ; les confirmations et la réponse du service sont asynchrones, sans délai garanti.
- **10 parties simultanément en attente maximum** ; **une seule partie en attente de résultat par adresse**. Dès que la partie est réglée et le gain crédité, l'adresse peut rejouer, même si elle n'a pas encore retiré ses récompenses.
- Gain attribué comme crédit LUCK ; **retrait par le joueur** (pull payment) à la demande. **Aucun retrait administrateur**, y compris des bénéfices ou du capital de départ.
- Frontend React + TypeScript + Ethers.js, roue animée, faucet, connexion MetaMask, solde, mise, gains et historique. Journal blockchain explicatif à côté de la roulette, avec liens Etherscan et statut probant, non simulé.
- Pas de session horaire, pas de multiples tokens, pas de conversion, pas de marketplace, pas d'upgradeable proxy, pas de jackpot progressif.

## C. Loi de probabilité à conserver
**Probabilités par tirage individuel ; les valeurs sont des multiplicateurs du montant initial misé, montant de la mise compris dans la récompense.**

| Probabilité | Poids sur 10 000 | Multiplicateur | Gain pour 10 LUCK |
|---:|---:|---:|---:|
| 40 % | 4 000 | x0,4 | 4 LUCK |
| 25 % | 2 500 | x0,7 | 7 LUCK |
| 15 % | 1 500 | x1 | 10 LUCK |
| 10 % | 1 000 | x1,5 | 15 LUCK |
| 5 % | 500 | x2 | 20 LUCK |
| 3 % | 300 | x3 | 30 LUCK |
| 1,5 % | 150 | x5 | 50 LUCK |
| 0,4 % | 40 | x10 | 100 LUCK |
| 0,1 % | 10 | x36 | 360 LUCK |
| **100 %** | **10 000** | | |

Espérance du retour : **0,976 x mise**, donc **9,76 LUCK pour 10 LUCK misés**, marge théorique de **2,4 %** (0,24 LUCK/mise), hors frais de gas/VRF. Il ne s'agit pas d'une rentabilité garantie ni d'un revenu réel : LUCK est fictif. P(gain strictement > mise) = **20 %** ; P(remboursement exact) = **15 %** ; P(perte partielle) = **65 %**. Aucun tirage « x0 » dans cette version.

Le calcul Solidity doit être **entièrement déterministe, en entiers**, avec probabilités/coefficients fixes et non modifiables. Utiliser, par exemple, des points de base pour éviter les nombres flottants et garantir une convention exacte d'arrondi ; documenter tout biais éventuel de réduction d'un mot aléatoire en intervalle fini.

## D. Solvabilité et flux économiques
- Avant chaque partie, réserver le **paiement maximal de 360 LUCK** pour cette mise de 10 LUCK. Comme 10 LUCK sont transférés dans la trésorerie, cela exige **350 LUCK de réserve préexistante non engagée**.
- Comptabilité à vérifier à tous les moments pertinents :
  **solde réel LUCK du jeu >= total des gains déjà dus mais non retirés + total des paiements maximaux des parties non réglées**.
- Les fonds ne doivent jamais être engagés deux fois. Au résultat, libérer la réservation maximale de la partie, créditer le gain réellement dû, puis permettre le retrait de celui-ci.
- Aucune limite du solde initial à 100 M ne dispense de contrôler la solvabilité. Tester expressément des déploiements locaux avec réserve faible.
- Les gains du « contrat » restent dans la trésorerie du jeu ; aucune fonction pour les retirer côté propriétaire. Le capital initial est donc également non récupérable via une fonction admin dans cette version.
- Le suivi de « bénéfice/perte théorique » doit distinguer bilan de jeu, capital initial, paiements dus et éventuels transferts volontaires de tiers ; le simple solde courant n'est pas le profit.
- Le VRF nécessite des frais réseau/service indépendants des LUCK : prévoir financement et monitoring de la configuration Chainlink sur Sepolia ; ne pas afficher de coût précis sans le vérifier.

## E. Parcours utilisateur (résultat asynchrone réel)
1. Connexion du wallet et contrôle du réseau Sepolia, lecture du bon contrat/adresse/version de code.
2. Réclamation éventuelle de 100 LUCK via faucet (une transaction réelle).
3. Approbation ERC-20 limitée au besoin (10 LUCK), si l'architecture exige une allowance ; confirmation on-chain.
4. Mise de 10 LUCK : contrôle du plafond de parties, d'une partie par wallet, transfert de tokens, réserve maximale, demande VRF et création d'un identifiant de partie/requestId.
5. Roulette en animation d'attente et journal réel « transaction soumise » / « confirmée » / « requête VRF envoyée » / « en attente de réponse ».
6. Sur réponse VRF vérifiée et correctement associée, le jeu fige le nombre aléatoire, calcule le résultat et crédite la récompense. Si le traitement est différé par sécurité/gas, montrer l'étape exacte (réponse obtenue mais règlement non effectué).
7. L'animation s'arrête sur le **résultat de la blockchain**, jamais sur un résultat choisi côté navigateur.
8. Le joueur peut retirer les gains. Afficher les hashes/IDs et liens Etherscan correspondant aux opérations réellement survenues.

## F. Journal blockchain : vérité des preuves
Chaque ligne possède un état réel (`non démarré`, `en attente`, `confirmé`, `échec`) et une explication pour débutant.
Exemples de messages autorisés seulement avec preuve associée :
- « Wallet sur Sepolia ; contrat configuré à l'adresse 0x… » (contrôle `chainId`, adresse, éventuellement codehash/déploiement vérifié).
- « Approbation de 10 LUCK confirmée » (si transaction d'approbation effectuée).
- « Mise confirmée, couverture maximale réservée » (transaction et événement/lecture de solde).
- « Requête Chainlink VRF n°… envoyée » (requestId réellement émis).
- « En attente de la réponse du coordinateur VRF » (pas de fausse preuve).
- « Réponse VRF reçue sur la chaîne » (transaction réelle et événement/état correspondant).
- « x5 attribué ; 50 LUCK à réclamer » (état contractuel réellement fixé).
Ne pas prétendre prouver l'authenticité d'un service externe seulement par une phrase front-end. Lien à l'explorateur Sepolia et code source publié/vérifié. Attention au décalage entre animation et réseau.

## G. Structure de dépôt souhaitée
```text
ProofOfLuck/
├── AGENTS.md
├── backend/
│   ├── contracts/
│   │   ├── LuckyToken.sol
│   │   └── ProofOfLuck.sol
│   ├── test/
│   │   ├── LuckyToken.test.ts
│   │   └── ProofOfLuck.test.ts
│   ├── scripts/
│   │   └── deploy.ts
│   └── hardhat.config.ts
├── frontend/
│   ├── src/
│   │   ├── components/
│   │   │   ├── Roulette.tsx
│   │   │   ├── Wallet.tsx
│   │   │   └── BlockchainLogs.tsx
│   │   ├── App.tsx
│   │   └── blockchain.ts
│   └── package.json
├── docs/
│   ├── CAHIER_DES_CHARGES.md
│   ├── SECURITE_ET_TESTS.md
│   └── PLAN_DEVELOPPEMENT.md
├── .github/workflows/tests.yml
└── README.md
```
On peut ajouter des fichiers justifiés (package.json, tsconfig, ABI, Vite config, .env.example, etc.). Éviter de créer des fichiers vides « pour la forme ».

## H. Critères Alyra et livrables
Référentiel évoqué durant la préparation : **RS6515 / C1 à C8**, sous réserve de confirmer le référentiel applicable à la session car une nouvelle fiche **RS7746** existe.
- Cahier des charges et architecture documentés.
- Smart contracts Solidity et jeton ERC-20 avec OpenZeppelin.
- Mesures de sécurité, optimisation gas et analyse des risques.
- Git, GitHub Actions et CI.
- Tests unitaires, de sécurité, invariants et **couverture >80 % si exigée par la certification appliquée** (cible interne 95 % sur les parties pertinentes, sans prétendre que couverture = sécurité).
- Frontend avec MetaMask, accessible publiquement si requis par le référentiel.
- Contrats sur Sepolia, code vérifié, démonstration du tirage et consultation des preuves.
- Démonstrateur non monétisé ; consulter le formateur pour le périmètre et présenter les limites juridiques. L'absence de retrait admin ne suffit pas à démontrer la légalité d'un jeu d'argent.

## I. Points à décider/vérifier AVANT implémentation complète
1. Versions des dépendances/compatibilité Hardhat 3, OpenZeppelin Contracts, Ethers v6, Chainlink VRF v2.5 sur Sepolia.
2. Prise en charge du VRF : contrat consommateur, financement, coordinator/subscription, gestion non bloquante des échecs et de la latence. Ne pas autoriser des « rerolls » ou annulations après engagement sans analyse de sécurité.
3. Qui peut appeler `settleGame` si traitement différé (de préférence tout le monde, sans discrétion sur le résultat), et comment éviter l'échec du callback VRF.
4. Politique exacte d'urgence : éventuellement pause des **nouvelles mises** seulement ; ne pas bloquer les gains déjà acquis.
5. Traitement des transferts directs non sollicités vers le contrat et distinction comptable entre don, revenu de jeu et capital initial.
6. **Nom définitif confirmé : Proof of Luck.** C’est le nom officiel du projet, de l’interface et de la documentation. Conserver ce nom dans le dépôt, le frontend, les textes et les instructions à Codex. Les fichiers du contrat de jeu sont `ProofOfLuck.sol` et `ProofOfLuck.test.ts` (nom Solidity suggéré : `ProofOfLuck`).
