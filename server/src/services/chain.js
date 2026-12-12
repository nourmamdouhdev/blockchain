import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { Contract, ContractFactory, JsonRpcProvider, Wallet, getAddress } from 'ethers';
import { getConfig } from '../config.js';
import { signerAddress, tokenDigest } from '../lib/crypto.js';
import { verifyMessage, getBytes } from 'ethers';

const PHASES = ['Created', 'Registration', 'Voting', 'Closed', 'Tallied'];

const ABI = [
  'constructor(address admin, address tokenSigner_, bytes32 electionId_)',
  'function beginRegistration()',
  'function addCandidate(string name)',
  'function startVoting()',
  'function castVote(uint256 candidate, bytes32 tokenId, uint256 expiry, bytes signature)',
  'function endVoting()',
  'function publishResults()',
  'function getTally(uint256 candidate) view returns (uint256)',
  'function phase() view returns (uint8)',
  'function candidateCount() view returns (uint256)',
  'function candidateNames(uint256) view returns (string)',
  'event VoteCast(bytes32 indexed tokenId, uint256 candidate)',
  'event ElectionCreated(bytes32 indexed electionId, address admin, address tokenSigner)',
];

let sendQueue = Promise.resolve();

function enqueue(task) {
  const run = sendQueue.then(task, task);
  sendQueue = run.then(
    () => undefined,
    () => undefined,
  );
  return run;
}

function artifact() {
  const file = path.join(
    path.dirname(fileURLToPath(import.meta.url)),
    '..',
    '..',
    '..',
    'contracts',
    'artifacts',
    'contracts',
    'Election.sol',
    'Election.json',
  );
  if (!fs.existsSync(file)) {
    throw new Error('Compile the contract first: npm run compile --prefix contracts');
  }
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function reason(error) {
  const text = error?.reason || error?.shortMessage || error?.message || 'Transaction failed';
  const match = String(text).match(/"([^"]+)"/);
  return match ? match[1] : String(text).replace(/^execution reverted:?\s*/i, '');
}

class MockChain {
  constructor() {
    this.elections = new Map();
    this.block = 1;
    this.failNext = false;
  }

  async deployElection(electionId) {
    const address = getAddress(`0x${Buffer.from(electionId.slice(2), 'hex').subarray(0, 20).toString('hex')}`);
    this.elections.set(address.toLowerCase(), {
      electionId,
      phase: 'Created',
      candidates: [],
      used: new Set(),
      tally: [],
      events: [],
    });
    return { contractAddress: address, txHash: `0x${'a'.repeat(64)}` };
  }

  election(address) {
    const row = this.elections.get(String(address).toLowerCase());
    if (!row) throw new Error('Unknown contract');
    return row;
  }

  async addCandidate(address, name) {
    const row = this.election(address);
    if (PHASES.indexOf(row.phase) >= PHASES.indexOf('Voting')) throw new Error('Wrong phase');
    const index = row.candidates.length;
    row.candidates.push(name);
    row.tally.push(0);
    return { chainIndex: index, txHash: `0x${'b'.repeat(64)}` };
  }

  async setPhase(address, next) {
    const row = this.election(address);
    const order = ['Created', 'Registration', 'Voting', 'Closed', 'Tallied'];
    const expected = order[order.indexOf(next) - 1];
    if (row.phase !== expected) throw new Error('Wrong phase');
    if (next === 'Voting' && row.candidates.length < 2) throw new Error('At least two candidates');
    row.phase = next;
    return { txHash: `0x${'c'.repeat(64)}`, phase: next };
  }

  async getPhase(address) {
    return this.election(address).phase;
  }

  async castVote({ contractAddress, candidate, tokenId, expiry, signature }) {
    if (this.failNext) {
      this.failNext = false;
      throw new Error('RPC unavailable');
    }
    const row = this.election(contractAddress);
    if (row.phase !== 'Voting') throw new Error('Voting is not open');
    if (candidate >= row.candidates.length) throw new Error('Unknown candidate');
    if (row.used.has(tokenId)) throw new Error('Token already used');
    if (Number(expiry) < Math.floor(Date.now() / 1000)) throw new Error('Token expired');
    const digest = tokenDigest({
      contractAddress,
      electionId: row.electionId,
      tokenId,
      expiry,
    });
    const recovered = verifyMessage(getBytes(digest), signature);
    if (recovered.toLowerCase() !== signerAddress().toLowerCase()) throw new Error('Invalid token');
    row.used.add(tokenId);
    row.tally[candidate] += 1;
    row.events.push({ tokenId, candidate });
    this.block += 1;
    return { txHash: `0x${this.block.toString(16).padStart(64, '0')}`, blockNumber: this.block, status: 'confirmed' };
  }

