import { expect } from "chai";
import { network } from "hardhat";

const { ethers, networkHelpers } = await network.create();
const luck = ethers.parseEther;

describe("ProofOfLuck — réentrance", function () {
  it("bloque un appel imbriqué à play et règle uniquement la mise initiale", async function () {
    const [, joueur] = await ethers.getSigners();
    const vrf = await ethers.deployContract("ReentrantVrfMock");
    const game = await ethers.deployContract("ProofOfLuck", [vrf, ethers.id("VRF Hardhat"), 1n]);
    const reserve = await game.balanceOf(game);

    await game.connect(joueur).claimDaily();
    // Le simulateur peut payer sa mise. Le refus doit provenir du verrou.
    const address = await vrf.getAddress();
    await networkHelpers.setBalance(address, ethers.parseEther("1"));
    const coordinator = await ethers.getImpersonatedSigner(address);
    await game.connect(coordinator).claimDaily();
    const refus = game.interface.encodeErrorResult("ReentrancyGuardReentrantCall", []);
    await expect(game.connect(joueur).play(10))
      .to.emit(vrf, "NestedPlayRejected").withArgs(refus)
      .and.to.emit(game, "GameRequested").withArgs(1n, joueur.address, 1n, 10n);

    expect(await game.balanceOf(joueur)).to.equal(luck("90"));
    expect(await game.balanceOf(vrf)).to.equal(luck("100"));
    expect(await game.balanceOf(game)).to.equal(reserve + luck("10"));
    expect(await game.lastGameOf(vrf)).to.equal(0n);
    expect(await game.lastGameId()).to.equal(1n);
    expect(await game.pendingGames()).to.equal(1n);
    expect(await game.reservedMaxPayouts()).to.equal(luck("360"));

    await vrf.fulfill(1n, 4000n);
    expect(await game.balanceOf(joueur)).to.equal(luck("97"));
    expect(await game.balanceOf(game)).to.equal(reserve + luck("3"));
    expect(await game.pendingGames()).to.equal(0n);
    expect(await game.reservedMaxPayouts()).to.equal(0n);
  });
});
