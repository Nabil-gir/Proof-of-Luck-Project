import { expect } from "chai";
import { network } from "hardhat";

const { ethers, networkHelpers } = await network.create();
const luck = ethers.parseEther;
const stake = luck("10");
const maxPayout = luck("360");

async function deployGame() {
  const [holder, ...players] = await ethers.getSigners();
  const token = await ethers.deployContract("LuckyToken", [holder]);
  const vrf = await ethers.deployContract("MockVrfCoordinator");
  const keyHash = ethers.id("VRF Hardhat");
  const game = await ethers.deployContract("ProofOfLuck", [token, vrf, keyHash, 1n]);
  return { token, vrf, game, holder, players, keyHash };
}

type Fixture = Awaited<ReturnType<typeof deployGame>>;

async function preparePlayers({ token, game, players }: Fixture, count: number) {
  for (const player of players.slice(0, count)) {
    await token.connect(player).claimDaily();
    await token.connect(player).approve(game, stake);
  }
}

async function expectCoverage({ token, game }: Fixture) {
  const pending = await game.pendingGames();
  expect(pending).to.be.at.most(10n);
  expect(await game.reservedMaxPayouts()).to.equal(pending * maxPayout);
  expect(await token.balanceOf(game)).to.be.at.least(await game.totalCredits() + pending * maxPayout);
}

