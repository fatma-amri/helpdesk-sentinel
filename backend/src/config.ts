// Configuration de l'application.

const env = process.env.NODE_ENV ?? 'development'

// FAILLE n°5 (v1) — Secret écrit en dur dans le code source.
// Si JWT_SECRET n'est pas fourni, on retombe sur cette valeur, visible par quiconque lit le dépôt Git.
const DEFAULT_JWT_SECRET = 'Zk8pQ2vR7mX4tL9wN3cB6hJ1sF5dG0aE'
const DEFAULT_DATABASE_URL = 'postgres://helpdesk:Helpdesk2024!@db:5432/helpdesk'

export const config = {
  env,
  isProd: env === 'production',
  port: Number(process.env.PORT ?? 3000),
  metricsPort: Number(process.env.METRICS_PORT ?? 9464),
  databaseUrl: process.env.DATABASE_URL || DEFAULT_DATABASE_URL,
  jwtSecret: process.env.JWT_SECRET || DEFAULT_JWT_SECRET,
  // FAILLE n°6 (v1) — Jeton valable 30 jours.
  tokenTtl: Number(process.env.TOKEN_TTL_SECONDS ?? 30 * 24 * 3600),
  corsOrigin: process.env.CORS_ORIGIN ?? 'http://localhost:5173',
  uploadDir: process.env.UPLOAD_DIR ?? './uploads',
  // FAILLE n°7 (v1) — Limite de taille très haute.
  maxUploadBytes: 50 * 1024 * 1024,
  screenshotHosts: [] as string[],
  securityStatusFile: process.env.SECURITY_STATUS_FILE ?? './security/status.json',
  login: { maxAttempts: 5, lockMinutes: 15 },
  slaMinutes: { haute: 120, moyenne: 240, basse: 960 } as const,
  trustProxy: process.env.TRUST_PROXY === 'true',
  cookieSecure: process.env.COOKIE_SECURE ? process.env.COOKIE_SECURE === 'true' : env === 'production',
}
