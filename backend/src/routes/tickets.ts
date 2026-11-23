import { Router, type Request } from 'express'
import multer from 'multer'
import { config } from '../config.js'
import { requireRole, type AuthUser } from '../lib/auth.js'
import { one, pool, query } from '../lib/db.js'
import { badRequest, HttpError, notFound } from '../lib/errors.js'
import { storedPath, storeUpload } from '../lib/files.js'
import { piiReveals } from '../lib/metrics.js'
import { presentMessage, presentTicket, type MessageRow, type TicketRow } from '../lib/present.js'
import { audit, detectMiddleware, recordSecurityEvent } from '../lib/security.js'
import { idParam, messageBody, newTicketBody, ticketPatch } from '../lib/validation.js'

export const ticketsRouter = Router()

const upload = multer({
  storage: multer.memoryStorage(),
  limits: { fileSize: config.maxUploadBytes, files: 1, fields: 10, fieldSize: 8 * 1024 },
})

const TICKET_SELECT = `
  SELECT t.*, c.name AS client_name, c.email AS client_email, c.phone AS client_phone, a.name AS assignee_name
  FROM tickets t
  JOIN users c ON c.id = t.client_id
  LEFT JOIN users a ON a.id = t.assignee_id`

const MESSAGE_SELECT = `
  SELECT m.*, u.name AS author_name, u.role AS author_role,
         f.id AS att_id, f.original_name AS att_name, f.size_bytes AS att_size, f.verified AS att_verified
  FROM messages m
  JOIN users u ON u.id = m.author_id
  LEFT JOIN attachments f ON f.message_id = m.id`

async function messagesFor(ticketIds: number[], viewer: AuthUser) {
  if (ticketIds.length === 0) return new Map<number, ReturnType<typeof presentMessage>[]>()
  // Les notes internes ne quittent jamais le serveur pour un client.
  const r = await query<MessageRow>(
    `${MESSAGE_SELECT} WHERE m.ticket_id = ANY($1::int[]) ${viewer.role === 'client' ? 'AND m.internal = FALSE' : ''} ORDER BY m.created_at, m.id`,
    [ticketIds],
  )
  const map = new Map<number, ReturnType<typeof presentMessage>[]>()
  for (const m of r.rows) {
    const list = map.get(m.ticket_id) ?? []
    list.push(presentMessage(m, viewer.id))
    map.set(m.ticket_id, list)
  }
  return map
}

/**
 * Charge un ticket en vérifiant que l'utilisateur a le droit de le voir.
 * Un client qui demande le ticket d'un autre reçoit 404 (comme s'il n'existait pas) et l'essai est journalisé.
 */
async function loadTicket(req: Request, rawId: unknown) {
  const id = idParam.parse(rawId)
  const t = await one<TicketRow & { client_id: number }>(`${TICKET_SELECT} WHERE t.id = $1`, [id])
  if (!t) throw notFound()
  if (req.user!.role === 'client' && t.client_id !== req.user!.id) {
    await recordSecurityEvent(req, 'idor', 'Bloqué · 404', { userId: req.user!.id })
    throw notFound()
  }
  return t
}

async function respondTicket(req: Request, t: TicketRow) {
  const msgs = await messagesFor([t.id], req.user!)
  return presentTicket(t, msgs.get(t.id) ?? [])
}

// GET /api/tickets?q=texte
ticketsRouter.get('/', async (req, res) => {
  const user = req.user!
  const q = typeof req.query.q === 'string' ? req.query.q.slice(0, 100) : ''
  const where: string[] = []
  const params: unknown[] = []

  if (user.role === 'client') {
    params.push(user.id)
    where.push(`t.client_id = $${params.length}`)
  } else if (user.role === 'agent') {
    where.push(`t.status <> 'resolu'`)
  }
  if (q) {
    // Paramètre lié : le texte cherché n'est jamais interprété comme du SQL.
    params.push(`%${q.replace(/[\\%_]/g, (c) => '\\' + c)}%`)
    where.push(`(t.title ILIKE $${params.length} OR ('#HD-' || t.id) ILIKE $${params.length})`)
  }

  const r = await query<TicketRow>(
    `${TICKET_SELECT} ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY t.sla_due_at ASC LIMIT 200`,
    params,
  )
  const msgs = await messagesFor(r.rows.map((t) => t.id), user)
  res.json(r.rows.map((t) => presentTicket(t, msgs.get(t.id) ?? [])))
})

ticketsRouter.get('/:id', async (req, res) => {
  const t = await loadTicket(req, req.params.id)
  res.json(await respondTicket(req, t))
})

