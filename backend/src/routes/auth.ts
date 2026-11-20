import bcrypt from 'bcryptjs'
import { Router } from 'express'
import { authenticate, clearSession, issueSession, type Role } from '../lib/auth.js'
import { one, query } from '../lib/db.js'
import { loginAttempts } from '../lib/metrics.js'
import { clock, initials } from '../lib/present.js'
import { audit, clientIp, recordSecurityEvent } from '../lib/security.js'
import { loginBody, registerBody } from '../lib/validation.js'

export const authRouter = Router()

interface UserRow {
  id: number
  name: string
  email: string
  role: Role
  status: string
  password_hash: string
  is_honeytoken: boolean
  failed_attempts: number
  locked_until: Date | null
  token_version: number
}

// FAILLE n°9 (v1) — Aucune limite de tentatives, aucun verrouillage de compte,
// et deux messages différents qui révèlent si l'adresse existe (énumération des comptes).
authRouter.post('/login', async (req, res) => {
  const { email, password } = loginBody.parse(req.body)
  const user = await one<UserRow>('SELECT * FROM users WHERE lower(email) = $1', [email])
  const ip = clientIp(req)

  if (user?.is_honeytoken) {
    await recordSecurityEvent(req, 'honeytoken', 'Alerte', { alert: true })
    await audit(req, { id: user.id, name: user.name, role: user.role }, 'auth.login', 'Compte piège · honeytoken')
    await openHoneytokenIncident(ip)
    return res.status(401).json({ error: 'Mot de passe incorrect.' })
  }
  if (!user) {
    loginAttempts.inc({ result: 'failure' })
    return res.status(401).json({ error: 'Aucun compte avec cette adresse.' })
  }
  const ok = await bcrypt.compare(password, user.password_hash)
  if (!ok || user.status !== 'actif') {
    loginAttempts.inc({ result: 'failure' })
    return res.status(401).json({ error: 'Mot de passe incorrect.' })
  }

  await query('UPDATE users SET last_login_at = now(), last_login_ip = $2 WHERE id = $1', [user.id, ip])
  loginAttempts.inc({ result: 'success' })
  if (user.role !== 'client') await audit(req, user, 'auth.login', 'Connexion au poste de travail')
  issueSession(res, user)
  res.json({ user: { id: user.id, name: user.name, initials: initials(user.name), role: user.role, email: user.email } })
})

authRouter.post('/logout', (_req, res) => {
  clearSession(res)
  res.json({ ok: true })
})

authRouter.get('/me', authenticate, (req, res) => {
  const u = req.user!
  res.json({ user: { id: u.id, name: u.name, initials: initials(u.name), role: u.role, email: u.email } })
})

authRouter.post('/register', async (req, res) => {
  const input = registerBody.parse(req.body)
  const hash = await bcrypt.hash(input.password, 12)
  // ON CONFLICT DO NOTHING : même réponse que l'adresse existe ou non (pas d'énumération de comptes).
  await query(
    `INSERT INTO users (name, email, password_hash, role) VALUES ($1, $2, $3, 'client') ON CONFLICT (lower(email)) DO NOTHING`,
    [input.name, input.email, hash],
  )
  res.status(202).json({ ok: true })
})

async function openHoneytokenIncident(ip: string) {
  const open = await one('SELECT id FROM incidents WHERE closed_at IS NULL AND title LIKE $1', ['Le compte piège%'])
  if (open) return
  // Détecter (fait) + Contenir (fait automatiquement : IP bannie) → étape en cours : Éradiquer
  await query(
    `INSERT INTO incidents (title, current_step, source_ip, notes) VALUES ($1, 2, $2, $3)`,
    [
      `Le compte piège admin.backup a été utilisé depuis ${ip}`,
      ip,
      JSON.stringify({ 0: `alerte Loki · ${clock(new Date())}`, 1: 'IP bannie automatiquement (1 h)' }),
    ],
  )
}