  async getTallies(address) {
    const row = this.election(address);
    if (row.phase !== 'Closed' && row.phase !== 'Tallied') throw new Error('Results not available');
    return row.tally.slice();
  }

  async voteEventCounts(address) {
    const row = this.election(address);
    const counts = row.candidates.map(() => 0);
    for (const event of row.events) counts[event.candidate] += 1;
    return { total: row.events.length, counts };
  }
}

class RealChain {
  constructor() {
    const config = getConfig();
    this.provider = new JsonRpcProvider(config.rpcUrl);
    this.relayer = new Wallet(config.relayerKey, this.provider);
    this.confirmations = config.confirmations;
  }

  contract(address) {
    return new Contract(address, ABI, this.relayer);
  }

  async send(populate) {
    return enqueue(async () => {
      if (this.nextNonce === undefined) {
        this.nextNonce = await this.provider.getTransactionCount(this.relayer.address, 'latest');
      }
      const nonce = this.nextNonce;
      this.nextNonce += 1;
      try {
        const tx = await populate(nonce);
        const receipt = await tx.wait(this.confirmations);
        if (receipt.status !== 1) throw new Error('Transaction failed');
        return receipt;
      } catch (error) {
        this.nextNonce = await this.provider.getTransactionCount(this.relayer.address, 'latest');
        throw error;
      }
    });
  }

  async deployElection(electionId) {
    const compiled = artifact();
    const factory = new ContractFactory(compiled.abi, compiled.bytecode, this.relayer);
    const receipt = await this.send((nonce) =>
      factory
        .deploy(this.relayer.address, signerAddress(), electionId, { nonce })
        .then((contract) => contract.deploymentTransaction()),
    );
    return { contractAddress: receipt.contractAddress, txHash: receipt.hash };
  }

  async addCandidate(address, name) {
    const contract = this.contract(address);
    let before = 0;
    const receipt = await this.send(async (nonce) => {
      before = Number(await contract.candidateCount());
      return contract.addCandidate(name, { nonce });
    });
    return { chainIndex: before, txHash: receipt.hash };
  }

  async setPhase(address, next) {
    const contract = this.contract(address);
    const method = {
      Registration: 'beginRegistration',
      Voting: 'startVoting',
      Closed: 'endVoting',
      Tallied: 'publishResults',
    }[next];
    const receipt = await this.send((nonce) => contract[method]({ nonce }));
    return { txHash: receipt.hash, phase: next };
  }

  async getPhase(address) {
    const phase = await this.contract(address).phase();
    return PHASES[Number(phase)];
  }

  async castVote(input) {
    const config = getConfig();
    if (config.nodeEnv === 'test' && process.env.FAIL_NEXT_TX === '1') {
      process.env.FAIL_NEXT_TX = '0';
      throw new Error('RPC unavailable');
    }
    const contract = this.contract(input.contractAddress);
    const receipt = await this.send((nonce) =>
      contract.castVote(input.candidate, input.tokenId, input.expiry, input.signature, { nonce }),
    );
    return { txHash: receipt.hash, blockNumber: receipt.blockNumber, status: 'confirmed' };
  }

  async getTallies(address) {
    const contract = this.contract(address);
    const count = Number(await contract.candidateCount());
    const tallies = [];
    for (let i = 0; i < count; i += 1) tallies.push(Number(await contract.getTally(i)));
    return tallies;
  }

  async voteEventCounts(address) {
    const contract = this.contract(address);
    const events = await contract.queryFilter(contract.filters.VoteCast());
    const count = Number(await contract.candidateCount());
    const counts = Array.from({ length: count }, () => 0);
    for (const event of events) counts[Number(event.args.candidate)] += 1;
    return { total: events.length, counts };
  }
}

let chain;

export function getChain() {
  if (!chain) {
    chain = getConfig().chainMode === 'real' ? new RealChain() : new MockChain();
  }
  return chain;
}

export function resetChain() {
  chain = null;
  sendQueue = Promise.resolve();
}

export function failNextTransaction() {
  const current = getChain();
  if ('failNext' in current) current.failNext = true;
}

export function chainError(error) {
  return reason(error);
}
