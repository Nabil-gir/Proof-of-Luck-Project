# Proof of Luck — Menaces, invariants et plan de vérification

Ce fichier présente **des exigences à implémenter**, pas des protections déjà prouvées. Les audits et tests restent à réaliser et doivent être rapportés avec leurs résultats effectifs.

## Mise variable et paiement direct

Dans `ProofOfLuckV2`, la réserve comptable est la somme de `36 × mise` pour chaque partie en attente. À l’inscription, le contrat vérifie que le solde de la trésorerie après encaissement couvre cette somme. Un refus de Chainlink annule la transaction entière. Au règlement, le gain payé est au plus égal à la réserve libérée pour cette partie. Le paiement et la libération préservent donc la couverture des autres parties.

Le callback valide le coordinateur immuable et l’identifiant d’une partie en attente, enregistre le multiplicateur puis transfère les LUCK à l’intérieur du même registre ERC-20. Ce transfert est borné par la réservation et n’exécute aucun appel externe. Les tests incluent un paiement maximal avec le solde du joueur à zéro et dix paiements de 36 000 LUCK dans le désordre. Une réponse VRF absente ou un callback en échec maintient la réservation de la partie concernée. Les tests du déploiement historique couvrent le retrait de ses anciens crédits.

## 1. Modèle de menace
Acteurs : joueur malveillant, contrat attaquant, front-end compromis, administrateur abusif, utilisateur avec wallets multiples, service VRF indisponible, dépendance logicielle vulnérable, RPC défaillant, configuration Chainlink erronée.

## 2. Invariants de sécurité non négociables
- **Solvabilité :** pour chaque état stable du contrat, `balanceLUCK(roulette) >= pendingRewardsTotal + reservedMaxPayouts`. Les transferts entrants des mises sont pris en compte atomiquement, pas avant exécution.
- **Aucun double retrait :** les créances sont diminuées **avant** transfert, avec protection anti-réentrance et gestion `SafeERC20`.
- **Aucun engagement excessif :** nouvelle mise acceptée seulement si la réserve non engagée + sa mise couvre son gain maximal de 360 LUCK.
- **Pas de manipulation du hasard :** règles immuables, requêtes VRF liées à des parties préengagées, pas de mise après demande, pas de demande VRF multiple pour la même partie, impossibilité de choisir quelle réponse accepter.
- **Correspondance résultat ↔ partie :** identifiant unique de partie et mapping VRF `requestId -> gameId`, réponse hors ordre acceptée sans attribution erronée.
- **Un règlement par partie**, aucun résultat calculé deux fois ; gains attribués une fois.
- **Pas de privilège de retrait admin** ou de mint arbitraire ; aucun owner ne peut modifier les cotes, bénéficiaires, token, montants de mise, jackpots après déploiement.
- **Faucet :** ≤100 LUCK par wallet sur une fenêtre glissante de 24 h ; supply totale ≤110M ; 100M initialement créés et transférés au jeu, 10M restant au maximum pour futures réclamations.
- **Échec VRF :** pas de blocage global des retraits ; enregistrer la situation. Le protocole de résolution d'une requête VRF définitivement non traitée doit être analysé sans introduire de sélection d'aléa (pas d'annulation/retry improvisé).
- **Pause d'urgence éventuelle :** bloquer seulement les entrées futures ; les crédits acquis restent retirables.

## 3. Attaques à tester
- Réentrance, attaques avec un faux token en environnement local (si l'architecture de test le permet), retrait multiple, approvals abusives, erreurs de retour ERC-20, arrondi d'entiers.
- Sous-couverture de la réserve, créances simultanées, 10 parties en attente, refus d'une 11e, retrait pendant attente d'autres parties, clôture/settlement hors ordre, transferts directs de tokens.
- Faucet : 2 appels rapprochés, frontière des 24 h, supply atteinte, compteurs, plusieurs wallets (anti-Sybil non résolu), faute de gas.
- Requête VRF : réponse inattendue, répétée, hors ordre, refus après settlement, abonnement non financé, callback dépassant le gas, perte RPC, chaîne réorganisée, UX en attente.
- Authentification/admin : utilisateur non autorisé pour pause si elle existe, impossibilité de modifier les probabilités, de prélever des revenus, d'upgrade ou de minter librement.
- Front : réseau erroné, adresse de contrat erronée, faux events, XSS, données RPC malformées, fausse progression, changement de compte, dépendances compromises, faux liens Etherscan, affichage de transactions réorganisées/non finalisées.

## 4. Tests de propriétés/fuzzing
Effectuer des séquences aléatoires d'actions avec plusieurs wallets : réclamer LUCK, miser, recevoir VRF (mock), créditer et retirer. Vérifier les invariants après chaque étape. Tester les pires tirages (tous x36), les remboursements x1, les gains x0,4 et les parties concurrentes. Vérifier l'espérance **mathématique** et les seuils de probabilité sans prétendre que des simulations prouvent les probabilités cryptographiques.

## 5. Front-end et sécurité opérationnelle
- Minimal React/TypeScript, Ethers.js, aucune clé privée côté navigateur, pas de backend gestionnaire de tokens.
- Vérifier le `chainId` Sepolia (**11155111**) et adresses officielles déployées ; vérifier les données provenant des contrats plutôt que des seuls paramètres affichés.
- Limiter `approve` au montant exact nécessaire ; ne jamais demander une allowance illimitée pour la démo. Expliquer chaque signature.
- Journal UX fondé sur les vrais reçus/events/lectures, état « en attente » quand la chaîne ne confirme pas ; liens Etherscan indépendamment vérifiables ; gérer échecs/reorgs.
- Pas de scripts tiers superflus ; politique CSP adaptée, HTTPS, verrouillage des dépendances, audit des packages, pas de secrets dans `.env` du frontend.
- Github Actions : permissions minimales, pas de secrets de production dans PR/workflows non fiables, actions versionnées, compilation + tests + analyse statique.

## 6. Outils et preuves demandées
Hardhat 3 + TS + Mocha/Chai ou outils compatibles avec la version retenue ; tests unitaires, intégration et couverture ; mocks VRF ; Slither ; revue manuelle des privilèges et de la comptabilité ; rapport des gas ; CI GitHub Actions.
**N'inventer jamais des « tests passés » si l'environnement n'a pas exécuté les commandes.** Documentation officielle de chaque package à vérifier avant de coder.

## 7. Périmètre juridique
Prototype pédagogique : LUCK fictif, gratuit, Sepolia, sans marché de conversion LUCK/valeur réelle ni retrait des revenus par un opérateur. Cela réduit le risque, sans constituer un avis juridique ni une garantie de conformité en France ou ailleurs. Ne pas ajouter de flux en ETH/USDC réels sans nouvelle décision et analyse réglementaire.
