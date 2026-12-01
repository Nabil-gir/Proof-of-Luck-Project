// Un identifiant de requête est nécessaire avant d'afficher l'attente de Chainlink.
export type RoundState =
  | { phase: "unavailable" | "idle" | "signature" | "rejected" }
  | { phase: "broadcast"; transactionHash: `0x${string}` }
  | { phase: "awaitingVrf" | "awaitingSettlement"; requestId: bigint }
  | { phase: "settled"; requestId: bigint; payoutLuck: string; multiplierTenths: bigint }
  | { phase: "failed"; message: string };

export function roundStatus(state: RoundState, local = false, direct = false) {
  switch (state.phase) {
    case "unavailable":
      return { busy: false, text: "Contrat de jeu non raccordé." };
    case "idle":
      return { busy: false, text: "Prêt pour une mise." };
    case "signature":
      return { busy: true, text: "Confirme la mise dans ton wallet." };
    case "broadcast":
      return {
        busy: true,
        text: "Mise envoyée. En attente de confirmation sur Sepolia.",
      };
    case "awaitingVrf":
      return {
        busy: true,
        text: `Requête VRF n° ${state.requestId}. ${local ? "En attente du VRF simulé sur Hardhat." : "En attente du résultat Chainlink."}`,
      };
    case "awaitingSettlement":
      return {
        busy: false,
        text: `Réponse VRF reçue pour la requête n° ${state.requestId}. Règlement à effectuer.`,
      };
    case "settled":
      return {
        busy: false,
        text: direct ? `${state.payoutLuck} LUCK versés dans ton solde.` : `Gain crédité sur la chaîne : ${state.payoutLuck} LUCK.`,
      };
    case "rejected":
      return { busy: false, text: "Signature refusée dans le wallet." };
    case "failed":
      return { busy: false, text: state.message };
  }
}

export const payouts = [
  { gross: 4, weight: 4000 },
  { gross: 7, weight: 2500 },
  { gross: 10, weight: 1500 },
  { gross: 15, weight: 1000 },
  { gross: 20, weight: 500 },
  { gross: 30, weight: 300 },
  { gross: 50, weight: 150 },
  { gross: 100, weight: 40 },
  { gross: 360, weight: 10 },
] as const;
