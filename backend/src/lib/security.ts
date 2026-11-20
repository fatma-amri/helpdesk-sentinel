import type { Request } from 'express'
import { query } from './db.js'
import { logger } from './logger.js'
import { securityEvents } from './metrics.js'

export type SecurityEventType =
  | 'sqli'
  | 'xss'
  | 'path_traversal'
  | 'idor'
  | 'bruteforce'
  | 'honeytoken'
  | 'role_escalation'
  | 'ssrf'
  | 'upload_rejected'
  | 'ip_banned'
  | 'forbidden'

const labels: Record<SecurityEventType, string> = {
  sqli: 'Injection SQL',
  xss: 'XSS',
  path_traversal: 'Path traversal',
  idor: 'IDOR',
  bruteforce: 'Force brute',
  honeytoken: 'Honeytoken',
  role_escalation: 'Élévation de rôle',
  ssrf: 'SSRF',
  upload_rejected: 'Upload refusé',
  ip_banned: 'IP bannie',
  forbidden: 'Accès refusé',
}

export const securityLabel = (t: string) => labels[t as SecurityEventType] ?? t

export function clientIp(req: Request) {
  return req.ip ?? req.socket.remoteAddress ?? 'inconnue'
}

export function correlationId(req: Request) {
  return String(req.id ?? 'sans-id')
}

/**
 * Enregistre un événement de sécurité à trois endroits :
 * journal structuré (Loki), compteur Prometheus et table security_events (Security Center).
 * Jamais de donnée sensible dans le détail : seulement le type, le chemin et l'action.
 */
export async function recordSecurityEvent(
  req: Request,
  type: SecurityEventType,
  action: string,
  opts: { alert?: boolean; userId?: number } = {},
) {
  const path = `${req.method} ${req.baseUrl}${req.path}`.slice(0, 200)
  const ip = clientIp(req)
  const cid = correlationId(req)
  securityEvents.inc({ type })
  logger.warn({ event: 'security', type, action, path, ip, correlationId: cid, userId: opts.userId }, `security.${type}`)
  try {
    await query(
      `INSERT INTO security_events (type, path, action, alert, ip, user_id, correlation_id) VALUES ($1, $2, $3, $4, $5, $6, $7)`,
      [type, path, action, opts.alert ?? false, ip, opts.userId ?? null, cid],
    )
  } catch (err) {
    logger.error({ err, correlationId: cid }, 'security_event_insert_failed')
  }
}

export async function audit(
  req: Request,
  actor: { id: number | null; name: string; role: string },
  action: string,
  target: string,
) {
  await query(
    `INSERT INTO audit_log (actor_id, actor_name, actor_role, action, target, ip, correlation_id) VALUES ($1, $2, $3, $4, $5, $6, $7)`,
    [actor.id, actor.name, actor.role, action, target.slice(0, 300), clientIp(req), correlationId(req)],
  )
}

// ---------- Détection de motifs d'attaque dans les entrées ----------
// On ne bloque pas sur ces motifs (les requêtes sont déjà sûres) : on les DÉTECTE pour la télémétrie.

const patterns: Array<[SecurityEventType, RegExp]> = [
  ['sqli', /('|%27)\s*(or|and)\s+[\w'"]+\s*=|union\s+(all\s+)?select|;\s*drop\s+table|--\s*$|\/\*.*\*\/|pg_sleep\s*\(/i],
  ['xss', /<\s*script|on(error|load|click)\s*=|javascript:|<\s*iframe|<\s*img[^>]+src\s*=/i],
  ['path_traversal', /\.\.(\/|\\|%2f|%5c)/i],
]

function flatten(value: unknown, out: string[] = [], depth = 0): string[] {
  if (depth > 4) return out
  if (typeof value === 'string') out.push(value)
  else if (Array.isArray(value)) value.forEach((v) => flatten(v, out, depth + 1))
  else if (value && typeof value === 'object') Object.values(value).forEach((v) => flatten(v, out, depth + 1))
  return out
}

/** Retourne le premier type d'attaque reconnu dans l'URL, la query ou le corps. */
export function detectAttack(req: Request): SecurityEventType | null {
  let rawUrl = req.originalUrl
  try {
    rawUrl = decodeURIComponent(req.originalUrl)
  } catch {
    /* URL mal encodée : on garde la brute */
  }
  const haystack = [rawUrl, ...flatten(req.query), ...flatten(req.body)]
  for (const [type, re] of patterns) {
    if (haystack.some((s) => re.test(s))) return type
  }
  return null
}

// ---------- Bannissement d'IP (confinement automatique d'un incident) ----------

const banned = new Map<string, number>()

export function banIp(ip: string, minutes = 60) {
  banned.set(ip, Date.now() + minutes * 60_000)
}

export function isBanned(ip: string) {
  const until = banned.get(ip)
  if (!until) return false
  if (until < Date.now()) {
    banned.delete(ip)
    return false
  }
  return true
}

export function clearBans() {
  banned.clear()
}

/** Middleware de détection, à placer aussi APRÈS multer (le corps multipart n'est lu qu'à ce moment-là). */
export function detectMiddleware(req: Request, _res: unknown, next: () => void) {
  const type = detectAttack(req)
  if (type) void recordSecurityEvent(req, type, 'Détecté · neutralisé')
  next()
}
