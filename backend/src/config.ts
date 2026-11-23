// Configuration lue UNIQUEMENT depuis l'environnement.
// Aucun secret n'a de valeur par défaut : l'application refuse de démarrer s'il manque.

function required(name: string): string {
  const v = process.env[name]
  if (!v) throw new Error(`Variable d'environnement manquante : ${name}`)
  return v
}

const env = process.env.NODE_ENV ?? 'development'

const jwtSecret = required('JWT_SECRET')
if (jwtSecret.length < 32) throw new Error('JWT_SECRET doit faire au moins 32 caractères')

export const config = {
  env,
  isProd: env === 'production',
  port: Number(process.env.PORT ?? 3000),
  metricsPort: Number(process.env.METRICS_PORT ?? 9464),
  databaseUrl: required('DATABASE_URL'),
  jwtSecret,
  // FAILLE n°6 (v1) — Jeton valable 30 jours.
  tokenTtl: Number(process.env.TOKEN_TTL_SECONDS ?? 15 * 60),
  corsOrigin: process.env.CORS_ORIGIN ?? 'http://localhost:5173',
  uploadDir: process.env.UPLOAD_DIR ?? './uploads',
  maxUploadBytes: 5 * 1024 * 1024,
  /** Domaines autorisés pour « importer une capture depuis une adresse » (anti-SSRF) */
  screenshotHosts: (process.env.SCREENSHOT_ALLOWED_HOSTS ?? 'i.imgur.com,images.exemple.tn').split(',').map((h) => h.trim()),
  securityStatusFile: process.env.SECURITY_STATUS_FILE ?? './security/status.json',
  login: { maxAttempts: 5, lockMinutes: 15 },
  slaMinutes: { haute: 120, moyenne: 240, basse: 960 } as const,
  trustProxy: process.env.TRUST_PROXY === 'true',
  cookieSecure: process.env.COOKIE_SECURE ? process.env.COOKIE_SECURE === 'true' : env === 'production',
}
