import { readFile } from 'node:fs/promises'
import { Router } from 'express'
import { config } from '../config.js'
import { query, one } from '../lib/db.js'
import { HttpError, notFound } from '../lib/errors.js'
import { clock, initials, relative } from '../lib/present.js'
import { audit, securityLabel } from '../lib/security.js'
import { idParam, roleBody } from '../lib/validation.js'

export const adminRouter = Router()

// ---------- Utilisateurs ----------

adminRouter.get('/users', async (_req, res) => {
  const r = await query<{ id: number; name: string; email: string; role: string; status: string; mfa: boolean; is_honeytoken: boolean; last_login_at: Date | null; last_login_ip: string | null }>(
    `SELECT id, name, email, role, status, mfa, is_honeytoken, last_login_at, last_login_ip FROM users ORDER BY
       CASE role WHEN 'admin' THEN 0 WHEN 'agent' THEN 1 ELSE 2 END, is_honeytoken, id`,
  )
  res.json(
    r.rows.map((u) => ({
      id: u.id,
      name: u.is_honeytoken ? `${u.name} (piège)` : u.name,
      initials: initials(u.name),
      email: u.email,
      role: u.role,
      status: u.status,
      mfa: u.mfa,
      honeytoken: u.is_honeytoken,
      lastLogin: u.last_login_at ? `${relative(u.last_login_at)}${u.is_honeytoken && u.last_login_ip ? ' · ' + u.last_login_ip : ''}` : 'jamais',
    })),
  )
})

async function target(id: number, adminId: number) {
  const u = await one<{ id: number; name: string; role: string; is_honeytoken: boolean }>('SELECT id, name, role, is_honeytoken FROM users WHERE id = $1', [id])
  if (!u) throw notFound()
  if (u.id === adminId) throw new HttpError(409, 'Vous ne pouvez pas modifier votre propre compte ici.')
  if (u.is_honeytoken) throw new HttpError(409, 'Le compte piège ne se modifie pas.')
  return u
}

adminRouter.put('/users/:id/role', async (req, res) => {
  const u = await target(idParam.parse(req.params.id), req.user!.id)
  const { role } = roleBody.parse(req.body)
  if (role !== u.role) {
    // token_version + 1 : l'utilisateur doit se reconnecter avec ses nouveaux droits.
    await query('UPDATE users SET role = $2, token_version = token_version + 1 WHERE id = $1', [u.id, role])
    await audit(req, req.user!, 'user.role_change', `${u.name} · ${u.role} → ${role}`)
  }
  res.json({ ok: true })
})

for (const [action, status] of [['block', 'bloqué'], ['unblock', 'actif']] as const) {
  adminRouter.post(`/users/:id/${action}`, async (req, res) => {
    const u = await target(idParam.parse(req.params.id), req.user!.id)
    await query('UPDATE users SET status = $2, token_version = token_version + 1, failed_attempts = 0, locked_until = NULL WHERE id = $1', [u.id, status])
    await audit(req, req.user!, `user.${action}`, u.name)
    res.json({ ok: true })
  })
}

// ---------- Journal d'audit ----------

adminRouter.get('/audit', async (_req, res) => {
  const r = await query<{ id: string; at: Date; actor_name: string; actor_role: string; action: string; target: string; ip: string; correlation_id: string }>(
    'SELECT * FROM audit_log ORDER BY at DESC, id DESC LIMIT 300',
  )
  res.json(r.rows.map((e) => ({ id: Number(e.id), at: clock(e.at), actor: e.actor_name, actorRole: e.actor_role, action: e.action, target: e.target, ip: e.ip, correlationId: e.correlation_id })))
})

// ---------- Security Center ----------

const STEP_LABELS = ['Détecter', 'Contenir', 'Éradiquer', 'Rétablir', 'Apprendre']
const STEP_HINTS = ['alerte reçue', 'isoler la menace', 'rotation des secrets', 'remise en service', 'post-mortem']

async function readStatus() {
  try {
    return JSON.parse(await readFile(config.securityStatusFile, 'utf8'))
  } catch {
    return null
  }
}

adminRouter.get('/security', async (_req, res) => {
  const status = await readStatus()
  const perHour = await query<{ h: number; n: string }>(
    `SELECT EXTRACT(HOUR FROM date_trunc('hour', at) AT TIME ZONE 'Africa/Tunis')::int AS h, count(*) AS n
     FROM security_events WHERE at > now() - interval '24 hours' GROUP BY 1`,
  )
  const hours = Array.from({ length: 24 }, () => 0)
  perHour.rows.forEach((r) => (hours[r.h] = Number(r.n)))
  const recent = await query<{ at: Date; type: string; path: string; action: string; alert: boolean }>(
    'SELECT at, type, path, action, alert FROM security_events ORDER BY at DESC LIMIT 6',
  )
  const inc = await one<{ id: number; title: string; current_step: number; notes: Record<string, string>; closed_at: Date | null }>(
    'SELECT * FROM incidents ORDER BY closed_at IS NULL DESC, opened_at DESC LIMIT 1',
  )

  res.json({
    deployedRef: status?.deployedRef ?? 'inconnu',
    deployedAgo: status?.deployedAt ? relative(new Date(status.deployedAt)) : '—',
    build: status?.build ?? { number: 0, checks: [] },
    blockedBuild: status?.blockedBuild ?? null,
    cluster: status?.cluster ?? [],
    detections24h: hours.reduce((a, b) => a + b, 0),
    detectionsPerHour: hours,
    recentDetections: recent.rows.map((d) => ({ at: clock(d.at), type: securityLabel(d.type), path: d.path, action: d.action, alert: d.alert })),
    incident: inc && {
      id: inc.id,
      ref: `IR-${String(inc.id).padStart(3, '0')}`,
      title: inc.title,
      closed: !!inc.closed_at,
      steps: STEP_LABELS.map((label, i) => ({
        label,
        detail: inc.notes[i] ?? (i < inc.current_step ? 'fait' : STEP_HINTS[i]),
        state: i < inc.current_step ? 'done' : i === inc.current_step ? 'current' : 'todo',
      })),
    },
  })
})

adminRouter.post('/incidents/:id/advance', async (req, res) => {
  const id = idParam.parse(req.params.id)
  const inc = await one<{ current_step: number; closed_at: Date | null }>('SELECT current_step, closed_at FROM incidents WHERE id = $1', [id])
  if (!inc) throw notFound()
  if (inc.closed_at) throw new HttpError(409, 'Incident déjà clos.')
  const step = inc.current_step
  await query(
    `UPDATE incidents SET current_step = current_step + 1,
       notes = notes || jsonb_build_object($2::text, $3::text),
       closed_at = CASE WHEN current_step + 1 >= 5 THEN now() ELSE NULL END
     WHERE id = $1`,
    [id, String(step), `validé par ${req.user!.name} · ${clock(new Date())}`],
  )
  await audit(req, req.user!, 'incident.step', `IR-${String(id).padStart(3, '0')} · ${STEP_LABELS[step]}`)
  res.json({ ok: true })
})
