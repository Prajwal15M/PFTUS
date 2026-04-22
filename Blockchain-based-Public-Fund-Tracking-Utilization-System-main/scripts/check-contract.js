const { ethers } = require("hardhat");

async function main() {
  const address = "0x9fE46736679d2D9a65F0992F2272dE9f3c7fa6e0";
  const code = await ethers.provider.getCode(address);
  console.log(`Checking address: ${address}`);
  console.log(`Code length: ${code.length}`);
  
  if (code.length > 2) {
    console.log("✅ Contract found!");
  } else {
    console.log("❌ No contract at this address.");
  }
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
