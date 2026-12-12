import nodemailer from 'nodemailer';
import { getConfig } from '../config.js';

export async function sendOtp(email, code) {
  const config = getConfig();
  if (!config.smtpHost) {
    if (config.nodeEnv === 'production') {
      throw new Error('SMTP is required in production.');
    }
    console.info(`Development OTP for ${email}: ${code}`);
    return { delivered: false, devOtp: code };
  }

  const transport = nodemailer.createTransport({
    host: config.smtpHost,
    port: config.smtpPort,
    secure: config.smtpPort === 465,
    auth: config.smtpUser ? { user: config.smtpUser, pass: config.smtpPass } : undefined,
  });
  await transport.sendMail({
    from: config.smtpFrom,
    to: email,
    subject: 'Your voting code',
    text: `Your one-time code is ${code}. It expires in ${config.otpTtlSeconds / 60} minutes.`,
  });
  return { delivered: true };
}
