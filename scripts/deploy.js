const hre = require("hardhat");
require("dotenv").config();

async function main() {
  const tokenAddress = process.env.TOKEN_ADDRESS;
  const adminWallet = process.env.ADMIN_WALLET;
  const tokensPerBNB = process.env.TOKENS_PER_BNB;
  const claimAmount = process.env.CLAIM_AMOUNT;
  const claimFee = process.env.CLAIM_FEE;
  const claimCooldown = process.env.CLAIM_COOLDOWN;

  // Validate
  if (!tokenAddress || tokenAddress === "0xYourTokenAddressHere") {
    throw new Error("Set TOKEN_ADDRESS in .env");
  }
  if (!adminWallet || adminWallet === "0xYourAdminWalletHere") {
    throw new Error("Set ADMIN_WALLET in .env");
  }

  console.log("─── Deploying TokenDistributor ───");
  console.log("Token:         ", tokenAddress);
  console.log("Admin Wallet:  ", adminWallet);
  console.log("Tokens/BNB:    ", tokensPerBNB);
  console.log("Claim Amount:  ", claimAmount);
  console.log("Claim Fee:     ", claimFee, "wei");
  console.log("Claim Cooldown:", claimCooldown, "seconds");
  console.log("");

  const TokenDistributor = await hre.ethers.getContractFactory("TokenDistributor");
  const distributor = await TokenDistributor.deploy(
    tokenAddress,
    adminWallet,
    tokensPerBNB,
    claimAmount,
    claimFee,
    claimCooldown
  );

  await distributor.waitForDeployment();
  const address = await distributor.getAddress();

  console.log("✅ TokenDistributor deployed to:", address);
  console.log("");
  console.log("─── Next Steps ───");
  console.log("1. Transfer tokens to the contract:");
  console.log(`   Send your BEP-20 tokens to ${address}`);
  console.log("2. Verify on BscScan:");
  console.log(`   npx hardhat verify --network ${hre.network.name} ${address} ${tokenAddress} ${adminWallet} ${tokensPerBNB} ${claimAmount} ${claimFee} ${claimCooldown}`);
  console.log("3. Update frontend/config.js with the contract address.");
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