// POST /api/tickets (multipart : champs + fichier facultatif)
ticketsRouter.post('/', requireRole('client'), upload.single('file'), detectMiddleware, async (req, res) => {
  const input = newTicketBody.parse(req.body)
  const user = req.user!

  let file: Awaited<ReturnType<typeof storeUpload>> | null = null
  if (req.file) {
    try {
      file = await storeUpload(req.file.buffer, req.file.originalname)
    } catch (err) {
      await recordSecurityEvent(req, 'upload_rejected', 'Refusé', { userId: user.id })
      throw err
    }
  } else if (input.screenshotUrl) {
    // FAILLE n°12 (v1) — SSRF : le serveur va chercher N'IMPORTE QUELLE adresse donnée par le client
    // (réseau interne, 169.254.169.254 des métadonnées cloud, http://db:5432…) et stocke la réponse.
    const res = await fetch(input.screenshotUrl)
    const buf = Buffer.from(await res.arrayBuffer())
    file = await storeUpload(buf, input.screenshotUrl.split('/').pop() || 'capture.txt')
  }

  const sla = config.slaMinutes[input.priority]
  const db = await pool.connect()
  try {
    await db.query('BEGIN')
    const t = await db.query<{ id: number }>(
      `INSERT INTO tickets (title, priority, category, contains_personal_data, client_id, sla_due_at)
       VALUES ($1, $2, $3, $4, $5, now() + make_interval(mins => $6)) RETURNING id`,
      [input.title, input.priority, input.category, input.category === 'Compte' || input.category === 'Facturation', user.id, sla],
    )
    const ticketId = t.rows[0].id
    const m = await db.query<{ id: number }>(`INSERT INTO messages (ticket_id, author_id, body) VALUES ($1, $2, $3) RETURNING id`, [ticketId, user.id, input.description])
    if (file) {
      await db.query(
        `INSERT INTO attachments (message_id, original_name, stored_name, mime, size_bytes, verified) VALUES ($1, $2, $3, $4, $5, TRUE)`,
        [m.rows[0].id, file.displayName, file.storedName, file.mime, file.size],
      )
    }
    await db.query('COMMIT')
    const created = await one<TicketRow>(`${TICKET_SELECT} WHERE t.id = $1`, [ticketId])
    res.status(201).json(await respondTicket(req, created!))
  } catch (err) {
    await db.query('ROLLBACK')
    throw err
  } finally {
    db.release()
  }
})

// POST /api/tickets/:id/messages
ticketsRouter.post('/:id/messages', upload.single('file'), detectMiddleware, async (req, res) => {
  const t = await loadTicket(req, req.params.id)
  const user = req.user!
  const input = messageBody.parse(req.body)
  if (t.status === 'resolu') throw new HttpError(409, 'Ce ticket est clos.')
  if (input.internal && user.role === 'client') throw new HttpError(403, 'Accès refusé.')
  if (!input.body && !req.file) throw badRequest('Message vide.')

  let file: Awaited<ReturnType<typeof storeUpload>> | null = null
  if (req.file) {
    try {
      file = await storeUpload(req.file.buffer, req.file.originalname)
    } catch (err) {
      await recordSecurityEvent(req, 'upload_rejected', 'Refusé', { userId: user.id })
      throw err
    }
  }

  const m = await one<{ id: number }>(`INSERT INTO messages (ticket_id, author_id, body, internal) VALUES ($1, $2, $3, $4) RETURNING id`, [t.id, user.id, input.body, input.internal])
  if (file) {
    await query(
      `INSERT INTO attachments (message_id, original_name, stored_name, mime, size_bytes, verified) VALUES ($1, $2, $3, $4, $5, TRUE)`,
      [m!.id, file.displayName, file.storedName, file.mime, file.size],
    )
  }
  // Réponse publique d'un agent → le ticket attend le client ; message du client → l'équipe reprend.
  const next = user.role === 'client' ? (t.status === 'en_attente' ? 'en_cours' : t.status) : input.internal ? t.status : 'en_attente'
  await query(
    `UPDATE tickets SET updated_at = now(), status = $2, assignee_id = COALESCE(assignee_id, $3) WHERE id = $1`,
    [t.id, next, user.role === 'client' ? null : user.id],
  )
  const row = await one<MessageRow>(`${MESSAGE_SELECT} WHERE m.id = $1`, [m!.id])
  res.status(201).json(presentMessage(row!, user.id))
})

// PATCH /api/tickets/:id  { status?, assignToMe? }
ticketsRouter.patch('/:id', requireRole('agent', 'admin'), async (req, res) => {
  const t = await loadTicket(req, req.params.id)
  const patch = ticketPatch.parse(req.body)
  await query(
    `UPDATE tickets SET
       status = COALESCE($2, status),
       assignee_id = CASE WHEN $3 THEN $4 ELSE assignee_id END,
       resolved_at = CASE WHEN $2 = 'resolu' THEN now() WHEN $2 IS NOT NULL THEN NULL ELSE resolved_at END,
       updated_at = now()
     WHERE id = $1`,
    [t.id, patch.status ?? null, patch.assignToMe === true, req.user!.id],
  )
  const row = await one<TicketRow>(`${TICKET_SELECT} WHERE t.id = $1`, [t.id])
  res.json(await respondTicket(req, row!))
})

// POST /api/tickets/:id/contact → coordonnées en clair, avec trace d'audit
ticketsRouter.post('/:id/contact', requireRole('agent', 'admin'), async (req, res) => {
  const t = await loadTicket(req, req.params.id)
  piiReveals.inc()
  await audit(req, req.user!, 'contact.reveal', `Ticket #HD-${t.id} · ${t.client_name}`)
  res.set('Cache-Control', 'no-store').json({ email: t.client_email, phone: t.client_phone ?? '—' })
})

// GET /api/tickets/attachments/:id → téléchargement (accès vérifié via le ticket)
ticketsRouter.get('/attachments/:id', async (req, res) => {
  const id = idParam.parse(req.params.id)
  const f = await one<{ stored_name: string; original_name: string; mime: string; ticket_id: number }>(
    `SELECT f.stored_name, f.original_name, f.mime, m.ticket_id FROM attachments f JOIN messages m ON m.id = f.message_id WHERE f.id = $1`,
    [id],
  )
  if (!f) throw notFound()
  await loadTicket(req, f.ticket_id)
  res.set({ 'X-Content-Type-Options': 'nosniff', 'Content-Security-Policy': "default-src 'none'" })
  res.download(storedPath(f.stored_name), f.original_name, { headers: { 'Content-Type': f.mime } })
})
