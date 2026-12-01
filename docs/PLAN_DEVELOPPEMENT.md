# Proof of Luck — Plan de développement avec Codex

Le plan ci-dessous décrit le premier déploiement. Pour `ProofOfLuckV2`, les étapes locales couvrent aussi la sélection d’une mise, le paiement ERC-20 direct, la réservation variable et le coût de gas du callback. Le premier versement Chainlink sur Sepolia a été vérifié dans le reçu de règlement. Les liens de preuve sont dans le [README](../README.md#v2-déployée-sur-sepolia).

## Phase 0 — cadrer et préparer
- Lire `AGENTS.md`, `docs/CAHIER_DES_CHARGES.md`, `docs/SECURITE_ET_TESTS.md`.
- Proposer un plan d'implémentation et lister les décisions manquantes / dépendances réelles (VRF Sepolia, packages, version Hardhat 3, OpenZeppelin 5, TS, React).
- Initialiser repo Git, `.gitignore`, `.env.example`, README. Ne pas installer au hasard ni déployer avant accord.

## Phase 1 — LUCK
- ERC20Capped et faucet `claimDaily()` : 100 LUCK par wallet / 24 h, plafond 110M ; 100M créés initialement, 10M encore émettables pour le faucet.
- Tests : délais, wallets, plafonds, accès ; documenter qu'un claim nécessite du gas Sepolia.

## Phase 2 — Jeu sécurisé local sans VRF réel
- Mise fixe 10 LUCK ; une partie en attente par wallet ; max dix en attente ; transfert et réservation atomiques.
- Identifiants partie, mapping vers une réponse RNG de **mock**, règlement individuel, crédit et retrait des joueurs ; **aucun droit de retrait admin**.
- Intégrer les 9 poids (10000 unités) et multiplicateurs (détails dans cahier des charges) avec tests de tous les seuils, de l'arrondi, de l'espérance et des invariants.
- Cas limites : 10 gagnants x36, 11e entrée refusée, remboursements et paiements simultanés, faux callback, retraits multiples.

## Phase 3 — Chainlink VRF
- Confirmer l'API VRF v2.5 sur Sepolia et la configuration de facturation ; ne pas confondre token LUCK et ETH/LINK du service VRF.
- Associer les `requestId` aux parties ; gérer les réponses désordonnées, gas et attentes. Aucun reroll/annulation opportuniste. Conserver un mock local pour tests.
- Tests et preuves de bout en bout sur réseau de test uniquement après autorisation de déploiement.

## Phase 4 — Frontend
- React + TypeScript + Ethers.js ; connexion MetaMask, réseau Sepolia, demande quotidienne, solde, approve exact, mise fixe, gain et withdraw.
- Animation rouleau : démarre en attente du résultat réel, ne s'arrête que sur l'état on-chain.
- Journal blockchain pédagogique avec étapes confirmées, identifiants et liens Etherscan ; distinguer requête envoyée et réponse VRF effectivement vérifiée.

## Phase 5 — Qualité et soutenance
- Tests automatisés GitHub Actions, analyse Slither, couverture, fuzz/invariants, revue de la surface d'attaque, dépendances et gas.
- Déploiement testnet, code source vérifié, liens explorateur, démonstration publique si requise.
- Documentation : cahier des charges, schéma, schéma états, risques, limites juridiques, capture de démonstration, étapes de configuration ; confirmer RS6515 vs RS7746 avec formateur.

## Règles d'exécution pour Codex
À la fin de chaque phase, fournir (1) fichiers modifiés (2) commandes exécutées et résultats réels (3) risques résiduels (4) prochaine phase. Ne pas déclarer une phase finie sans tests effectifs. Privilégier une architecture compréhensible pour un débutant et une seule responsabilité par fonction.
