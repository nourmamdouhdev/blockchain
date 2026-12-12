import { createHmac, randomBytes, randomInt, randomUUID } from 'node:crypto';
import bcrypt from 'bcryptjs';
import { getBytes, solidityPackedKeccak256, keccak256, toUtf8Bytes, Wallet } from 'ethers';
import { getConfig } from '../config.js';

export function newId() {
  return randomUUID();
}

export function hashNationalId(nationalId) {
  return createHmac('sha256', getConfig().nationalIdSalt).update(String(nationalId).trim()).digest('hex');
}

export function hashOtp(code) {
  return createHmac('sha256', getConfig().jwtSecret).update(String(code)).digest('hex');
}

export function generateOtp() {
  return String(randomInt(0, 1000000)).padStart(6, '0');
}

export async function hashPassword(password) {
  return bcrypt.hash(password, getConfig().bcryptRounds);
}

export async function verifyPassword(password, hash) {
  return bcrypt.compare(password, hash);
}

export function chainElectionId(electionUuid) {
  return keccak256(toUtf8Bytes(electionUuid));
}

export function randomTokenId() {
  return `0x${randomBytes(32).toString('hex')}`;
}

export function tokenDigest({ contractAddress, electionId, tokenId, expiry }) {
  return solidityPackedKeccak256(
    ['address', 'bytes32', 'bytes32', 'uint256'],
    [contractAddress, electionId, tokenId, BigInt(expiry)],
  );
}

export async function signToken(fields) {
  const wallet = new Wallet(getConfig().signerKey);
  return wallet.signMessage(getBytes(tokenDigest(fields)));
}

export function signerAddress() {
  return new Wallet(getConfig().signerKey).address;
}

export function asDate(value) {
  if (value instanceof Date) return value;
  return new Date(value);
}
