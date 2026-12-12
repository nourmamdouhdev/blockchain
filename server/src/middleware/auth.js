import { Router } from 'express';
import jwt from 'jsonwebtoken';
import { getConfig } from '../config.js';
import { HttpError } from '../lib/errors.js';

export function requireAuth(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : '';
  if (!token) return next(new HttpError(401, 'Authentication required.'));
  try {
    req.user = jwt.verify(token, getConfig().jwtSecret);
  } catch {
    return next(new HttpError(401, 'Authentication required.'));
  }
  return next();
}

export function requireAdmin(req, res, next) {
  if (req.user?.role !== 'admin') return next(new HttpError(403, 'Administrator only.'));
  return next();
}
