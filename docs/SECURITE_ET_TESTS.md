# Proof of Luck — Menaces, invariants et plan de vérification

Ce fichier décrit les invariants de sécurité et les scénarios de vérification. Les résultats effectivement mesurés sont recensés dans le [README](../README.md).

## Mise variable et paiement direct

Dans `ProofOfLuck`, la réserve comptable est la somme de `36 × mise` pour chaque partie en attente. À l’inscription, le contrat vérifie que le solde de la trésorerie après encaissement couvre cette somme. Un refus de Chainlink annule la transaction entière. Au règlement, le gain payé est au plus égal à la réserve libérée pour cette partie. Le paiement et la libération préservent donc la couverture des autres parties.

Le callback valide le coordinateur immuable et l’identifiant d’une partie en attente, enregistre le multiplicateur puis transfère les LUCK à l’intérieur du même registre ERC-20. Ce transfert est borné par la réservation et n’exécute aucun appel externe. Les tests incluent un paiement maximal avec le solde du joueur à zéro et dix paiements de 36 000 LUCK dans le désordre. Une réponse VRF absente ou un callback en échec maintient la réservation de la partie concernée.

## 1. Risques et protections

| Risque et conséquence | Protection | Test ou limite |
| --- | --- | --- |
| Réentrance pendant la demande VRF | `nonReentrant` empêche un second appel imbriqué à `play()`. | Le [test de réentrance](../backend/test/Reentrancy.test.ts) vérifie le motif du refus, le débit unique et la libération de la réserve. |
| Faux tirage | Seul le coordinateur configuré peut appeler `rawFulfillRandomWords()`. | Le test refuse un autre appelant. L’adresse du coordinateur doit être vérifiée au déploiement. |
| Double paiement ou mauvais bénéficiaire | `gameByRequest` relie la réponse à la partie. Le jeu ignore une partie déjà réglée. | Réponse répétée et dix règlements en ordre inverse. |
| Réserve insuffisante | Le solde après encaissement doit couvrir tous les gains maximaux en attente. | Pour 1 000 LUCK, le test refuse 34 999 LUCK libres et accepte 35 000. |
| Tirage bloqué | Un refus immédiat du coordinateur annule la mise. Après confirmation, les fonds restent réservés. | Sans réponse exploitable, la place reste occupée. Aucun remboursement automatique. |
| Abus du faucet | Délai de 24 h par adresse et plafond global de 110 millions de LUCK. | Les tests contrôlent le délai et le plafond. Une personne peut utiliser plusieurs adresses. |

[Tests du jeu](../backend/test/ProofOfLuck.test.ts) · [Tests du jeton](../backend/test/LuckyToken.test.ts)

### Test de réentrance sur Hardhat

Le joueur réclame 100 LUCK et en transfère 10 au [coordinateur simulé](../backend/contracts/mocks/ReentrantVrfMock.sol). Les deux comptes peuvent donc payer une mise de 10 LUCK. Pendant la première demande de tirage, le coordinateur rappelle `play(10)` et conserve le motif du refus. Le test exige l’erreur `ReentrancyGuardReentrantCall` d’OpenZeppelin. Une simple erreur de solde ferait échouer le test.

Le joueur conserve 80 LUCK et le coordinateur garde ses 10 LUCK. Une seule partie est en attente, couverte par 360 LUCK. Le tirage simulé de 4 000 donne ×0,7. Le joueur reçoit 7 LUCK, son solde passe à 87 et la réserve engagée revient à zéro.

Ce scénario vérifie le verrou de `play()` dans une même transaction. Il est distinct du test de double règlement, qui envoie deux réponses à la même requête.

### Analyse statique

Slither 0.11.6 a relevé cinq alertes le 13 décembre 2026, dont une sur le simulateur de réentrance. Pour reproduire la revue dans une copie propre avec les dépendances installées, lancer depuis `backend/` la commande `npm run build` puis `slither . --compile-force-framework hardhat --hardhat-ignore-compile --exclude-dependencies` avant la couverture. Cela évite d’analyser les fichiers générés pour mesurer la couverture ou plusieurs compilations successives.

- **Réentrance** — Une alerte moyenne et une faible portent sur les écritures après l’appel au coordinateur. Le contrat réserve les fonds avant cet appel. Il doit attendre le retour du `requestId` pour enregistrer la correspondance avec la partie. La protection de `play()` et le contrôle de l’appelant du callback ont des rôles distincts.
- **Horodatage** — Une alerte faible concerne le délai du faucet. Le temps du bloc sert à contrôler les 24 heures. Le tirage provient de Chainlink VRF.
- **Versions Solidity** — Une information signale les contraintes de version différentes dans les sources et leurs dépendances. Hardhat compile l’ensemble avec la même version.
- **Événement du simulateur** — Une alerte faible concerne `NestedPlayRejected`, émis après le rappel pour vérifier le motif du refus. Ce comportement est volontaire dans `ReentrantVrfMock`, réservé au test Hardhat. Ce simulateur ne fait pas partie du jeu déployé sur Sepolia.

