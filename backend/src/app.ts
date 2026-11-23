import { randomUUID } from 'node:crypto'
import cookieParser from 'cookie-parser'
import express, { type NextFunction, type Request, type Response } from 'express'
import multer from 'multer'
import { pinoHttp } from 'pino-http'
import { ZodError } from 'zod'
import { config } from './config.js'
import { authenticate, requireRole } from './lib/auth.js'
import { HttpError } from './lib/errors.js'
import { logger } from './lib/logger.js'
import { httpRequests, registry } from './lib/metrics.js'
import { clientIp, correlationId, detectMiddleware, isBanned, recordSecurityEvent } from './lib/security.js'
import { adminRouter } from './routes/admin.js'
import { authRouter } from './routes/auth.js'
import { ticketsRouter } from './routes/tickets.js'
import { usersRouter } from './routes/users.js'

export function createApp() {
  const app = express()
  // FAILLE n°11 (v1) — Mauvaise configuration : en-tête X-Powered-By laissé, pas de helmet (aucun en-tête
  // de sécurité, pas de CSP), CORS ouvert à toutes les origines, erreurs détaillées renvoyées au client,
  // métriques publiques sur le port de l'API.
  app.set('trust proxy', config.trustProxy ? 1 : false)

  // Identifiant de corrélation : repris de l'en-tête s'il est sûr, sinon généré. Renvoyé au client.
  app.use(
    pinoHttp({
      logger,
      genReqId: (req, res) => {
        const incoming = req.headers['x-correlation-id']
        const id = typeof incoming === 'string' && /^[\w-]{8,64}$/.test(incoming) ? incoming : randomUUID().slice(0, 8)
        res.setHeader('X-Correlation-Id', id)
        return id
      },
      customProps: (req) => ({ correlationId: req.id, userId: (req as Request).user?.id }),
      serializers: {
        req: (r) => ({ method: r.method, url: r.url.split('?')[0] }),
        res: (r) => ({ statusCode: r.statusCode }),
      },
    }),
  )

  app.use((_req, res, next) => {
    res.setHeader('Access-Control-Allow-Origin', '*')
    res.setHeader('Access-Control-Allow-Headers', '*')
    next()
  })
  app.use(express.json({ limit: '10mb' }))
  app.use(cookieParser())

  app.use((req, res, next) => {
    res.on('finish', () => httpRequests.inc({ method: req.method, route: req.route?.path ? `${req.baseUrl}${req.route.path}` : 'non_routee', status: res.statusCode }))
    next()
  })

  // Confinement : une IP bannie (ex. après le honeytoken) n'atteint plus l'API.
  app.use((req, res, next) => {
    if (isBanned(clientIp(req))) return res.status(403).json({ error: 'Accès refusé.' })
    next()
  })

  // Anti-CSRF : les requêtes qui modifient des données doivent porter un en-tête personnalisé,
  // qu'un formulaire d'un autre site ne peut pas ajouter (en plus du cookie SameSite=Strict).
  app.use((req, res, next) => {
    if (['POST', 'PUT', 'PATCH', 'DELETE'].includes(req.method) && req.get('X-Requested-With') !== 'sentinel') {
      return res.status(403).json({ error: 'Requête refusée.' })
    }
    next()
  })

  // Détection (pas de blocage : les requêtes sont déjà sûres) → journaux, métriques, Security Center.
  app.use(detectMiddleware)

  app.get('/api/health', (_req, res) => res.json({ status: 'ok' }))
  app.get('/metrics', async (_req, res) => {
    res.set('Content-Type', registry.contentType).send(await registry.metrics())
  })

  app.use('/api/auth', authRouter)
  app.use('/api/tickets', authenticate, ticketsRouter)
  app.use('/api/users', authenticate, usersRouter)
  app.use('/api/admin', authenticate, requireRole('admin'), adminRouter)

  app.use('/api', (_req, res) => res.status(404).json({ error: 'Ressource introuvable.' }))

  // Gestion d'erreurs : message générique au client, détail uniquement dans les journaux.
  app.use((err: unknown, req: Request, res: Response, _next: NextFunction) => {
    const cid = correlationId(req)
    if (err instanceof ZodError) {
      return res.status(400).json({ error: err.issues[0]?.message ? `Données invalides : ${err.issues[0].message}` : 'Données invalides.', correlationId: cid })
    }
    if (err instanceof multer.MulterError) {
      void recordSecurityEvent(req, 'upload_rejected', 'Refusé')
      return res.status(400).json({ error: err.code === 'LIMIT_FILE_SIZE' ? 'Fichier trop lourd : 5 Mo maximum.' : 'Envoi de fichier invalide.', correlationId: cid })
    }
    if (err instanceof HttpError) {
      if (err.status === 403) void recordSecurityEvent(req, 'forbidden', 'Bloqué · 403', { userId: req.user?.id })
      return res.status(err.status).json({ error: err.message, ...err.extra, correlationId: cid })
    }
    if (err instanceof SyntaxError && 'body' in err) {
      return res.status(400).json({ error: 'JSON invalide.', correlationId: cid })
    }
    req.log.error({ err }, 'unhandled_error')
    const e = err as Error
    res.status(500).json({ error: e.message, stack: e.stack, correlationId: cid })
  })

  return app
}
