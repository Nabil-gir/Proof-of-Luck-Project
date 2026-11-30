import { expect } from "chai";
import { network } from "hardhat";

const { ethers, networkHelpers } = await network.create();
const luck = ethers.parseEther;

async function deployToken() {
  const [reserveHolder, alice, bob] = await ethers.getSigners();
  const token = await ethers.deployContract("LuckyToken", [reserveHolder.address]);
  return { token, reserveHolder, alice, bob };
}

describe("LuckyToken", function () {
  it("crée uniquement la réserve initiale et publie le plafond absolu", async function () {
    const { token, reserveHolder } = await networkHelpers.loadFixture(deployToken);
    expect(await token.decimals()).to.equal(18);
    expect(await token.symbol()).to.equal("LUCK");
    expect(await token.totalSupply()).to.equal(luck("100000000"));
    expect(await token.balanceOf(reserveHolder)).to.equal(luck("100000000"));
    expect(await token.cap()).to.equal(luck("110000000"));
    expect(token.interface.hasFunction("mint")).to.equal(false);
    expect(token.interface.hasFunction("burn")).to.equal(false);
  });

  it("applique une fenêtre glissante de 24 h par adresse", async function () {
    const { token, alice, bob } = await networkHelpers.loadFixture(deployToken);
    await expect(token.connect(alice).claimDaily()).to.emit(token, "DailyClaimed");
    const next = await token.nextClaimAt(alice);
    await token.connect(bob).claimDaily();
    expect(await token.balanceOf(alice)).to.equal(luck("100"));
    expect(await token.balanceOf(bob)).to.equal(luck("100"));
    await networkHelpers.time.setNextBlockTimestamp(next - 1n);
    await expect(token.connect(alice).claimDaily())
      .to.be.revertedWithCustomError(token, "ClaimTooEarly").withArgs(next);
    await networkHelpers.time.setNextBlockTimestamp(next);
    await token.connect(alice).claimDaily();
    expect(await token.balanceOf(alice)).to.equal(luck("200"));
    expect(await token.nextClaimAt(alice)).to.equal(next + 86_400n);
  });

  it("refuse une réclamation au-delà du plafond sans démarrer le délai", async function () {
    const [holder, alice, bob] = await ethers.getSigners();
    const token = await ethers.deployContract("AlmostFullLuckyToken", [holder]);
    await token.connect(alice).claimDaily();
    expect(await token.totalSupply()).to.equal(await token.cap());
    await expect(token.connect(bob).claimDaily()).to.be.revertedWithCustomError(token, "FaucetExhausted");
    expect(await token.nextClaimAt(bob)).to.equal(0n);
    expect(await token.balanceOf(bob)).to.equal(0n);
  });
});
