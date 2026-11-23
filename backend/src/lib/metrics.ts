import client from 'prom-client'

export const registry = new client.Registry()
client.collectDefaultMetrics({ register: registry, prefix: 'helpdesk_' })

export const httpRequests = new client.Counter({
  name: 'helpdesk_http_requests_total',
  help: 'Requêtes HTTP par méthode, route et code',
  labelNames: ['method', 'route', 'status'] as const,
  registers: [registry],
})

/** Métrique de sécurité principale : alimente les alertes Prometheus et les tableaux Grafana. */
export const securityEvents = new client.Counter({
  name: 'helpdesk_security_events_total',
  help: 'Événements de sécurité détectés par l’application',
  labelNames: ['type'] as const,
  registers: [registry],
})

export const loginAttempts = new client.Counter({
  name: 'helpdesk_login_attempts_total',
  help: 'Tentatives de connexion par résultat',
  labelNames: ['result'] as const,
  registers: [registry],
})

export const piiReveals = new client.Counter({
  name: 'helpdesk_pii_reveals_total',
  help: 'Affichages de données personnelles masquées',
  registers: [registry],
})

// Séries créées à 0 dès le démarrage. Sans elles, Prometheus ne voit une série qu'à son premier
// événement et ne compte pas ce premier événement dans increase()/rate() : la toute première
// attaque d'un type passerait inaperçue dans les alertes et les tableaux de bord.
for (const type of ['sqli', 'xss', 'path_traversal', 'idor', 'bruteforce', 'honeytoken', 'role_escalation', 'ssrf', 'upload_rejected', 'ip_banned', 'forbidden']) {
  securityEvents.inc({ type }, 0)
}
for (const result of ['success', 'failure', 'locked', 'honeytoken']) {
  loginAttempts.inc({ result }, 0)
}
