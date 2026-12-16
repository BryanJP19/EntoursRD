import jwt from 'jsonwebtoken';
import { config } from '../config';

export interface AccessPayload {
  sub: string;
  role: string;
}

export function signAccessToken(payload: AccessPayload): string {
  return jwt.sign(payload, config.JWT_ACCESS_SECRET, {
    algorithm: 'HS256',
    expiresIn: `${config.ACCESS_TOKEN_TTL_MIN}m`,
    issuer: 'entoursrd',
  });
}

export function verifyAccessToken(token: string): AccessPayload | null {
  try {
    const decoded = jwt.verify(token, config.JWT_ACCESS_SECRET, { algorithms: ['HS256'], issuer: 'entoursrd' });
    if (typeof decoded === 'string' || typeof decoded.sub !== 'string') return null;
    return { sub: decoded.sub, role: String(decoded.role) };
  } catch {
    return null;
  }
}
