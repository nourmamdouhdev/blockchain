import { Router } from 'express';
import { z } from 'zod';
import { asyncHandler, HttpError } from '../lib/errors.js';
import { login, registerUser, verifyOtp } from '../services/auth.js';

const nationalId = z.string().regex(/^\d{14}$/);
const password = z.string().min(8).max(72);

const registerSchema = z.object({
  nationalId,
  email: z.string().email().max(320),
  password,
  fullName: z.string().trim().min(3).max(200),
});

const loginSchema = z.object({ nationalId, password: z.string().min(1).max(72) });
const otpSchema = z.object({ nationalId, code: z.string().regex(/^\d{6}$/) });

function parse(schema, body) {
  const result = schema.safeParse(body);
  if (!result.success) throw new HttpError(400, 'Invalid input.');
  return result.data;
}

export const authRouter = Router();

authRouter.post(
  '/register',
  asyncHandler(async (req, res) => {
    const body = parse(registerSchema, req.body);
    await registerUser(body);
    res.status(201).json({ message: 'Account created.' });
  }),
);

authRouter.post(
  '/login',
  asyncHandler(async (req, res) => {
    res.json(await login(parse(loginSchema, req.body)));
  }),
);

authRouter.post(
  '/verify-otp',
  asyncHandler(async (req, res) => {
    res.json(await verifyOtp(parse(otpSchema, req.body)));
  }),
);
