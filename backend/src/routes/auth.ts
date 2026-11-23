import bcrypt from 'bcryptjs'
import { Router } from 'express'
import rateLimit from 'express-rate-limit'
import { config } from '../config.js'
import { authenticate, clearSession, issueSession, type Role } from '../lib/auth.js'
import { one, query } from '../lib/db.js'
import { loginAttempts } from '../lib/metrics.js'
import { clock, initials } from '../lib/present.js'
import { audit, banIp, clientIp, recordSecurityEvent } from '../lib/security.js'
import { loginBody, registerBody } from '../lib/validation.js'

export const authRouter = Router()

// Limite par IP, en plus du verrouillage par compte : freine la force brute sur plusieurs comptes.
const ipLimiter = rateLimit({
  windowMs: 15 * 60_000,
  limit: config.env === 'test' ? 1000 : 30,
  standardHeaders: 'draft-8',
  legacyHeaders: false,
  message: { error: 'Trop de tentatives. Réessayez plus tard.' },
})

// Haché factice : on compare quand même quand le compte n'existe pas, pour un temps de réponse identique.
const DUMMY_HASH = bcrypt.hashSync('compte-inexistant-' + Date.now(), 10)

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

authRouter.post('/login', ipLimiter, async (req, res) => {
  const { email, password } = loginBody.parse(req.body)
  const user = await one<UserRow>('SELECT * FROM users WHERE lower(email) = $1', [email])
  const ip = clientIp(req)

  // Compte piège : personne de légitime ne le connaît. Toute tentative = incident.
  if (user?.is_honeytoken) {
    await bcrypt.compare(password, user.password_hash)
    loginAttempts.inc({ result: 'honeytoken' })
    await recordSecurityEvent(req, 'honeytoken', 'Alerte', { alert: true })
    await audit(req, { id: user.id, name: user.name, role: user.role }, 'auth.login', 'Compte piège · honeytoken')
    await openHoneytokenIncident(ip)
    banIp(ip)
    // Même réponse qu'un mauvais mot de passe : l'attaquant ne sait pas qu'il est repéré.
    return res.status(401).json({ error: 'Adresse e-mail ou mot de passe incorrect.' })
  }

  if (user?.locked_until && user.locked_until.getTime() > Date.now()) {
    loginAttempts.inc({ result: 'locked' })
    return res.status(429).json({ error: 'Compte temporairement bloqué après plusieurs essais. Réessayez dans 15 minutes.', attemptsLeft: 0 })
  }

  const ok = await bcrypt.compare(password, user?.password_hash ?? DUMMY_HASH)
  if (!user || !ok || user.status !== 'actif') {
    loginAttempts.inc({ result: 'failure' })
    if (!user) return res.status(401).json({ error: 'Adresse e-mail ou mot de passe incorrect.' })

    const failed = user.failed_attempts + 1
    const lock = failed >= config.login.maxAttempts
    await query(
      `UPDATE users SET failed_attempts = $2, locked_until = CASE WHEN $3 THEN now() + make_interval(mins => $4) ELSE locked_until END WHERE id = $1`,
      [user.id, lock ? 0 : failed, lock, config.login.lockMinutes],
    )
    if (lock) {
      await recordSecurityEvent(req, 'bruteforce', 'Compte bloqué', { userId: user.id })
      await audit(req, { id: user.id, name: user.name, role: user.role }, 'auth.login_failed', `${config.login.maxAttempts}ᵉ essai · compte bloqué ${config.login.lockMinutes} min`)
    }
    return res.status(401).json({
      error: 'Adresse e-mail ou mot de passe incorrect.',
      attemptsLeft: lock ? 0 : config.login.maxAttempts - failed,
    })
  }

  await query('UPDATE users SET failed_attempts = 0, locked_until = NULL, last_login_at = now(), last_login_ip = $2 WHERE id = $1', [user.id, ip])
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

authRouter.post('/register', ipLimiter, async (req, res) => {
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
