import { expect } from "chai";
import { network } from "hardhat";

const { ethers, networkHelpers } = await network.create();
const luck = ethers.parseEther;
const keyHash = ethers.id("VRF Hardhat");
const stakes = [10n, 20n, 30n, 50n, 75n, 100n, 150n, 200n, 300n, 400n, 500n, 700n, 1000n];

async function deployGame() {
  const [deployer, alice, bob] = await ethers.getSigners();
  const vrf = await ethers.deployContract("MockVrfCoordinator");
  const game = await ethers.deployContract("ProofOfLuck", [vrf, keyHash, 1n]);
  return { deployer, alice, bob, vrf, game };
}

async function deployWithPlayers(reserve: bigint) {
  const [deployer, ...accounts] = await ethers.getSigners();
  const players = accounts.slice(0, 11);
  const vrf = await ethers.deployContract("MockVrfCoordinator");
  const game = await ethers.deployContract("ProofOfLuckFixture", [vrf, keyHash, players.map((player) => player.address), reserve]);
  return { deployer, players, vrf, game };
}

describe("ProofOfLuck", function () {
  it("crée la réserve dans le jeu et conserve le faucet ERC-20 sans privilège", async function () {
    const { game, vrf, deployer, alice } = await networkHelpers.loadFixture(deployGame);
    expect(await game.stakeOptions()).to.deep.equal(stakes);
    expect(await game.balanceOf(game)).to.equal(luck("100000000"));
    expect(await game.balanceOf(deployer)).to.equal(0n);
    expect(await game.cap()).to.equal(luck("110000000"));
    expect(await game.coordinator()).to.equal(await vrf.getAddress());
    for (const method of ["owner", "withdraw", "setCoordinator", "mint", "upgradeTo"]) {
      expect(game.interface.hasFunction(method), method).to.equal(false);
    }

    await expect(game.connect(alice).transferFrom(game, alice, 1n))
      .to.be.revertedWithCustomError(game, "NonTransferable");
    await game.connect(alice).claimDaily();
    expect(await game.balanceOf(alice)).to.equal(luck("100"));
    expect(await game.balanceOf(game)).to.equal(luck("100000000"));
    await expect(game.connect(alice).claimDaily()).to.be.revertedWithCustomError(game, "ClaimTooEarly");
  });

  it("refuse un coordinateur invalide et des paramètres VRF absents", async function () {
    const { deployer, game, vrf } = await networkHelpers.loadFixture(deployGame);
    for (const args of [[deployer, keyHash, 1n], [vrf, ethers.ZeroHash, 1n], [vrf, keyHash, 0n]] as const) {
      await expect(ethers.deployContract("ProofOfLuck", [...args]))
        .to.be.revertedWithCustomError(game, "InvalidConfiguration");
    }
  });

  it("prélève une mise de 75 LUCK sans allowance et paie exactement 52,5 LUCK", async function () {
    const { game, vrf, alice } = await networkHelpers.loadFixture(deployGame);
    const address = await game.getAddress();
    await game.connect(alice).claimDaily();
    await expect(game.connect(alice).play(0)).to.be.revertedWithCustomError(game, "InvalidStake").withArgs(0);
    await expect(game.connect(alice).play(25)).to.be.revertedWithCustomError(game, "InvalidStake").withArgs(25);
    await expect(game.connect(alice).play(1001)).to.be.revertedWithCustomError(game, "InvalidStake").withArgs(1001);
    await expect(game.connect(alice).play(150)).to.be.revertedWithCustomError(game, "ERC20InsufficientBalance");

    expect(await game.allowance(alice, game)).to.equal(0n);
    await expect(game.connect(alice).play(75))
      .to.emit(game, "Transfer").withArgs(alice.address, address, luck("75"))
      .and.to.emit(game, "GameRequested").withArgs(1n, alice.address, 1n, 75n);
    expect(await game.reservedMaxPayouts()).to.equal(luck("2700"));
    expect(await game.balanceOf(alice)).to.equal(luck("25"));
    expect(await vrf.limits(1n)).to.equal(400_000n);
    await expect(game.connect(alice).play(10))
      .to.be.revertedWithCustomError(game, "GameAlreadyPending").withArgs(1n);

    await expect(vrf.fulfill(1n, 4000))
      .to.emit(game, "Transfer").withArgs(address, alice.address, luck("52.5"))
      .and.to.emit(game, "GameSettled").withArgs(1n, alice.address, 1n, 7n, luck("52.5"));
    expect(await game.balanceOf(alice)).to.equal(luck("77.5"));
    expect((await game.games(1)).payout).to.equal(luck("52.5"));
    expect(await game.reservedMaxPayouts()).to.equal(0n);
    expect(await game.allowance(alice, game)).to.equal(0n);
    await game.connect(alice).play(50);
    expect(await game.lastGameOf(alice)).to.equal(2n);
  });

  it("exige 35 000 LUCK libres pour une mise de 1 000 avant de demander un tirage", async function () {
    const { game, vrf, players: [alice] } = await deployWithPlayers(luck("34999"));
    await expect(game.connect(alice).play(1000)).to.be.revertedWithCustomError(game, "InsufficientReserve")
      .withArgs(luck("35999"), luck("36000"));
    expect(await game.balanceOf(alice)).to.equal(luck("1000"));
    expect(await vrf.nextRequestId()).to.equal(1n);

  });

  it("règle exactement le maximum lorsque la réserve libre vaut 35 000 LUCK", async function () {
    const { game, vrf, players: [alice] } = await deployWithPlayers(luck("35000"));
    await game.connect(alice).play(1000);
    expect(await game.balanceOf(alice)).to.equal(0n);
    expect(await game.balanceOf(game)).to.equal(luck("36000"));
    await vrf.fulfill(1n, 9_999);
    expect(await game.balanceOf(alice)).to.equal(luck("36000"));
    expect(await game.balanceOf(game)).to.equal(0n);
    expect(await game.reservedMaxPayouts()).to.equal(0n);
  });

  it("paye dix gains maximaux dans l’ordre inverse et refuse une onzième demande", async function () {
    const { game, vrf, players } = await deployWithPlayers(luck("350000"));
    for (const [index, player] of players.slice(0, 10).entries()) {
      await game.connect(player).play(1000);
      expect(await game.reservedMaxPayouts()).to.equal(BigInt(index + 1) * luck("36000"));
      expect(await game.balanceOf(game)).to.be.at.least(await game.reservedMaxPayouts());
    }
    await expect(game.connect(players[10]).play(1000)).to.be.revertedWithCustomError(game, "PendingLimitReached");

    for (let index = 9; index >= 0; index--) {
      await vrf.fulfill(BigInt(index + 1), 9_990);
      expect(await game.balanceOf(players[index])).to.equal(luck("36000"));
      expect(await game.balanceOf(game)).to.equal(await game.reservedMaxPayouts());
    }
    expect(await game.pendingGames()).to.equal(0n);
    expect(await game.balanceOf(game)).to.equal(0n);
  });

  it("annule les mises rejetées et empêche un deuxième paiement ou un callback étranger", async function () {
    const { game, vrf, alice, bob } = await networkHelpers.loadFixture(deployGame);
    await game.connect(alice).claimDaily();
    await game.connect(bob).claimDaily();

    await vrf.setRejectRequests(true);
    await expect(game.connect(alice).play(100)).to.be.revertedWithCustomError(vrf, "RequestsUnavailable");
    expect(await game.balanceOf(alice)).to.equal(luck("100"));
    expect(await game.reservedMaxPayouts()).to.equal(0n);
    await vrf.setRejectRequests(false);
    const vrfAddress = await vrf.getAddress();
    await networkHelpers.setStorageAt(vrfAddress, 0n, 0n);
    await expect(game.connect(alice).play(100)).to.be.revertedWithCustomError(game, "InvalidRequestId");
    expect(await game.pendingGames()).to.equal(0n);
    expect(await game.balanceOf(alice)).to.equal(luck("100"));
    await networkHelpers.setStorageAt(vrfAddress, 0n, 1n);
    await game.connect(alice).play(100);
    await networkHelpers.setStorageAt(vrfAddress, 0n, 1n);
    await expect(game.connect(bob).play(20)).to.be.revertedWithCustomError(game, "DuplicateRequest").withArgs(1n);
    expect(await game.balanceOf(bob)).to.equal(luck("100"));
    await expect(game.connect(bob).rawFulfillRandomWords(1n, [9999]))
      .to.be.revertedWithCustomError(game, "OnlyCoordinatorCanFulfill");

    await networkHelpers.setBalance(vrfAddress, luck("1"));
    const coordinator = await ethers.getImpersonatedSigner(vrfAddress);
    await game.connect(coordinator).rawFulfillRandomWords(2n, [9999]);
    await game.connect(coordinator).rawFulfillRandomWords(1n, []);
    expect(await game.pendingGames()).to.equal(1n);
    await vrf.fulfill(1n, 0n);
    await vrf.fulfill(1n, 9999n);
    expect(await game.balanceOf(alice)).to.equal(luck("40"));
    expect(await game.pendingGames()).to.equal(0n);
  });

  it("garde le même barème et la réserve correcte pendant une suite de mises variables", async function () {
    this.timeout(25_000);
    const { game, vrf, players } = await deployWithPlayers(luck("360000"));
    const weights = [4000, 2500, 1500, 1000, 500, 300, 150, 40, 10];
    const multipliers = [4n, 7n, 10n, 15n, 20n, 30n, 50n, 100n, 360n];
    let threshold = 0;
    let total = 0n;
    for (const [index, weight] of weights.entries()) {
      const multiplier = multipliers[index];
      expect(await game.multiplierFromWord(threshold)).to.equal(multiplier);
      expect(await game.multiplierFromWord(threshold + weight - 1)).to.equal(multiplier);
      total += BigInt(weight) * multiplier;
      threshold += weight;
    }
    expect(threshold).to.equal(10_000);
    expect(total).to.equal(97_600n);
    const pending = new Map<string, { id: bigint; amount: bigint }>();
    let treasury = luck("360000");
    let seed = 164651;
    let lastId = 0n;
    for (let step = 0; step < 80; step++) {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      const player = players[(seed >>> 8) % 8];
      const existing = pending.get(player.address);
      if (existing) {
        const maximum = seed % 3 === 0;
        const payout = maximum ? 36n * existing.amount : existing.amount * 4n / 10n;
        const balance = await game.balanceOf(player);
        await vrf.fulfill(existing.id, maximum ? 9999 : 0);
        expect(await game.balanceOf(player)).to.equal(balance + payout);
        treasury -= payout;
        pending.delete(player.address);
      } else {
        const stake = stakes[seed % stakes.length];
        const amount = stake * luck("1");
        const reserved = [...pending.values()].reduce((sum, round) => sum + round.amount * 36n, 0n);
        if (await game.balanceOf(player) >= amount && treasury >= reserved + amount * 35n) {
          await game.connect(player).play(stake);
          pending.set(player.address, { id: ++lastId, amount });
          treasury += amount;
        }
      }
      expect(await game.pendingGames()).to.equal(BigInt(pending.size));
      expect(await game.balanceOf(game)).to.equal(treasury);
      const reserved = [...pending.values()].reduce((sum, round) => sum + round.amount * 36n, 0n);
      expect(await game.reservedMaxPayouts()).to.equal(reserved);
      expect(treasury).to.be.at.least(reserved);
    }
  });
});
