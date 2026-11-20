import bcrypt from 'bcryptjs'
import { Router } from 'express'
import { ZodError } from 'zod'
import { issueSession } from '../lib/auth.js'
import { one, query } from '../lib/db.js'
import { HttpError } from '../lib/errors.js'
import { initials } from '../lib/present.js'
import { audit, recordSecurityEvent } from '../lib/security.js'
import { profileBody } from '../lib/validation.js'

export const usersRouter = Router()

// PATCH /api/users/me — liste blanche stricte : name, notifyByEmail, currentPassword, newPassword.
usersRouter.patch('/me', async (req, res) => {
  const user = req.user!
  let patch
  try {
    patch = profileBody.parse(req.body)
  } catch (err) {
    // Un champ « role » ou « id » dans le corps est une tentative d'élévation : on la refuse et on la trace.
    if (err instanceof ZodError && err.issues.some((i) => i.code === 'unrecognized_keys' && i.keys.some((k) => ['role', 'id', 'status', 'is_honeytoken'].includes(k)))) {
      await recordSecurityEvent(req, 'role_escalation', 'Bloqué · 400', { userId: user.id })
    }
    throw err
  }

  const changes: string[] = []
  if (patch.newPassword) {
    const row = await one<{ password_hash: string }>('SELECT password_hash FROM users WHERE id = $1', [user.id])
    const ok = await bcrypt.compare(patch.currentPassword ?? '', row!.password_hash)
    if (!ok) throw new HttpError(400, 'Mot de passe actuel incorrect.')
    const hash = await bcrypt.hash(patch.newPassword, 12)
    // token_version + 1 : toutes les autres sessions deviennent invalides.
    const r = await one<{ token_version: number }>('UPDATE users SET password_hash = $2, token_version = token_version + 1 WHERE id = $1 RETURNING token_version', [user.id, hash])
    issueSession(res, { id: user.id, role: user.role, token_version: r!.token_version })
    changes.push('Mot de passe')
  }
  if (patch.name !== undefined || patch.notifyByEmail !== undefined) {
    await query('UPDATE users SET name = COALESCE($2, name), notify_email = COALESCE($3, notify_email) WHERE id = $1', [user.id, patch.name ?? null, patch.notifyByEmail ?? null])
    changes.push('Nom affiché / préférences')
  }
  if (changes.length) await audit(req, { ...user, name: patch.name ?? user.name }, 'profile.update', changes.join(', '))

  const name = patch.name ?? user.name
  res.json({ ok: true, user: { id: user.id, name, initials: initials(name), role: user.role, email: user.email } })
})
