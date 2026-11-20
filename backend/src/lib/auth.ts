import type { NextFunction, Request, Response } from 'express'
import jwt from 'jsonwebtoken'
import { config } from '../config.js'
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

export function issueSession(res: Response, user: { id: number; role: Role; token_version: number; name?: string; email?: string }) {
  const token = jwt.sign({ role: user.role, tv: user.token_version, name: user.name, email: user.email }, config.jwtSecret, {
    subject: String(user.id),
    expiresIn: config.tokenTtl,
  })
  // FAILLE n°6 (v1) — Cookie lisible par JavaScript (httpOnly: false) sur tout le site : un XSS peut voler la session.
  res.cookie(COOKIE, token, {
    httpOnly: false,
    secure: config.cookieSecure,
    sameSite: 'lax',
    maxAge: config.tokenTtl * 1000,
    path: '/',
  })
}

export function clearSession(res: Response) {
  res.clearCookie(COOKIE, { path: '/' })
}

/**
 * Vérifie le jeton puis relit l'utilisateur en base à chaque requête :
 * un compte bloqué, un rôle changé ou un mot de passe modifié prennent effet immédiatement.
 */
/**
 * FAILLE n°6 (v1) — Le rôle est lu directement dans le jeton, sans relire la base :
 * un compte bloqué ou rétrogradé garde ses droits jusqu'à l'expiration (30 jours),
 * et quiconque connaît le secret (faille n°5) peut fabriquer un jeton admin.
 */
export async function authenticate(req: Request, _res: Response, next: NextFunction) {
  const token = req.cookies?.[COOKIE]
  if (!token) return next(new HttpError(401, 'Authentification requise.'))
  let payload: TokenPayload & { name?: string; email?: string }
  try {
    payload = jwt.verify(token, config.jwtSecret) as unknown as TokenPayload & { name?: string; email?: string }
  } catch {
    return next(new HttpError(401, 'Session expirée.'))
  }
  req.user = { id: Number(payload.sub), name: payload.name ?? '', email: payload.email ?? '', role: payload.role }
  next()
}

export function requireRole(...roles: Role[]) {
  return (req: Request, _res: Response, next: NextFunction) => {
    if (!req.user) return next(new HttpError(401, 'Authentification requise.'))
    if (!roles.includes(req.user.role)) return next(forbidden())
    next()
  }
}
