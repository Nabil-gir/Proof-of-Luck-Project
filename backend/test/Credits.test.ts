import { expect } from "chai";
import { network } from "hardhat";

const { ethers, networkHelpers } = await network.create();
const luck = ethers.parseEther;

async function fixture() {
  const [joueur, tiers] = await ethers.getSigners();
  const vrf = await ethers.deployContract("MockVrfCoordinator");
  const game = await ethers.deployContract("ProofOfLuck", [vrf, ethers.id("VRF Hardhat"), 1n]);
  await game.claimDaily();
  return { joueur, tiers, game, vrf };
}

describe("LUCK V2 — crédits non transférables", function () {
  it("interdit les sorties vers une autre adresse, le jeu et un contrat tiers, même après un gain", async function () {
    const { joueur, tiers, game, vrf } = await networkHelpers.loadFixture(fixture);
    expect(await game.GAME_VERSION()).to.equal(2n);
    const reserve = await game.balanceOf(game);
    const supply = await game.totalSupply();
    for (const montant of [100n, 3600n]) {
      for (const destination of [tiers.address, await vrf.getAddress(), await game.getAddress()]) {
        await expect(game.transfer.send(destination, 1n)).to.be.revertedWithCustomError(game, "NonTransferable");
        await expect(game.approve.send(destination, ethers.MaxUint256)).to.be.revertedWithCustomError(game, "NonTransferable");
        expect(await game.allowance(joueur, destination)).to.equal(0n);
        for (const caller of [joueur, tiers]) {
          await expect(game.connect(caller).transferFrom.send(joueur, destination, luck("1")))
            .to.be.revertedWithCustomError(game, "NonTransferable");
        }
      }
      expect(await game.balanceOf(joueur)).to.equal(luck(String(montant)));
      expect(await game.balanceOf(tiers)).to.equal(0n);
      expect(await game.balanceOf(vrf)).to.equal(0n);
      expect(await game.totalSupply()).to.equal(supply);
      if (montant === 100n) {
        await game.play(100);
        await vrf.fulfill(1n, 9999n);
      }
    }
    expect(await game.balanceOf(game)).to.equal(reserve - luck("3500"));
    await game.play(10);
    await vrf.fulfill(2n, 0n);
    expect(await game.balanceOf(joueur)).to.equal(luck("3594"));
  });

  it("refuse l’ETH dans le jeu, le faucet et les versements directs", async function () {
    const { joueur, game } = await networkHelpers.loadFixture(fixture);
    for (const data of ["0x", game.interface.encodeFunctionData("claimDaily"),
      game.interface.encodeFunctionData("play", [10])]) {
      await expect(joueur.sendTransaction({ to: game, value: 1n, data })).to.revert(ethers);
    }
    expect(await ethers.provider.getBalance(game)).to.equal(0n);
    expect(await game.lastGameId()).to.equal(0n);
  });

  it("isole les soldes de deux adresses ayant chacune obtenu des LUCK", async function () {
    const { joueur, tiers, game } = await networkHelpers.loadFixture(fixture);
    await game.connect(tiers).claimDaily();
    await expect(game.connect(tiers).transfer.send(joueur, luck("100")))
      .to.be.revertedWithCustomError(game, "NonTransferable");
    await expect(game.play(200)).to.be.revertedWithCustomError(game, "ERC20InsufficientBalance");
    expect(await game.pendingGames()).to.equal(0n);
    expect(await game.balanceOf(tiers)).to.equal(luck("100"));
    expect(await game.balanceOf(joueur)).to.equal(luck("100"));
  });
});