describe("ProofOfLuck", function () {
  it("vérifie la configuration et conserve les permissions en dehors du jeu", async function () {
    const { token, vrf, game, holder, keyHash } = await networkHelpers.loadFixture(deployGame);
    expect(await game.luck()).to.equal(await token.getAddress());
    expect(await game.coordinator()).to.equal(await vrf.getAddress());
    expect(await game.subscriptionId()).to.equal(1n);
    for (const name of ["owner", "setCoordinator", "pause", "cancel", "upgradeTo", "withdrawTreasury"]) {
      expect(game.interface.hasFunction(name), name).to.equal(false);
    }

    await expect(ethers.deployContract("ProofOfLuck", [holder, vrf, keyHash, 1n]))
      .to.be.revertedWithCustomError(game, "InvalidConfiguration");
    await expect(ethers.deployContract("ProofOfLuck", [token, holder, keyHash, 1n]))
      .to.be.revertedWithCustomError(game, "InvalidConfiguration");
    await expect(ethers.deployContract("ProofOfLuck", [token, vrf, ethers.ZeroHash, 1n]))
      .to.be.revertedWithCustomError(game, "InvalidConfiguration");
    await expect(ethers.deployContract("ProofOfLuck", [token, vrf, keyHash, 0n]))
      .to.be.revertedWithCustomError(game, "InvalidConfiguration");
  });

  it("conserve tous les seuils et un retour théorique de 97,6 %", async function () {
    const { game } = await networkHelpers.loadFixture(deployGame);
    const weights = [4000, 2500, 1500, 1000, 500, 300, 150, 40, 10];
    const prizes = [4, 7, 10, 15, 20, 30, 50, 100, 360];
    let threshold = 0;
    let total = 0;
    for (const [index, weight] of weights.entries()) {
      expect(await game.payoutFromWord(threshold)).to.equal(BigInt(prizes[index]));
      expect(await game.payoutFromWord(threshold + weight - 1)).to.equal(BigInt(prizes[index]));
      threshold += weight;
      total += weight * prizes[index];
    }
    expect(threshold).to.equal(10_000);
    expect(total).to.equal(97_600);
    expect(await game.payoutFromWord(19_990)).to.equal(360n);
    expect(await game.payoutFromWord(ethers.MaxUint256)).to.equal(
      await game.payoutFromWord(ethers.MaxUint256 % 10_000n),
    );
  });

  it("refuse 349 LUCK de réserve libre, accepte 350 et couvre le gain maximal", async function () {
    const fixture = await networkHelpers.loadFixture(deployGame);
    const { token, game, vrf, holder, players: [alice, bob] } = fixture;
    await preparePlayers(fixture, 2);
    await token.connect(holder).transfer(game, luck("349"));

    await expect(game.connect(alice).play())
      .to.be.revertedWithCustomError(game, "InsufficientReserve").withArgs(luck("359"), maxPayout);
    expect(await token.balanceOf(alice)).to.equal(luck("100"));
    expect(await token.allowance(alice, game)).to.equal(stake);
    expect(await game.pendingGames()).to.equal(0n);
    expect(await vrf.nextRequestId()).to.equal(1n);

    await token.connect(holder).transfer(game, luck("1"));
    await expect(game.connect(alice).play())
      .to.emit(game, "GameRequested").withArgs(1n, alice.address, 1n);
    expect(await vrf.limits(1n)).to.equal(400_000n);
    expect(await token.allowance(alice, game)).to.equal(0n);
    await expectCoverage(fixture);
    await vrf.fulfill(1n, 9_999);
    await expectCoverage(fixture);
    expect(await game.totalCredits()).to.equal(maxPayout);

    // Une créance déjà gagnée reste réservée tant qu'elle n'a pas été retirée.
    await expect(game.connect(bob).play()).to.be.revertedWithCustomError(game, "InsufficientReserve");
    await expect(game.connect(holder).withdraw()).to.be.revertedWithCustomError(game, "NoCredit");
    await expect(game.connect(alice).withdraw()).to.emit(game, "CreditWithdrawn")
      .withArgs(alice.address, maxPayout);
    expect(await token.balanceOf(game)).to.equal(0n);
    expect(await token.balanceOf(alice)).to.equal(luck("450"));
    await expect(game.connect(alice).withdraw()).to.be.revertedWithCustomError(game, "NoCredit");
    await expectCoverage(fixture);
  });

  it("borne dix requêtes et règle dix gains ×36 même si les réponses arrivent à l'envers", async function () {
    const fixture = await networkHelpers.loadFixture(deployGame);
    const { token, game, vrf, players } = fixture;
    await token.transfer(game, luck("3500"));
    await preparePlayers(fixture, 11);

    for (const [index, player] of players.slice(0, 10).entries()) {
      const id = BigInt(index + 1);
      await expect(game.connect(player).play()).to.emit(game, "GameRequested").withArgs(id, player.address, id);
      await expectCoverage(fixture);
    }
    await expect(game.connect(players[0]).play())
      .to.be.revertedWithCustomError(game, "GameAlreadyPending").withArgs(1n);
    await expect(game.connect(players[10]).play()).to.be.revertedWithCustomError(game, "PendingLimitReached");
    expect(await game.reservedMaxPayouts()).to.equal(luck("3600"));

    for (let index = 9; index >= 0; index--) {
      const id = BigInt(index + 1);
      await expect(vrf.fulfill(id, 9_990)).to.emit(game, "GameSettled").withArgs(id, players[index].address, id, 360);
      await expectCoverage(fixture);
      expect(await game.credits(players[index])).to.equal(maxPayout);
    }
    for (const player of players.slice(0, 10)) {
      await game.connect(player).withdraw();
      await expectCoverage(fixture);
    }
    expect(await game.totalCredits()).to.equal(0n);
    expect(await token.balanceOf(game)).to.equal(0n);
  });

  it("isole la requête d'un refus du coordinateur et refuse les callbacks étrangers", async function () {
    const fixture = await networkHelpers.loadFixture(deployGame);
    const { token, game, vrf, players: [alice, bob] } = fixture;
    await token.transfer(game, luck("1000"));
    await preparePlayers(fixture, 1);
    await vrf.setRejectRequests(true);
    await expect(game.connect(alice).play()).to.be.revertedWithCustomError(vrf, "RequestsUnavailable");
    expect(await token.balanceOf(game)).to.equal(luck("1000"));
    expect(await game.lastGameOf(alice)).to.equal(0n);
    expect(await token.allowance(alice, game)).to.equal(stake);

    await vrf.setRejectRequests(false);
    await game.connect(alice).play();
    await expect(game.connect(bob).rawFulfillRandomWords(1n, [9_999n]))
      .to.be.revertedWithCustomError(game, "OnlyCoordinatorCanFulfill");
    const address = await vrf.getAddress();
    await networkHelpers.setBalance(address, luck("1"));
    const coordinator = await ethers.getImpersonatedSigner(address);
    await game.connect(coordinator).rawFulfillRandomWords(987n, [9_999n]);
    await game.connect(coordinator).rawFulfillRandomWords(1n, []);
    expect(await game.pendingGames()).to.equal(1n);
    expect(await game.credits(alice)).to.equal(0n);
    await vrf.fulfill(1n, 4_000);
    await vrf.fulfill(1n, 9_999);
    expect(await game.credits(alice)).to.equal(luck("7"));
    expect(await game.totalCredits()).to.equal(luck("7"));
    await expectCoverage(fixture);
  });

  it("permet de rejouer et de retirer un ancien gain pendant une nouvelle attente", async function () {
    const fixture = await networkHelpers.loadFixture(deployGame);
    const { token, game, vrf, players: [alice] } = fixture;
    await token.transfer(game, luck("1000"));
    await preparePlayers(fixture, 1);
    await game.connect(alice).play();
    await vrf.fulfill(1n, 6_500);
    await token.connect(alice).approve(game, stake);
    await game.connect(alice).play();
    await game.connect(alice).withdraw();
    expect(await game.pendingGames()).to.equal(1n);
    expect(await game.lastGameOf(alice)).to.equal(2n);
    expect(await token.balanceOf(alice)).to.equal(luck("90"));
    await expectCoverage(fixture);
  });

  it("annule une mise si le coordinateur réutilise un identifiant", async function () {
    const fixture = await networkHelpers.loadFixture(deployGame);
    const { token, game, vrf, players: [alice, bob] } = fixture;
    await token.transfer(game, luck("1000"));
    await preparePlayers(fixture, 2);
    await game.connect(alice).play();
    // Le premier slot du mock contient nextRequestId.
    await networkHelpers.setStorageAt(await vrf.getAddress(), 0n, 1n);
    await expect(game.connect(bob).play()).to.be.revertedWithCustomError(game, "DuplicateRequest").withArgs(1n);
    expect(await token.balanceOf(bob)).to.equal(luck("100"));
    expect(await game.gameByRequest(1n)).to.equal(1n);
    expect(await game.pendingGames()).to.equal(1n);
    await expectCoverage(fixture);
  });

  it("conserve les réserves et les crédits après 80 actions enchaînées", async function () {
    this.timeout(25_000);
    const fixture = await networkHelpers.loadFixture(deployGame);
    const { token, game, vrf, players } = fixture;
    const actors = players.slice(0, 8);
    await token.transfer(game, luck("4000"));
    await preparePlayers(fixture, actors.length);
    let treasury = luck("4000");
    const pending = new Map<string, bigint>();
    const credits = new Map<string, bigint>();
    let seed = 5262;
    let gameId = 0n;

    for (let step = 0; step < 80; step++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const player = actors[(seed >>> 8) % actors.length];
      const request = pending.get(player.address);
      const credit = credits.get(player.address) ?? 0n;
      if (request !== undefined && seed % 3 !== 0) {
        const [word, amount] = seed % 2 === 0 ? [9_999, maxPayout] : [0, luck("4")];
        await vrf.fulfill(request, word);
        pending.delete(player.address);
        credits.set(player.address, credit + amount);
      } else if (credit > 0n && seed % 2 === 0) {
        await game.connect(player).withdraw();
        credits.delete(player.address);
        treasury -= credit;
      } else if (request === undefined && await token.balanceOf(player) >= stake) {
        await token.connect(player).approve(game, stake);
        const due = [...credits.values()].reduce((sum, amount) => sum + amount, 0n);
        const needed = due + BigInt(pending.size + 1) * maxPayout;
        if (treasury + stake < needed) {
          await expect(game.connect(player).play()).to.be.revertedWithCustomError(game, "InsufficientReserve");
        } else {
          await game.connect(player).play();
          pending.set(player.address, ++gameId);
          treasury += stake;
        }
      }

      expect(await token.balanceOf(game)).to.equal(treasury);
      expect(await game.pendingGames()).to.equal(BigInt(pending.size));
      expect(await game.totalCredits()).to.equal([...credits.values()].reduce((sum, amount) => sum + amount, 0n));
      expect(await game.credits(player)).to.equal(credits.get(player.address) ?? 0n);
      await expectCoverage(fixture);
    }
  });
});
