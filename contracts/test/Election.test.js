const { loadFixture, mine } = require('@nomicfoundation/hardhat-network-helpers');
const { expect } = require('chai');
const { ethers } = require('hardhat');
const fs = require('fs');
const path = require('path');

async function signToken(signer, contractAddress, electionId, tokenId, expiry) {
  const digest = ethers.solidityPackedKeccak256(
    ['address', 'bytes32', 'bytes32', 'uint256'],
    [contractAddress, electionId, tokenId, expiry],
  );
  return signer.signMessage(ethers.getBytes(digest));
}

async function deployFixture() {
  const [admin, signer, stranger] = await ethers.getSigners();
  const electionId = ethers.id('election-1');
  const Election = await ethers.getContractFactory('Election');
  const election = await Election.deploy(admin.address, signer.address, electionId);
  await election.waitForDeployment();
  return { election, admin, signer, stranger, electionId };
}

async function openVotingFixture() {
  const base = await deployFixture();
  await base.election.addCandidate('Amina');
  await base.election.addCandidate('Youssef');
  await base.election.beginRegistration();
  await base.election.startVoting();
  return base;
}

describe('Election', function () {
  it('T1 records a valid vote, increments the tally, and emits VoteCast', async function () {
    const { election, signer, electionId } = await loadFixture(openVotingFixture);
    const tokenId = ethers.hexlify(ethers.randomBytes(32));
    const expiry = (await ethers.provider.getBlock('latest')).timestamp + 600;
    const signature = await signToken(signer, await election.getAddress(), electionId, tokenId, expiry);

    const tx = await election.castVote(0, tokenId, expiry, signature);
    const receipt = await tx.wait();
    await expect(tx).to.emit(election, 'VoteCast').withArgs(tokenId, 0n);

    await election.endVoting();
    expect(await election.getTally(0)).to.equal(1n);
    expect(await election.getTally(1)).to.equal(0n);

    const gasPath = path.join(__dirname, '..', 'measurements.json');
    fs.writeFileSync(
      gasPath,
      JSON.stringify(
        {
          network: 'hardhat',
          castVoteGasUsed: receipt.gasUsed.toString(),
          recordedAt: new Date().toISOString(),
        },
        null,
        2,
      ),
    );
  });

  it('T2 rejects a second submission of the same token', async function () {
    const { election, signer, electionId } = await loadFixture(openVotingFixture);
    const tokenId = ethers.hexlify(ethers.randomBytes(32));
    const expiry = (await ethers.provider.getBlock('latest')).timestamp + 600;
    const signature = await signToken(signer, await election.getAddress(), electionId, tokenId, expiry);
    await election.castVote(1, tokenId, expiry, signature);
    await expect(election.castVote(0, tokenId, expiry, signature)).to.be.revertedWith('Token already used');
  });

  it('T3 rejects a forged token', async function () {
    const { election, stranger, electionId } = await loadFixture(openVotingFixture);
    const tokenId = ethers.hexlify(ethers.randomBytes(32));
    const expiry = (await ethers.provider.getBlock('latest')).timestamp + 600;
    const signature = await signToken(stranger, await election.getAddress(), electionId, tokenId, expiry);
    await expect(election.castVote(0, tokenId, expiry, signature)).to.be.revertedWith('Invalid token');
  });

  it('T4 rejects votes before voting starts and after it ends', async function () {
    const { election, signer, electionId } = await loadFixture(deployFixture);
    const tokenId = ethers.hexlify(ethers.randomBytes(32));
    const expiry = (await ethers.provider.getBlock('latest')).timestamp + 600;
    await election.addCandidate('Amina');
    await election.addCandidate('Youssef');
    const signature = await signToken(signer, await election.getAddress(), electionId, tokenId, expiry);
    await expect(election.castVote(0, tokenId, expiry, signature)).to.be.revertedWith('Voting is not open');
    await election.beginRegistration();
    await election.startVoting();
    await election.endVoting();
    await expect(election.castVote(0, tokenId, expiry, signature)).to.be.revertedWith('Voting is not open');
  });

  it('T5 lets only the administrator change the phase', async function () {
    const { election, stranger } = await loadFixture(deployFixture);
    await expect(election.connect(stranger).beginRegistration()).to.be.revertedWithCustomError(
      election,
      'OwnableUnauthorizedAccount',
    );
    await election.beginRegistration();
    await election.addCandidate('Amina');
    await election.addCandidate('Youssef');
    await expect(election.connect(stranger).startVoting()).to.be.revertedWithCustomError(
      election,
      'OwnableUnauthorizedAccount',
    );
    await election.startVoting();
    await expect(election.connect(stranger).endVoting()).to.be.revertedWithCustomError(
      election,
      'OwnableUnauthorizedAccount',
    );
  });

  it('T11 rejects an expired token', async function () {
    const { election, signer, electionId } = await loadFixture(openVotingFixture);
    const latest = await ethers.provider.getBlock('latest');
    const expiry = latest.timestamp + 10;
    const tokenId = ethers.hexlify(ethers.randomBytes(32));
    const signature = await signToken(signer, await election.getAddress(), electionId, tokenId, expiry);
    await mine(2, { interval: 30 });
    await expect(election.castVote(0, tokenId, expiry, signature)).to.be.revertedWith('Token expired');
  });

  it('T12 rejects a token signed for another election', async function () {
    const { election, signer } = await loadFixture(openVotingFixture);
    const tokenId = ethers.hexlify(ethers.randomBytes(32));
    const expiry = (await ethers.provider.getBlock('latest')).timestamp + 600;
    const signature = await signToken(signer, await election.getAddress(), ethers.id('other-election'), tokenId, expiry);
    await expect(election.castVote(0, tokenId, expiry, signature)).to.be.revertedWith('Invalid token');
  });

  it('T13 counts exactly one vote when the same token is submitted more than once', async function () {
    const { election, signer, electionId } = await loadFixture(openVotingFixture);
    const tokenId = ethers.hexlify(ethers.randomBytes(32));
    const expiry = (await ethers.provider.getBlock('latest')).timestamp + 600;
    const signature = await signToken(signer, await election.getAddress(), electionId, tokenId, expiry);
    await election.castVote(0, tokenId, expiry, signature);
    await expect(election.castVote(0, tokenId, expiry, signature)).to.be.revertedWith('Token already used');
    await expect(election.castVote(1, tokenId, expiry, signature)).to.be.revertedWith('Token already used');
    await election.endVoting();
    expect(await election.getTally(0)).to.equal(1n);
    expect(await election.getTally(1)).to.equal(0n);
  });

  it('T19 matches the published tally to VoteCast events per candidate', async function () {
    const { election, signer, electionId } = await loadFixture(openVotingFixture);
    const address = await election.getAddress();
    const expiry = (await ethers.provider.getBlock('latest')).timestamp + 600;
    for (const candidate of [0, 0, 1]) {
      const tokenId = ethers.hexlify(ethers.randomBytes(32));
      const signature = await signToken(signer, address, electionId, tokenId, expiry);
      await election.castVote(candidate, tokenId, expiry, signature);
    }
    await election.endVoting();
    await election.publishResults();
    const events = await election.queryFilter(election.filters.VoteCast());
    const counts = [0n, 0n];
    for (const event of events) counts[Number(event.args.candidate)] += 1n;
    expect(await election.getTally(0)).to.equal(counts[0]);
    expect(await election.getTally(1)).to.equal(counts[1]);
    expect(await election.phase()).to.equal(4n);
  });

  it('hides the official getter until the election is closed', async function () {
    const { election } = await loadFixture(openVotingFixture);
    await expect(election.getTally(0)).to.be.revertedWith('Results not available');
  });

  it('requires two candidates and a non-empty name', async function () {
    const { election } = await loadFixture(deployFixture);
    await expect(election.addCandidate('')).to.be.revertedWith('Name empty');
    await election.beginRegistration();
    await expect(election.startVoting()).to.be.revertedWith('At least two candidates');
  });
});
