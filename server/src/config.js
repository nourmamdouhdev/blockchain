import path from 'node:path';
import { fileURLToPath } from 'node:url';

const serverRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

export function getConfig() {
  const configuredDir = process.env.PGLITE_DATA_DIR || '.pglite';
  return {
    nodeEnv: process.env.NODE_ENV || 'development',
    port: Number(process.env.PORT || 4000),
    databaseUrl: process.env.DATABASE_URL || '',
    pgliteDir: path.resolve(serverRoot, configuredDir),
    jwtSecret: process.env.JWT_SECRET || 'dev-only-jwt-secret',
    nationalIdSalt: process.env.NATIONAL_ID_SALT || 'dev-only-national-id-salt',
    otpTtlSeconds: Number(process.env.OTP_TTL_SECONDS || 300),
    otpMaxAttempts: Number(process.env.OTP_MAX_ATTEMPTS || 5),
    lockoutMinutes: Number(process.env.LOCKOUT_MINUTES || 15),
    tokenTtlSeconds: Number(process.env.TOKEN_TTL_SECONDS || 900),
    confirmations: Number(process.env.CONFIRMATIONS || 1),
    bcryptRounds: Number(process.env.BCRYPT_ROUNDS || 10),
    chainMode: process.env.CHAIN_MODE || (process.env.RPC_URL ? 'real' : 'mock'),
    rpcUrl: process.env.RPC_URL || 'http://127.0.0.1:8545',
    relayerKey: process.env.RELAYER_PRIVATE_KEY || '',
    signerKey: process.env.TOKEN_SIGNER_PRIVATE_KEY || '',
    adminEmail: process.env.ADMIN_EMAIL || '',
    adminPassword: process.env.ADMIN_PASSWORD || '',
    adminNationalId: process.env.ADMIN_NATIONAL_ID || '',
    adminName: process.env.ADMIN_NAME || 'Election Admin',
    smtpHost: process.env.SMTP_HOST || '',
    smtpPort: Number(process.env.SMTP_PORT || 587),
    smtpUser: process.env.SMTP_USER || '',
    smtpPass: process.env.SMTP_PASS || '',
    smtpFrom: process.env.SMTP_FROM || 'voting@localhost',
  };
}
