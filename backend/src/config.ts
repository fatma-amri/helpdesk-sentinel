
// Configuration de l'application.

const env = process.env.NODE_ENV ?? 'development'

/**
 * Vérifie qu'une variable d'environnement obligatoire est définie.
 * L'application refuse de démarrer si elle est absente.
 */
function required(name: string): string {
  const value = process.env[name]
  if (!value || !value.trim()) {
    throw new Error(`Variable d'environnement obligatoire manquante : ${name}`)
  }
  return value
}

// FAILLE n°5 corrigée : aucun secret codé en dur.
const jwtSecret = required('JWT_SECRET')

if (jwtSecret.length < 32) {
  throw new Error('JWT_SECRET doit contenir au moins 32 caractères')
}

export const config = {
  env,
  isProd: env === 'production',
  port: Number(process.env.PORT ?? 3000),
  metricsPort: Number(process.env.METRICS_PORT ?? 9464),

  // FAILLE n°5 : configuration sécurisée via l'environnement.
  databaseUrl: required('DATABASE_URL'),
  jwtSecret,

  // FAILLE n°6 : durée de session par défaut de 15 minutes.
  tokenTtl: Number(process.env.TOKEN_TTL_SECONDS ?? 15 * 60),

  corsOrigin: process.env.CORS_ORIGIN ?? 'http://localhost:5173',
  uploadDir: process.env.UPLOAD_DIR ?? './uploads',

  // FAILLE n°7 : limite de taille encore présente dans la v1.
  maxUploadBytes: 50 * 1024 * 1024,

  screenshotHosts: [] as string[],
  securityStatusFile: process.env.SECURITY_STATUS_FILE ?? './security/status.json',

  login: {
    maxAttempts: 5,
    lockMinutes: 15,
  },

  slaMinutes: {
    haute: 120,
    moyenne: 240,
    basse: 960,
  } as const,

  trustProxy: process.env.TRUST_PROXY === 'true',

  cookieSecure: process.env.COOKIE_SECURE
    ? process.env.COOKIE_SECURE === 'true'
    : env === 'production',
}

