import bcrypt from 'bcryptjs'
import { Router } from 'express'
import _ from 'lodash'
import { issueSession, type Role } from '../lib/auth.js'
import { one } from '../lib/db.js'
import { HttpError } from '../lib/errors.js'
import { initials } from '../lib/present.js'
import { audit } from '../lib/security.js'

export const usersRouter = Router()

// PATCH /api/users/me
usersRouter.patch('/me', async (req, res) => {
  const user = req.user!

  // FAILLE n°10 (v1) — Composant vulnérable : lodash 4.17.15 a des CVE connues
  // (CVE-2020-8203 pollution de prototype via zipObjectDeep, CVE-2021-23337 via template…).
  // npm audit et Trivy la signalent « high ». Ici on ne s'en sert que pour copier le corps de la requête :
  // le risque vient de la version embarquée, que n'importe quel futur code pourrait exploiter.
  const patch: Record<string, unknown> = _.merge({}, req.body)

  if (typeof patch.newPassword === 'string') {
    const row = await one<{ password_hash: string }>('SELECT password_hash FROM users WHERE id = $1', [user.id])
    const ok = await bcrypt.compare(String(patch.currentPassword ?? ''), row!.password_hash)
    if (!ok) throw new HttpError(400, 'Mot de passe actuel incorrect.')
    patch.password_hash = await bcrypt.hash(patch.newPassword, 10)
  }
  delete patch.currentPassword
  delete patch.newPassword

  // FAILLE n°4 (v1) — Mass assignment : chaque champ reçu devient une colonne mise à jour.
  // Un client qui envoie { "role": "admin" } devient administrateur.
  const columns = Object.keys(patch)
    .map((k) => (k === 'notifyByEmail' ? 'notify_email' : k))
    .filter((k) => /^[a-z_]+$/.test(k))
  const values = Object.entries(patch)
    .filter(([k]) => /^[a-z_]+$/.test(k === 'notifyByEmail' ? 'notify_email' : k))
    .map(([, v]) => v)
  let updated = { id: user.id, name: user.name, email: user.email, role: user.role as Role, token_version: 0 }
  if (columns.length) {
    const set = columns.map((c, i) => `${c} = $${i + 2}`).join(', ')
    updated = (await one(`UPDATE users SET ${set} WHERE id = $1 RETURNING id, name, email, role, token_version`, [user.id, ...values]))!
    await audit(req, user, 'profile.update', columns.join(', '))
  }

  issueSession(res, updated)
  res.json({ ok: true, user: { id: updated.id, name: updated.name, initials: initials(updated.name), role: updated.role, email: updated.email } })
})
