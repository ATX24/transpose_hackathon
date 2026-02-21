const hre = require("hardhat");
const fs = require("fs");
const path = require("path");

async function main() {
  const [deployer] = await hre.ethers.getSigners();
  console.log("Deploying with account:", deployer.address);

  // Deploy EnergyToken with 1,000,000 initial supply
  const EnergyToken = await hre.ethers.getContractFactory("EnergyToken");
  const token = await EnergyToken.deploy(1_000_000);
  await token.waitForDeployment();
  const tokenAddr = await token.getAddress();
  console.log("EnergyToken deployed to:", tokenAddr);

  // Deploy EnergyMarket
  const EnergyMarket = await hre.ethers.getContractFactory("EnergyMarket");
  const market = await EnergyMarket.deploy(tokenAddr);
  await market.waitForDeployment();
  const marketAddr = await market.getAddress();
  console.log("EnergyMarket deployed to:", marketAddr);

  // Fund 20 test accounts with ENERGY tokens (accounts 1-20)
  const signers = await hre.ethers.getSigners();
  const fundAmount = hre.ethers.parseEther("10000"); // 10k tokens each
  for (let i = 1; i <= 20 && i < signers.length; i++) {
    await token.transfer(signers[i].address, fundAmount);
    // Each account approves the market contract to spend their tokens
    await token.connect(signers[i]).approve(marketAddr, hre.ethers.MaxUint256);
    console.log(`Funded & approved account ${i}: ${signers[i].address}`);
  }

  // Save deployment info for the Python backend
  const deployment = {
    token_address: tokenAddr,
    market_address: marketAddr,
    deployer: deployer.address,
    accounts: signers.slice(0, 21).map((s, i) => ({
      index: i,
      address: s.address,
    })),
  };

  const outPath = path.join(__dirname, "..", "..", "backend", "deployment.json");
  fs.writeFileSync(outPath, JSON.stringify(deployment, null, 2));
  console.log("\nDeployment info saved to backend/deployment.json");
}

main().catch((error) => {
  console.error(error);
  process.exitCode = 1;
});
