# Instructions permanentes pour Codex — Proof of Luck

## Mission
Tu contribues à **Proof of Luck**, projet pédagogique de soutenance Alyra, en français. Lire impérativement `docs/CAHIER_DES_CHARGES.md`, `docs/SECURITE_ET_TESTS.md` et `docs/PLAN_DEVELOPPEMENT.md` AVANT toute modification. Ces documents synthétisent les décisions confirmées avec le porteur du projet et constituent la source de vérité fonctionnelle.

## Priorités et style de collaboration
1. Priorité absolue : sécurité, solvabilité, exactitude du hasard, puis simplicité du code et enfin esthétique.
2. Le porteur du projet apprend Solidity/Hardhat : expliquer les choix simplement, étape par étape, et distinguer ce qui est réalisé, simulé et non vérifié.
3. Commencer par proposer un plan de fichiers et des risques ; avancer **par petites étapes vérifiables**. Faire valider les choix qui changeraient le cahier des charges (économie, droits admin, tokenomics, tirage).
4. Ne jamais inventer un résultat de test, une transaction, un audit ou une propriété de sécurité. Exécuter les tests réellement lorsque l'environnement le permet, et communiquer les commandes ainsi que les erreurs.
5. Vérifier les versions courantes, les interfaces Solidity/Hardhat/OpenZeppelin/Chainlink VRF et la disponibilité sur Sepolia dans la documentation officielle avant de choisir une API. Ne pas supposer qu'un exemple ancien compile.
6. Toute nouvelle fonction ou dépendance nécessite une justification ; éviter les fonctionnalités non requises.
7. Écrire du code maintenable, des noms explicites, des commentaires NatSpec pour les contrats et des tests unitaires/limites/invariants.
8. Les clés privées, secrets RPC et identifiants Chainlink : variables d'environnement, jamais dans Git, le front ni les logs.
9. Respecter les consignes et les modifications locales déjà présentes ; ne pas écraser le travail utilisateur. Garder un README clair et mettre à jour la documentation en cas de décision validée.

## Contraintes non négociables
- **Sepolia uniquement**, LUCK ERC-20 fictif sans valeur réelle ; aucun échange LUCK/ETH/USDC, aucun paiement réel.
- Aucun retrait de trésorerie par l'administrateur, aucun mint administrateur illimité, pas de proxy upgradeable.
- Réserve initiale de **100 000 000 LUCK** sur le contrat de jeu ; plafond d'émission total **110 000 000 LUCK**, dont 10 000 000 disponibles pour les claims du faucet.
- Faucet : **100 LUCK par adresse toutes les 24 heures**, plafonné par la supply ; ce n'est pas une limitation par personne.
- Le déploiement historique utilise une mise fixe de **10 LUCK**. Dans `ProofOfLuckV2`, les mises autorisées sont **10, 20, 30, 50, 75, 100, 150, 200, 300, 400, 500, 700 et 1 000 LUCK**. La limite reste de **10 parties en attente simultanément** et d'une partie par adresse.
- **AUCUNE session horaire** : chaque mise valide déclenche un tirage individuel via **Chainlink VRF** ; la réponse est asynchrone.
- Distribution en **LUCK uniquement** avec multiplicateurs fixes de **0,4 à 36** et probabilités documentées dans le cahier des charges ; retour théorique 97,6 %, marge 2,4 % (non garantie).
- Prouver la solvabilité à chaque nouvelle inscription et après chaque règlement en tenant compte du pire gain de chaque partie en attente. Le jeu historique couvre aussi les créances à retirer. Dans `ProofOfLuckV2`, le gain est versé au solde par un transfert ERC-20 interne dans le callback VRF.
- Aucun résultat, progression blockchain ou preuve VRF ne doit être inventé côté front ; chaque statut doit dériver de transactions, logs, lectures de contrat ou états clairement marqués « en attente ».
- La roulette animée est uniquement une représentation visuelle du **résultat calculé on-chain**.
- Les retraits des joueurs ne doivent pas dépendre du pouvoir discrétionnaire d'un administrateur.

## Séquencement impératif
Lire le plan dans `docs/PLAN_DEVELOPPEMENT.md`. En premier lieu : architecture et modèle de stockage, puis ERC-20 + faucet, puis contrat de jeu avec VRF mock et tests d'invariants ; seulement ensuite intégrer VRF réel et développer le front. Ne pas lancer un déploiement public ou une transaction réelle sans autorisation explicite de l'utilisateur.

## Définition du « terminé »
Une fonctionnalité est terminée seulement si elle fonctionne, possède des tests pertinents, documente ses limites et ne viole aucun invariant ou exigence métier. Toute hypothèse ou point bloquant doit être explicitement signalé.
