import pino from 'pino'
import { config } from '../config.js'

// Journaux JSON structurés. Les champs sensibles sont caviardés avant écriture.
export const logger = pino({
  level: process.env.LOG_LEVEL ?? (config.env === 'test' ? 'silent' : 'info'),
  base: { app: 'helpdesk', env: config.env },
  redact: {
    paths: [
      'req.headers.authorization',
      'req.headers.cookie',
      'res.headers["set-cookie"]',
      '*.password',
      '*.currentPassword',
      '*.newPassword',
      '*.password_hash',
      '*.token',
      '*.email',
      '*.phone',
    ],
    censor: '[caviardé]',
  },
  timestamp: pino.stdTimeFunctions.isoTime,
})
