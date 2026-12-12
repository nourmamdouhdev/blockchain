const { ethers } = require('hardhat');

async function main() {
  const signers = await ethers.getSigners();
  const relayer = signers[0];
  const signer = signers[1] || signers[0];
  const electionId = process.env.CHAIN_ELECTION_ID || ethers.id('demo-election');
  const Election = await ethers.getContractFactory('Election', relayer);
  const election = await Election.deploy(relayer.address, signer.address, electionId);
  await election.waitForDeployment();
  const address = await election.getAddress();
  console.log(
    JSON.stringify(
      {
        contractAddress: address,
        admin: relayer.address,
        tokenSigner: signer.address,
        electionId,
        network: (await ethers.provider.getNetwork()).name,
      },
      null,
      2,
    ),
  );
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
