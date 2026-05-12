const { expect } = require("chai");
const { ethers } = require("hardhat");

describe("TokenDistributor", function () {
  let token, distributor;
  let deployer, admin, user1, user2;

  const TOKENS_PER_BNB = ethers.parseEther("1000");     // 1000 tokens per BNB
  const CLAIM_AMOUNT = ethers.parseEther("100");         // 100 tokens per claim
  const CLAIM_FEE = ethers.parseEther("0.001");          // 0.001 BNB fee
  const CLAIM_COOLDOWN = 3600;                           // 1 hour
  const INITIAL_SUPPLY = ethers.parseEther("1000000");   // 1M tokens

  beforeEach(async function () {
    [deployer, admin, user1, user2] = await ethers.getSigners();

    // Deploy a mock ERC20 token
    const MockToken = await ethers.getContractFactory("MockBEP20");
    token = await MockToken.deploy("TestToken", "TT", INITIAL_SUPPLY);
    await token.waitForDeployment();

    // Deploy distributor
    const TokenDistributor = await ethers.getContractFactory("TokenDistributor");
    distributor = await TokenDistributor.deploy(
      await token.getAddress(),
      admin.address,
      TOKENS_PER_BNB,
      CLAIM_AMOUNT,
      CLAIM_FEE,
      CLAIM_COOLDOWN
    );
    await distributor.waitForDeployment();

    // Fund the distributor with tokens
    await token.transfer(await distributor.getAddress(), ethers.parseEther("500000"));
  });

  describe("Deployment", function () {
    it("sets immutable values correctly", async function () {
      expect(await distributor.token()).to.equal(await token.getAddress());
      expect(await distributor.adminWallet()).to.equal(admin.address);
      expect(await distributor.tokensPerBNB()).to.equal(TOKENS_PER_BNB);
      expect(await distributor.claimAmount()).to.equal(CLAIM_AMOUNT);
      expect(await distributor.claimFee()).to.equal(CLAIM_FEE);
      expect(await distributor.claimCooldown()).to.equal(CLAIM_COOLDOWN);
    });

    it("rejects zero token address", async function () {
      const F = await ethers.getContractFactory("TokenDistributor");
      await expect(
        F.deploy(ethers.ZeroAddress, admin.address, TOKENS_PER_BNB, CLAIM_AMOUNT, CLAIM_FEE, CLAIM_COOLDOWN)
      ).to.be.revertedWith("Invalid token address");
    });

    it("rejects zero admin wallet", async function () {
      const F = await ethers.getContractFactory("TokenDistributor");
      await expect(
        F.deploy(await token.getAddress(), ethers.ZeroAddress, TOKENS_PER_BNB, CLAIM_AMOUNT, CLAIM_FEE, CLAIM_COOLDOWN)
      ).to.be.revertedWith("Invalid admin wallet");
    });
  });

  describe("Option 1 — Buy Tokens with BNB", function () {
    it("sends tokens for BNB via buyTokens()", async function () {
      const bnbAmount = ethers.parseEther("1");
      const expectedTokens = ethers.parseEther("1000");

      await expect(
        distributor.connect(user1).buyTokens({ value: bnbAmount })
      ).to.changeTokenBalance(token, user1, expectedTokens);
    });

    it("forwards BNB to admin wallet", async function () {
      const bnbAmount = ethers.parseEther("1");

      await expect(
        distributor.connect(user1).buyTokens({ value: bnbAmount })
      ).to.changeEtherBalance(admin, bnbAmount);
    });

    it("works when sending BNB directly (receive)", async function () {
      const bnbAmount = ethers.parseEther("0.5");
      const expectedTokens = ethers.parseEther("500");

      await expect(
        user1.sendTransaction({
          to: await distributor.getAddress(),
          value: bnbAmount,
        })
      ).to.changeTokenBalance(token, user1, expectedTokens);
    });

    it("reverts with zero BNB", async function () {
      await expect(
        distributor.connect(user1).buyTokens({ value: 0 })
      ).to.be.revertedWith("Send BNB to buy tokens");
    });

    it("reverts when contract has insufficient tokens", async function () {
      const hugeAmount = ethers.parseEther("1000"); // would need 1M tokens
      await expect(
        distributor.connect(user1).buyTokens({ value: hugeAmount })
      ).to.be.revertedWith("Insufficient token balance");
    });

    it("emits TokensPurchased event", async function () {
      const bnbAmount = ethers.parseEther("1");
      const expectedTokens = ethers.parseEther("1000");

      await expect(
        distributor.connect(user1).buyTokens({ value: bnbAmount })
      )
        .to.emit(distributor, "TokensPurchased")
        .withArgs(user1.address, bnbAmount, expectedTokens);
    });
  });

  describe("Option 2 — Claim Tokens with Fee", function () {
    it("sends fixed token amount on claim", async function () {
      await expect(
        distributor.connect(user1).claimTokens({ value: CLAIM_FEE })
      ).to.changeTokenBalance(token, user1, CLAIM_AMOUNT);
    });

    it("sends fee to admin wallet", async function () {
      await expect(
        distributor.connect(user1).claimTokens({ value: CLAIM_FEE })
      ).to.changeEtherBalance(admin, CLAIM_FEE);
    });

    it("refunds excess BNB", async function () {
      const excess = ethers.parseEther("0.005");
      const sent = CLAIM_FEE + excess;

      // User should only lose the claim fee (net change = -CLAIM_FEE minus gas)
      // We check admin gets exactly CLAIM_FEE
      await expect(
        distributor.connect(user1).claimTokens({ value: sent })
      ).to.changeEtherBalance(admin, CLAIM_FEE);
    });

    it("reverts with insufficient fee", async function () {
      await expect(
        distributor.connect(user1).claimTokens({ value: 0 })
      ).to.be.revertedWith("Insufficient fee");
    });

    it("reverts during cooldown", async function () {
      await distributor.connect(user1).claimTokens({ value: CLAIM_FEE });

      await expect(
        distributor.connect(user1).claimTokens({ value: CLAIM_FEE })
      ).to.be.revertedWith("Cooldown active");
    });

    it("allows claim after cooldown", async function () {
      await distributor.connect(user1).claimTokens({ value: CLAIM_FEE });

      // Fast-forward time
      await ethers.provider.send("evm_increaseTime", [CLAIM_COOLDOWN]);
      await ethers.provider.send("evm_mine");

      await expect(
        distributor.connect(user1).claimTokens({ value: CLAIM_FEE })
      ).to.changeTokenBalance(token, user1, CLAIM_AMOUNT);
    });

    it("emits TokensClaimed event", async function () {
      await expect(
        distributor.connect(user1).claimTokens({ value: CLAIM_FEE })
      )
        .to.emit(distributor, "TokensClaimed")
        .withArgs(user1.address, CLAIM_AMOUNT, CLAIM_FEE);
    });
  });

  describe("View Functions", function () {
    it("getContractTokenBalance returns correct balance", async function () {
      expect(await distributor.getContractTokenBalance()).to.equal(
        ethers.parseEther("500000")
      );
    });

    it("canClaim returns true initially", async function () {
      expect(await distributor.canClaim(user1.address)).to.be.true;
    });

    it("canClaim returns false during cooldown", async function () {
      await distributor.connect(user1).claimTokens({ value: CLAIM_FEE });
      expect(await distributor.canClaim(user1.address)).to.be.false;
    });

    it("secondsUntilNextClaim returns 0 initially", async function () {
      expect(await distributor.secondsUntilNextClaim(user1.address)).to.equal(0);
    });
  });
});
