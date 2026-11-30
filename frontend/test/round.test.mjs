import assert from "node:assert/strict";
import test from "node:test";
import { payouts, roundStatus } from "../lib/round.ts";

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

test("la réception VRF reste distincte du crédit et met fin à l'attente de l'oracle", () => {
  const pending = roundStatus({ phase: "awaitingVrf", requestId: 25n });
  assert.equal(pending.busy, true);
  assert.match(pending.text, /n° 25/);
  const received = roundStatus({ phase: "awaitingSettlement", requestId: 25n });
  assert.equal(received.busy, false);
  assert.match(received.text, /Règlement à effectuer/);
  assert.doesNotMatch(received.text, /crédité/);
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
    payoutLuck: 7n,
  });
  assert.deepEqual(settled, {
    busy: false,
    text: "Gain crédité sur la chaîne : 7 LUCK.",
  });
  assert.deepEqual(
    roundStatus({ phase: "failed", message: "Transaction rejetée." }),
    { busy: false, text: "Transaction rejetée." },
  );
});