Cette revue manuelle des alertes ne constitue pas un audit indépendant.

## 2. Invariants de sécurité non négociables
- **Solvabilité :** pour chaque état stable du contrat, `balanceLUCK(roulette) >= reservedMaxPayouts`. Les transferts entrants des mises sont pris en compte atomiquement, pas avant exécution.
- **Paiement unique :** le résultat est enregistré et la réservation libérée dans la même opération que le paiement.
- **Aucun engagement excessif :** nouvelle mise acceptée seulement si la réserve non engagée + sa mise couvre son gain maximal de 36 fois la mise.
- **Pas de manipulation du hasard :** règles immuables, requêtes VRF liées à des parties préengagées, pas de mise après demande, pas de demande VRF multiple pour la même partie, impossibilité de choisir quelle réponse accepter.
- **Correspondance résultat ↔ partie :** identifiant unique de partie et mapping VRF `requestId -> gameId`, réponse hors ordre acceptée sans attribution erronée.
- **Un règlement par partie**, aucun résultat calculé deux fois ; gains attribués une fois.
- **Pas de privilège de retrait admin** ou de mint arbitraire ; aucun owner ne peut modifier les cotes, bénéficiaires, token, montants de mise, jackpots après déploiement.
- **Faucet :** ≤100 LUCK par wallet sur une fenêtre glissante de 24 h ; supply totale ≤110M ; 100M créés directement dans le jeu, 10M restant au maximum pour futures réclamations.
- **Échec VRF :** conserver la réserve de la partie et afficher l’état vérifié. Le protocole de résolution d'une requête VRF définitivement non traitée doit être analysé sans introduire de sélection d'aléa (pas d'annulation/retry improvisé).

## 3. Attaques à tester
- Réentrance sur la mise, tentative de débiter un autre compte, double paiement et exactitude des montants ERC-20.
- Sous-couverture de la réserve, réservations simultanées, 10 parties en attente, refus d'une 11e, règlement hors ordre, transferts directs de tokens.
- Faucet : 2 appels rapprochés, frontière des 24 h, supply atteinte, compteurs, plusieurs wallets (anti-Sybil non résolu), faute de gas.
- Requête VRF : réponse inattendue, répétée, hors ordre, refus après settlement, abonnement non financé, callback dépassant le gas, perte RPC, chaîne réorganisée, UX en attente.
- Authentification/admin : impossibilité de modifier les probabilités, de prélever des revenus, d'upgrade ou de minter librement.
- Front : réseau erroné, adresse de contrat erronée, faux events, XSS, données RPC malformées, fausse progression, changement de compte, dépendances compromises, faux liens Etherscan, affichage de transactions réorganisées/non finalisées.

## 4. Tests de propriétés

Une suite déterministe de 80 étapes vérifie la comptabilité après des mises et des règlements. Les tests contrôlent aussi les seuils du barème et dix paiements maximaux. Un test générant d’autres séquences aléatoires permettrait d’élargir cette couverture.

## 5. Front-end et sécurité opérationnelle
- Minimal React/TypeScript, Ethers.js, aucune clé privée côté navigateur, pas de backend gestionnaire de tokens.
- Vérifier le `chainId` Sepolia (**11155111**) et adresses officielles déployées ; vérifier les données provenant des contrats plutôt que des seuls paramètres affichés.
- Expliquer chaque signature. La transaction de mise débite uniquement son signataire.
- Journal UX fondé sur les vrais reçus/events/lectures, état « en attente » quand la chaîne ne confirme pas ; liens Etherscan indépendamment vérifiables ; gérer échecs/reorgs.
- Pas de scripts tiers superflus ; politique CSP adaptée, HTTPS, verrouillage des dépendances, audit des packages, pas de secrets dans `.env` du frontend.
- GitHub Actions : permissions minimales, pas de secrets de production dans PR/workflows non fiables, actions versionnées, compilation et tests. La revue Slither est lancée séparément.

## 6. Vérifications

Le [workflow GitHub Actions](../.github/workflows/tests.yml) exécute les tests et la couverture Hardhat, contrôle l’ABI exportée et vérifie le front-end. Les [commandes du README](../README.md) permettent de reproduire les tests localement.

## 7. Périmètre juridique
Prototype pédagogique : LUCK fictif, gratuit, Sepolia, sans marché de conversion LUCK/valeur réelle ni retrait des revenus par un opérateur. Cela réduit le risque, sans constituer un avis juridique ni une garantie de conformité en France ou ailleurs. Ne pas ajouter de flux en ETH/USDC réels sans nouvelle décision et analyse réglementaire.
