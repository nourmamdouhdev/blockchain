import { query } from '../db.js';
import { HttpError } from '../lib/errors.js';
import { audit } from '../lib/audit.js';
import { chainElectionId, hashNationalId, newId } from '../lib/crypto.js';
import { chainError, getChain } from './chain.js';

function mapCandidate(row, votes) {
  return {
    candidateId: row.candidate_id,
    name: row.name,
    manifesto: row.manifesto,
    chainIndex: row.chain_index,
    ...(votes ? { votes: votes[row.chain_index] ?? 0 } : {}),
  };
}

async function candidatesOf(electionId) {
  const result = await query(
    `SELECT * FROM candidates WHERE election_id = $1 ORDER BY chain_index`,
    [electionId],
  );
  return result.rows;
}

export async function presentElection(row, { votes = null, viewerId = null } = {}) {
  const candidates = await candidatesOf(row.election_id);
  let eligibility = null;
  if (viewerId) {
    const found = await query(
      `SELECT approved, has_voted FROM voter_eligibility WHERE election_id = $1 AND user_id = $2`,
      [row.election_id, viewerId],
    );
    eligibility = found.rows[0] || null;
  }
  return {
    electionId: row.election_id,
    title: row.title,
    description: row.description,
    startTime: row.start_time,
    endTime: row.end_time,
    status: row.status,
    contractAddress: row.contract_address,
    voterListLocked: row.voter_list_locked,
    candidates: candidates.map((candidate) => mapCandidate(candidate, votes)),
    ...(viewerId
      ? { eligible: Boolean(eligibility?.approved), tokenIssued: Boolean(eligibility?.has_voted) }
      : {}),
  };
}

async function requireElection(electionId) {
  const result = await query(`SELECT * FROM elections WHERE election_id = $1`, [electionId]);
  if (!result.rows[0]) throw new HttpError(404, 'Election not found.');
  return result.rows[0];
}

export async function createElection(actorId, input) {
  const start = new Date(input.startTime);
  const end = new Date(input.endTime);
  if (!(start < end)) throw new HttpError(400, 'The voting window is invalid.');

  const electionId = newId();
  const chainId = chainElectionId(electionId);
  let deployed;
  try {
    deployed = await getChain().deployElection(chainId);
  } catch (error) {
    throw new HttpError(502, chainError(error));
  }

  await query(
    `INSERT INTO elections
      (election_id, title, description, start_time, end_time, status, contract_address, chain_election_id, created_by)
     VALUES ($1, $2, $3, $4, $5, 'Created', $6, $7, $8)`,
    [electionId, input.title, input.description || '', start, end, deployed.contractAddress, chainId, actorId],
  );
  await audit(actorId, 'election_created', deployed.txHash);
  return presentElection(await requireElection(electionId));
}

export async function listElections(viewerId) {
  const result = await query(`SELECT * FROM elections ORDER BY created_at DESC`);
  return Promise.all(result.rows.map((row) => presentElection(row, { viewerId })));
}

export async function getElection(electionId, viewerId) {
  return presentElection(await requireElection(electionId), { viewerId });
}

export async function addCandidate(actorId, electionId, input) {
  const election = await requireElection(electionId);
  if (!['Created', 'Registration'].includes(election.status)) {
    throw new HttpError(409, 'Candidates cannot be added after voting starts.');
  }
  let added;
  try {
    added = await getChain().addCandidate(election.contract_address, input.name);
  } catch (error) {
    throw new HttpError(502, chainError(error));
  }
  await query(
    `INSERT INTO candidates (candidate_id, election_id, name, manifesto, chain_index) VALUES ($1, $2, $3, $4, $5)`,
    [newId(), electionId, input.name, input.manifesto || '', added.chainIndex],
  );
  await audit(actorId, 'candidate_added', added.txHash);
  return getElection(electionId);
}

export async function importVoters(actorId, electionId, nationalIds) {
  const election = await requireElection(electionId);
  if (election.voter_list_locked || ['Voting', 'Closed', 'Tallied'].includes(election.status)) {
    throw new HttpError(409, 'The voter list is locked.');
  }
  const unique = [...new Set(nationalIds.map((value) => String(value).trim()).filter(Boolean))];
  for (const nationalId of unique) {
    const hash = hashNationalId(nationalId);
    const user = await query(`SELECT user_id FROM users WHERE national_id_hash = $1`, [hash]);
    await query(
      `INSERT INTO voter_eligibility (id, user_id, election_id, national_id_hash, approved)
       VALUES ($1, $2, $3, $4, true)
       ON CONFLICT (election_id, national_id_hash)
       DO UPDATE SET approved = true, user_id = COALESCE(voter_eligibility.user_id, EXCLUDED.user_id)`,
      [newId(), user.rows[0]?.user_id ?? null, electionId, hash],
    );
  }
  await audit(actorId, 'voter_list_imported');
  return { imported: unique.length };
}

async function changePhase(actorId, electionId, next) {
  const election = await requireElection(electionId);
  if (next === 'Voting') {
    const count = await query(`SELECT count(*)::int AS count FROM candidates WHERE election_id = $1`, [electionId]);
    if (Number(count.rows[0].count) < 2) throw new HttpError(409, 'At least two candidates are required.');
  }
  let result;
  try {
    result = await getChain().setPhase(election.contract_address, next);
  } catch (error) {
    throw new HttpError(502, chainError(error));
  }
  if (next === 'Voting') {
    await query(`UPDATE elections SET status = $1, voter_list_locked = true WHERE election_id = $2`, [next, electionId]);
  } else {
    await query(`UPDATE elections SET status = $1 WHERE election_id = $2`, [next, electionId]);
  }
  await audit(actorId, 'phase_changed', result.txHash);
  return getElection(electionId);
}

export function beginRegistration(actorId, electionId) {
  return changePhase(actorId, electionId, 'Registration');
}

export function startVoting(actorId, electionId) {
  return changePhase(actorId, electionId, 'Voting');
}

export function endVoting(actorId, electionId) {
  return changePhase(actorId, electionId, 'Closed');
}

export function publishResults(actorId, electionId) {
  return changePhase(actorId, electionId, 'Tallied');
}

export async function results(electionId) {
  const election = await requireElection(electionId);
  if (!['Closed', 'Tallied'].includes(election.status)) {
    throw new HttpError(403, 'Results are not available until voting is closed.');
  }
  let tallies;
  try {
    tallies = await getChain().getTallies(election.contract_address);
  } catch (error) {
    throw new HttpError(502, chainError(error));
  }
  return presentElection(election, { votes: tallies });
}

export async function turnout(electionId) {
  await requireElection(electionId);
  const result = await query(
    `SELECT
       CAST(count(*) FILTER (WHERE approved) AS int) AS approved,
       CAST(count(*) FILTER (WHERE has_voted) AS int) AS tokens_issued
     FROM voter_eligibility WHERE election_id = $1`,
    [electionId],
  );
  return {
    approved: result.rows[0].approved,
    tokensIssued: result.rows[0].tokens_issued,
  };
}

export async function reconciliation(electionId) {
  const election = await requireElection(electionId);
  const counts = await turnout(electionId);
  let chainCounts = { total: 0, counts: [] };
  try {
    chainCounts = await getChain().voteEventCounts(election.contract_address);
  } catch (error) {
    throw new HttpError(502, chainError(error));
  }
  return {
    approvedVoters: counts.approved,
    tokensIssued: counts.tokensIssued,
    votesRecorded: chainCounts.total,
    votesByCandidate: chainCounts.counts,
  };
}
