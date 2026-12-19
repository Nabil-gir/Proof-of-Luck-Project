import assert from "node:assert/strict";
import test from "node:test";
import { betConfirmations, payouts, roundStatus } from "../lib/round.ts";

test("les poids et les gains affichés respectent le cahier des charges", () => {
  assert.equal(payouts.length, 9);
  assert.equal(
    payouts.reduce((sum, p) => sum + p.weight, 0),
    10_000,
  );
  assert.equal(
    payouts.reduce((sum, p) => sum + p.weight * p.gross, 0),
    97_600,
  );
  assert.deepEqual(
    payouts.map((p) => p.gross),
    [4, 7, 10, 15, 20, 30, 50, 100, 360],
  );
});

test("le statut attend une réponse VRF liée à la partie", () => {
  const pending = roundStatus({ phase: "awaitingVrf", requestId: 25n });
  assert.equal(pending.busy, true);
  assert.match(pending.text, /n° 25/);
  assert.match(pending.text, /En attente du résultat Chainlink/);
  const local = roundStatus({ phase: "awaitingVrf", requestId: 25n }, true);
  assert.match(local.text, /VRF simulé/);
});

test("le texte de résultat utilise le montant fourni, et les états terminaux arrêtent le halo", () => {
  for (const phase of ["unavailable", "idle", "rejected"]) {
    assert.equal(roundStatus({ phase }).busy, false);
  }
  assert.equal(roundStatus({ phase: "signature" }).busy, true);
  assert.equal(
    roundStatus({ phase: "broadcast", transactionHash: "0x" + "1".repeat(64) })
      .busy,
    true,
  );
  const settled = roundStatus({
    phase: "settled",
    requestId: 25n,
    payoutLuck: "7",
    multiplierTenths: 7n,
  });
  assert.deepEqual(settled, {
    busy: false,
    text: "7 LUCK versés dans ton solde.",
  });
  assert.deepEqual(
    roundStatus({ phase: "failed", message: "Transaction rejetée." }),
    { busy: false, text: "Transaction rejetée." },
  );
});

test("les confirmations suivent les blocs de la mise, même après un recul de la chaîne", () => {
  assert.equal(betConfirmations(101, undefined, 3), 0);
  assert.equal(betConfirmations(99, 100, 3), 0);
  assert.equal(betConfirmations(100, 100, 3), 1);
  assert.equal(betConfirmations(101, 100, 3), 2);
  assert.equal(betConfirmations(102, 100, 3), 3);
  assert.equal(betConfirmations(200, 100, 3), 3);
  assert.equal(betConfirmations(101, 100, 5), 2);
});
