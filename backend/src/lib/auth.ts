import type { NextFunction, Request, Response } from 'express'
import jwt from 'jsonwebtoken'
import { config } from '../config.js'
import { one } from './db.js'
import { forbidden, HttpError } from './errors.js'

export type Role = 'client' | 'agent' | 'admin'

export interface AuthUser {
  id: number
  name: string
  email: string
  role: Role
}

interface TokenPayload {
  sub: string
  role: Role
  tv: number
}

declare module 'express-serve-static-core' {
  interface Request {
    user?: AuthUser
  }
}

export const COOKIE = 'sentinel_session'

export function issueSession(res: Response, user: { id: number; role: Role; token_version: number }) {
  // Algorithme fixé explicitement ; le secret vient de l'environnement.
  const token = jwt.sign({ role: user.role, tv: user.token_version }, config.jwtSecret, {
    algorithm: 'HS256',
    subject: String(user.id),
    expiresIn: config.tokenTtl,
    issuer: 'helpdesk-sentinel',
  })
  res.cookie(COOKIE, token, {
    httpOnly: true,
    secure: config.cookieSecure,
    sameSite: 'strict',
    maxAge: config.tokenTtl * 1000,
    path: '/api',
  })
}

export function clearSession(res: Response) {
  res.clearCookie(COOKIE, { path: '/api' })
}

/**
 * Vérifie le jeton puis relit l'utilisateur en base à chaque requête :
 * un compte bloqué, un rôle changé ou un mot de passe modifié prennent effet immédiatement.
 */
export async function authenticate(req: Request, res: Response, next: NextFunction) {
  const token = req.cookies?.[COOKIE]
  if (!token) return next(new HttpError(401, 'Authentification requise.'))
  let payload: TokenPayload
  try {
    payload = jwt.verify(token, config.jwtSecret, { algorithms: ['HS256'], issuer: 'helpdesk-sentinel' }) as unknown as TokenPayload
  } catch {
    clearSession(res)
    return next(new HttpError(401, 'Session expirée.'))
  }
  const row = await one<{ id: number; name: string; email: string; role: Role; status: string; token_version: number }>(
    'SELECT id, name, email, role, status, token_version FROM users WHERE id = $1',
    [Number(payload.sub)],
  )
  if (!row || row.status !== 'actif' || row.token_version !== payload.tv) {
    clearSession(res)
    return next(new HttpError(401, 'Session expirée.'))
  }
  req.user = { id: row.id, name: row.name, email: row.email, role: row.role }

  // Renouvellement glissant : si le jeton expire dans moins de 5 minutes, on en émet un neuf.
  const exp = (jwt.decode(token) as { exp?: number } | null)?.exp ?? 0
  if (exp * 1000 - Date.now() < 5 * 60_000) issueSession(res, { id: row.id, role: row.role, token_version: row.token_version })
  next()
}

export function requireRole(...roles: Role[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) return next(new HttpError(401, 'Authentification requise.'))
    if (!roles.includes(req.user.role)) return next(forbidden())
    next()
  }
}
