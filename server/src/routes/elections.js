import { Router } from 'express';
import rateLimit from 'express-rate-limit';
import { z } from 'zod';
import { asyncHandler, HttpError } from '../lib/errors.js';
import { requireAdmin, requireAuth } from '../middleware/auth.js';
import {
  addCandidate,
  beginRegistration,
  createElection,
  endVoting,
  getElection,
  importVoters,
  listElections,
  publishResults,
  reconciliation,
  results,
  startVoting,
  turnout,
} from '../services/elections.js';
import { issueToken } from '../services/tokens.js';

const electionId = z.string().uuid();

function parse(schema, body) {
  const result = schema.safeParse(body);
  if (!result.success) throw new HttpError(400, 'Invalid input.');
  return result.data;
}

const tokenLimiter = rateLimit({
  windowMs: 15 * 60 * 1000,
  max: process.env.NODE_ENV === 'test' ? 10000 : 20,
  standardHeaders: true,
  legacyHeaders: false,
});

export const electionsRouter = Router();
electionsRouter.use(requireAuth);

electionsRouter.get(
  '/',
  asyncHandler(async (req, res) => {
    res.json(await listElections(req.user.sub));
  }),
);

electionsRouter.post(
  '/',
  requireAdmin,
  asyncHandler(async (req, res) => {
    const body = parse(
      z.object({
        title: z.string().trim().min(3).max(200),
        description: z.string().trim().max(5000).optional(),
        startTime: z.string().min(4),
        endTime: z.string().min(4),
      }),
      req.body,
    );
    res.status(201).json(await createElection(req.user.sub, body));
  }),
);

electionsRouter.get(
  '/:id',
  asyncHandler(async (req, res) => {
    res.json(await getElection(parse(electionId, req.params.id), req.user.sub));
  }),
);

electionsRouter.post(
  '/:id/candidates',
  requireAdmin,
  asyncHandler(async (req, res) => {
    const body = parse(
      z.object({
        name: z.string().trim().min(1).max(200),
        manifesto: z.string().trim().max(5000).optional(),
      }),
      req.body,
    );
    res.status(201).json(await addCandidate(req.user.sub, parse(electionId, req.params.id), body));
  }),
);

electionsRouter.post(
  '/:id/voters',
  requireAdmin,
  asyncHandler(async (req, res) => {
    const body = parse(
      z.object({ nationalIds: z.array(z.string().regex(/^\d{14}$/)).min(1).max(5000) }),
      req.body,
    );
    res.json(await importVoters(req.user.sub, parse(electionId, req.params.id), body.nationalIds));
  }),
);

electionsRouter.post(
  '/:id/registration',
  requireAdmin,
  asyncHandler(async (req, res) => {
    res.json(await beginRegistration(req.user.sub, parse(electionId, req.params.id)));
  }),
);

electionsRouter.post(
  '/:id/start',
  requireAdmin,
  asyncHandler(async (req, res) => {
    res.json(await startVoting(req.user.sub, parse(electionId, req.params.id)));
  }),
);

electionsRouter.post(
  '/:id/end',
  requireAdmin,
  asyncHandler(async (req, res) => {
    res.json(await endVoting(req.user.sub, parse(electionId, req.params.id)));
  }),
);

electionsRouter.post(
  '/:id/publish',
  requireAdmin,
  asyncHandler(async (req, res) => {
    res.json(await publishResults(req.user.sub, parse(electionId, req.params.id)));
  }),
);

electionsRouter.post(
  '/:id/token',
  tokenLimiter,
  asyncHandler(async (req, res) => {
    res.json(await issueToken(req.user.sub, parse(electionId, req.params.id)));
  }),
);

electionsRouter.get(
  '/:id/results',
  asyncHandler(async (req, res) => {
    res.json(await results(parse(electionId, req.params.id)));
  }),
);

electionsRouter.get(
  '/:id/turnout',
  requireAdmin,
  asyncHandler(async (req, res) => {
    res.json(await turnout(parse(electionId, req.params.id)));
  }),
);

electionsRouter.get(
  '/:id/reconciliation',
  requireAdmin,
  asyncHandler(async (req, res) => {
    res.json(await reconciliation(parse(electionId, req.params.id)));
  }),
);
