import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { asyncHandler, HttpError } from '../lib/errors.js';
import { asDate } from '../lib/crypto.js';
import { chainError, getChain } from '../services/chain.js';
import { loadElectionByContract } from '../services/tokens.js';

const voteLimiter = rateLimit({
  windowMs: 60 * 1000,
  max: process.env.NODE_ENV === 'test' ? 10000 : 30,
  standardHeaders: true,
  legacyHeaders: false,
});

const voteSchema = z.object({
  contractAddress: z.string().regex(/^0x[a-fA-F0-9]{40}$/),
  candidate: z.number().int().nonnegative(),
  tokenId: z.string().regex(/^0x[a-fA-F0-9]{64}$/),
  expiry: z.number().int().positive(),
  signature: z.string().regex(/^0x[a-fA-F0-9]+$/),
});

export const gatewayRouter = Router();

gatewayRouter.post(
  '/vote',
  voteLimiter,
  asyncHandler(async (req, res) => {
    const parsed = voteSchema.safeParse(req.body);
    if (!parsed.success) throw new HttpError(400, 'Invalid input.');
    const body = parsed.data;

    if (body.expiry < Math.floor(Date.now() / 1000)) {
      throw new HttpError(400, 'Token expired.');
    }

    const election = await loadElectionByContract(body.contractAddress);
    if (!election) throw new HttpError(404, 'Election not found.');
    if (election.status !== 'Voting') throw new HttpError(409, 'Voting is not open.');
    const now = Date.now();
    if (now < asDate(election.start_time).getTime() || now > asDate(election.end_time).getTime()) {
      throw new HttpError(409, 'Voting is outside the election window.');
    }

    try {
      const receipt = await getChain().castVote(body);
      res.json({
        txHash: receipt.txHash,
        blockNumber: receipt.blockNumber,
        status: receipt.status,
      });
    } catch (error) {
      throw new HttpError(400, chainError(error));
    }
  }),
);
