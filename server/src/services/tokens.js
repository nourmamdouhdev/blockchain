import { query, withTransaction } from '../db.js';
import { getConfig } from '../config.js';
import { HttpError } from '../lib/errors.js';
import { asDate, newId, randomTokenId, signToken } from '../lib/crypto.js';

let failNextWrite = false;

export function failNextTokenWrite() {
  failNextWrite = true;
}

export async function issueToken(userId, electionId) {
  const config = getConfig();
  return withTransaction(async (q) => {
    const electionResult = await q(`SELECT * FROM elections WHERE election_id = $1 FOR UPDATE`, [electionId]);
    const election = electionResult.rows[0];
    if (!election) throw new HttpError(404, 'Election not found.');
    if (election.status !== 'Voting') throw new HttpError(409, 'Voting is not open.');
    const now = Date.now();
    if (now < asDate(election.start_time).getTime() || now > asDate(election.end_time).getTime()) {
      throw new HttpError(409, 'Voting is outside the election window.');
    }

    const eligibility = await q(
      `SELECT * FROM voter_eligibility WHERE election_id = $1 AND user_id = $2 FOR UPDATE`,
      [electionId, userId],
    );
    const row = eligibility.rows[0];
    if (!row || !row.approved) throw new HttpError(403, 'You are not on the approved voter list.');
    if (row.has_voted) throw new HttpError(409, 'A voting token was already issued for this election.');

    const tokenId = randomTokenId();
    const expiry = Math.floor(now / 1000) + config.tokenTtlSeconds;
    const signature = await signToken({
      contractAddress: election.contract_address,
      electionId: election.chain_election_id,
      tokenId,
      expiry,
    });

    if (failNextWrite) {
      failNextWrite = false;
      throw new Error('Database unavailable');
    }

    await q(
      `UPDATE voter_eligibility
       SET has_voted = true, token_issued_at = date_trunc('hour', now())
       WHERE id = $1`,
      [row.id],
    );

    return {
      tokenId,
      signature,
      expiry,
      contractAddress: election.contract_address,
    };
  });
}

export async function loadElectionByContract(contractAddress) {
  const result = await query(
    `SELECT election_id, status, start_time, end_time, contract_address FROM elections WHERE lower(contract_address) = lower($1)`,
    [contractAddress],
  );
  return result.rows[0] || null;
}

export { newId };
