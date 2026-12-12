# Proof of Luck — Cahier des charges

## A. Objectif et public

Proof of Luck s’adresse aux utilisateurs qui découvrent les applications décentralisées avec un wallet de test. Sur Ethereum Sepolia, chacun peut vérifier une partie de roulette sans dépendre de l’affichage du site. Le jeton LUCK est fictif.

Une mise demande une seule signature. Une adresse ne peut avoir qu’une partie en attente. Pour une partie réglée, une recherche par adresse doit permettre de retrouver les deux transactions sur Etherscan, celle de la mise puis celle du versement.

## B. Décisions fonctionnelles validées
- Réseau : **Ethereum Sepolia**. Wallet : **MetaMask** (ou wallet EIP-1193 compatible, sans obligation d'intégrer plusieurs wallets).
- Token **LuckyToken / LUCK** conforme à ERC-20 via OpenZeppelin, **18 décimales**.
- Plafond maximal du total émis : **110 000 000 LUCK**. Création initiale de **100 000 000 LUCK**, créés directement dans le smart contract de jeu ; **10 000 000 LUCK** disponibles pour émission future par le faucet. Le plafond est absolu et ne se recharge pas automatiquement.
- `claimDaily()` : création de **100 LUCK** pour le wallet appelant, au plus une fois **par période glissante de 24 h** et dans la limite de la supply restante. Un wallet a besoin d'ETH Sepolia pour le gas. Plusieurs adresses appartenant à une même personne peuvent chacune réclamer leurs LUCK : l'anti-Sybil n'est pas garanti.
- Choix de mise : **10, 20, 30, 50, 75, 100, 150, 200, 300, 400, 500, 700 ou 1 000 LUCK**. Le jeu et le jeton partagent une adresse. Les mises sont payées en LUCK et sans frais opérateur.
- **Chaque mise validée lance une partie individuelle immédiatement** et déclenche une requête aléatoire **Chainlink VRF**. « Immédiatement » décrit le déclenchement de la requête ; les confirmations et la réponse du service sont asynchrones, sans délai garanti.
- **10 parties simultanément en attente maximum** ; **une seule partie en attente de résultat par adresse**. Dès que la partie est réglée, l'adresse peut rejouer.
- Le gain est versé **directement au solde LUCK du joueur** pendant le règlement. **Aucun retrait administrateur**, y compris des bénéfices ou du capital de départ.
- Interface Next.js, TypeScript et Ethers.js, roue animée, faucet, connexion MetaMask, solde, mise, gains et historique. Journal de session, avec liens Etherscan et statut probant, non simulé.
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

Espérance du retour : **0,976 x mise**, donc **9,76 LUCK pour 10 LUCK misés**, marge théorique de **2,4 %** (0,24 LUCK pour une mise de 10), hors frais de gas/VRF. Il ne s'agit pas d'une rentabilité garantie ni d'un revenu réel : LUCK est fictif. P(gain strictement > mise) = **20 %** ; P(remboursement exact) = **15 %** ; P(perte partielle) = **65 %**. Le barème commence à x0,4.

Le jeu réduit le nombre reçu modulo 10 000 et applique le barème en dixièmes. Le calcul du versement utilise des entiers. Comme 10 000 ne divise pas exactement 2²⁵⁶, les probabilités du tableau sont des valeurs théoriques à un biais de modulo négligeable près.

## D. Solvabilité et flux économiques
- Avant chaque partie, réserver **36 fois sa mise**. La trésorerie doit disposer de **35 fois la mise** avant encaissement, puis la mise complète la couverture.
- Comptabilité à vérifier à tous les moments pertinents :
  **solde réel LUCK du jeu >= total des paiements maximaux des parties non réglées**.
- Les fonds ne doivent jamais être engagés deux fois. Au résultat, libérer la réservation maximale et verser le gain dans le même règlement.
- Aucune limite du solde initial à 100 M ne dispense de contrôler la solvabilité. Tester expressément des déploiements locaux avec réserve faible.
- Les gains du « contrat » restent dans la trésorerie du jeu ; aucune fonction pour les retirer côté propriétaire. Cette règle s’applique aussi au capital initial.
- Le suivi de « bénéfice/perte théorique » doit distinguer bilan de jeu, capital initial, paiements et éventuels transferts volontaires de tiers ; le simple solde courant n'est pas le profit.
- Le VRF nécessite des frais réseau/service indépendants des LUCK : prévoir financement et monitoring de la configuration Chainlink sur Sepolia ; ne pas afficher de coût précis sans le vérifier.

## E. Parcours utilisateur

1. Connexion du wallet et contrôle du réseau Sepolia et de l’adresse du contrat.
2. Réclamation éventuelle de 100 LUCK via le faucet.
3. Choix de la mise et signature de la transaction `play`. Le contrat contrôle le solde, les places et la réserve. Il débite la mise et déclenche une requête Chainlink VRF.
4. Affichage de l’attente dans la roulette et le journal à partir de la transaction et de l’identifiant de requête.
5. À la réception du tirage, le contrat calcule le résultat et verse le gain directement au joueur. L’animation s’arrête sur le résultat enregistré par le contrat.
6. Le journal affiche les liens Etherscan des transactions observées.
7. Dans l’historique, le joueur peut saisir une adresse publique sans connecter son wallet. Chaque partie indique la mise, puis le multiplicateur et le versement dès que le contrat la règle.

## F. Suivi d’une partie

Le hash identifie la transaction envoyée. Son reçu permet de vérifier si la mise a réussi. Le contrat associe la partie à la demande Chainlink par son `requestId`. Le délai de réponse varie. Le site affiche le multiplicateur enregistré par le jeu après le règlement.

Le journal conserve les 60 dernières actions de la session. L’historique interroge les événements `GameRequested` et `GameSettled` par adresse, même après la fin de la session.

## G. Navigation

Le menu commun permet de passer directement d’une page à l’autre.

```text
Proof of Luck
├── Salle de jeu  /             Connexion, solde, faucet et mise
├── Journal       /journal      Suivi des actions de la session
├── Historique    /historique   Recherche par adresse et reçus
└── Règles        /regles       Mises, probabilités et multiplicateurs
```

[Pages Next.js](../frontend/app) · [Contrats Solidity](../backend/contracts) · [Tests Hardhat](../backend/test) · [Risques et protections](SECURITE_ET_TESTS.md) · [Déploiement et vérifications](../README.md)
