import express from 'express';
import cors from 'cors';
import helmet from 'helmet';
import rateLimit from 'express-rate-limit';
import { getConfig } from './config.js';
import { authRouter } from './routes/auth.js';
import { electionsRouter } from './routes/elections.js';
import { gatewayRouter } from './routes/gateway.js';

function errorHandler(err, req, res, next) {
  if (res.headersSent) return next(err);
  const status = err.status || 500;
  const message =
    status === 500 && getConfig().nodeEnv === 'production' ? 'Something went wrong.' : err.message || 'Something went wrong.';
  if (status >= 500) console.error(err.message);
  res.status(status).json({ error: message });
}

export function createApp() {
  const app = express();
  app.disable('x-powered-by');
  app.use(helmet());
  app.use(cors({ origin: true }));
  app.use(express.json({ limit: '100kb' }));

  const credentialLimiter = rateLimit({
    windowMs: 15 * 60 * 1000,
    max: process.env.NODE_ENV === 'test' ? 10000 : 30,
    standardHeaders: true,
    legacyHeaders: false,
  });

  app.get('/api/health', (req, res) => res.json({ ok: true }));
  app.use('/api/auth/login', credentialLimiter);
  app.use('/api/auth/verify-otp', credentialLimiter);
  app.use('/api/auth', authRouter);
  app.use('/api/elections', electionsRouter);
  app.use('/api/gateway', gatewayRouter);
  app.use(errorHandler);
  return app;
}
