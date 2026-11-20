import express from 'express'
import { createApp } from './app.js'
import { config } from './config.js'
import { pool } from './lib/db.js'
import { logger } from './lib/logger.js'
import { registry } from './lib/metrics.js'

const app = createApp()
const server = app.listen(config.port, () => logger.info({ port: config.port }, 'api_started'))

// Métriques sur un port séparé : Prometheus y accède dans le cluster, il n'est pas exposé publiquement.
const metrics = express()
metrics.get('/metrics', async (_req, res) => {
  res.set('Content-Type', registry.contentType).send(await registry.metrics())
})
const metricsServer = metrics.listen(config.metricsPort, () => logger.info({ port: config.metricsPort }, 'metrics_started'))

function shutdown(signal: string) {
  logger.info({ signal }, 'shutdown')
  server.close(() => metricsServer.close(() => pool.end().then(() => process.exit(0))))
  setTimeout(() => process.exit(1), 10_000).unref()
}
process.on('SIGTERM', () => shutdown('SIGTERM'))
process.on('SIGINT', () => shutdown('SIGINT'))
