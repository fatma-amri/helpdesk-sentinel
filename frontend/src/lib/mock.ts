// Données d'exemple pour développer l'interface sans backend.
// Tous les noms, e-mails et IP sont fictifs (IP de documentation RFC 5737).
import type { AuditEntry, ManagedUser, SecurityOverview, Ticket, User } from './types'

export const demoUsers: Record<string, User> = {
  client: { id: 12, name: 'Fatma Amri', initials: 'FA', role: 'client', email: 'fatma.amri@exemple.tn' },
  agent: { id: 3, name: 'Omar Allagui', initials: 'OA', role: 'agent', email: 'omar.allagui@sentinel.local' },
  admin: { id: 1, name: 'Hamdi Chouchen', initials: 'HC', role: 'admin', email: 'hamdi.chouchen@sentinel.local' },
}

const base = { slaTotalMinutes: 480, clientEmailMasked: 'f••••@ex•••.tn', clientPhoneMasked: '+216 •• ••• •17' }

export const tickets: Ticket[] = [
  {
    ...base,
    id: 1051, ref: '#HD-1051', title: 'Impossible de télécharger ma facture d’octobre',
    status: 'en_cours', priority: 'moyenne', category: 'Facturation', containsPersonalData: true,
    clientName: 'Fatma Amri', assignee: 'Omar Allagui', slaMinutesLeft: 192, slaDeadline: '22:30',
    updatedLabel: 'Omar · répondu il y a 4 min',
    messages: [
      { id: 1, author: 'Vous', authorInitials: 'FA', role: 'client', at: '18:04',
        body: 'Bonjour, le bouton « Télécharger » de ma facture d’octobre ne fait rien. J’ai joint une capture.',
        attachment: { name: 'capture-facture.png', sizeKb: 240, scanned: true } },
      { id: 2, author: 'Omar', authorInitials: 'OA', role: 'agent', at: '18:26',
        body: 'Merci Fatma. Je régénère la facture de votre côté ; vous la recevrez ici d’ici quelques minutes.' },
    ],
  },
  {
    ...base,
    id: 1050, ref: '#HD-1050', title: 'Connexion refusée après changement de mot de passe',
    status: 'en_cours', priority: 'haute', category: 'Compte', containsPersonalData: true,
    clientName: 'M. Trabelsi', clientEmailMasked: 'm•••••@ex•••.tn', clientPhoneMasked: '+216 •• ••• •42',
    assignee: 'Omar Allagui', slaMinutesLeft: -24, slaTotalMinutes: 120, slaDeadline: '19:50',
    updatedLabel: 'il y a 12 min',
    messages: [
      { id: 1, author: 'M. Trabelsi', authorInitials: 'MT', role: 'client', at: '19:42',
        body: 'J’ai changé mon mot de passe ce matin et depuis la connexion est refusée, même avec le nouveau.' },
      { id: 2, author: 'Sami', authorInitials: 'SB', role: 'agent', at: '19:58', internal: true,
        body: 'Compte bloqué après 5 essais (rate-limit). Le client ne voit pas cette note.' },
    ],
  },
  {
    ...base,
    id: 1053, ref: '#HD-1053', title: 'Paiement débité deux fois',
    status: 'nouveau', priority: 'haute', category: 'Facturation', containsPersonalData: true,
    clientName: 'N. Karoui', slaMinutesLeft: -5, slaTotalMinutes: 60, slaDeadline: '20:10',
    updatedLabel: 'il y a 25 min', messages: [],
  },
  {
    ...base,
    id: 1048, ref: '#HD-1048', title: 'Lien suspect reçu par e-mail au nom du support',
    status: 'en_attente', priority: 'haute', category: 'Sécurité', containsPersonalData: false,
    clientName: 'Fatma Amri', assignee: 'Hamdi Chouchen', slaMinutesLeft: 51, slaTotalMinutes: 240, slaDeadline: '21:05',
    updatedLabel: 'En attente de votre réponse', messages: [],
  },
  {
    ...base,
    id: 1046, ref: '#HD-1046', title: 'Erreur 500 lors de l’ajout d’une pièce jointe',
    status: 'en_cours', priority: 'moyenne', category: 'Technique', containsPersonalData: false,
    clientName: 'A. Chaabane', assignee: 'Omar Allagui', slaMinutesLeft: 100, slaTotalMinutes: 240, slaDeadline: '21:55',
    updatedLabel: 'il y a 40 min', messages: [],
  },
  {
    ...base,
    id: 1043, ref: '#HD-1043', title: 'Export de mes données personnelles',
    status: 'en_attente', priority: 'basse', category: 'Compte', containsPersonalData: true,
    clientName: 'L. Hamdi', assignee: 'Omar Allagui', slaMinutesLeft: 365, slaTotalMinutes: 960, slaDeadline: 'demain 02:20',
    updatedLabel: 'il y a 2 h', messages: [],
  },
  {
    ...base,
    id: 1042, ref: '#HD-1042', title: 'Double prélèvement sur l’abonnement',
    status: 'resolu', priority: 'haute', category: 'Facturation', containsPersonalData: true,
    clientName: 'Fatma Amri', assignee: 'Omar Allagui', slaMinutesLeft: 0, slaDeadline: '—',
    updatedLabel: 'Clos le 12 nov.', messages: [],
  },
  {
    ...base,
    id: 1031, ref: '#HD-1031', title: 'Changement d’adresse e-mail du compte',
    status: 'resolu', priority: 'basse', category: 'Compte', containsPersonalData: true,
    clientName: 'Fatma Amri', assignee: 'Sami Ben Salah', slaMinutesLeft: 0, slaDeadline: '—',
    updatedLabel: 'Clos le 3 nov.', messages: [],
  },
]

export const securityOverview: SecurityOverview = {
  deployedRef: 'v2-secured @ 7f3c2a1',
  deployedAgo: 'il y a 38 min',
  build: {
    number: 57,
    checks: [
      { stage: 'Code source', tool: 'SAST · Semgrep', result: '0 critique · 0 haute', passed: true },
      { stage: 'Dépendances', tool: 'Trivy fs', result: '0 critique · 2 basses tolérées jusqu’au 30/11', passed: true },
      { stage: 'Image', tool: 'Trivy image', result: 'Non-root · base distroless', passed: true },
      { stage: 'Secrets', tool: 'Gitleaks', result: '0 secret dans l’historique', passed: true },
      { stage: 'Déploiement', tool: 'Checkov · manifests K8s', result: '0 erreur de config', passed: true },
      { stage: 'Après déploiement', tool: 'OWASP ZAP authentifié', result: '0 haute · 3 infos', passed: true },
    ],
  },
  blockedBuild: { number: 54, tool: 'Gitleaks', finding: 'JWT_SECRET=****', file: 'backend/.env' },
  cluster: [
    { title: 'Contrôle d’admission (Kyverno)', detail: 'Refuse les pods en root ou sans limites', value: '3 refusés', tone: 'alert' },
    { title: 'Réseau (NetworkPolicy)', detail: 'Tout refusé par défaut, 3 flux autorisés', value: 'Actif', tone: 'ok' },
    { title: 'Droits (RBAC)', detail: 'Compte de service sans accès au cluster', value: 'Moindre privilège', tone: 'neutral' },
    { title: 'Secrets', detail: 'Injectés à l’exécution, rotation le 17/11', value: '0 en clair', tone: 'ok' },
  ],
  detections24h: 147,
  detectionsPerHour: [5, 3, 3, 1, 0, 1, 1, 2, 5, 7, 6, 8, 6, 7, 6, 10, 9, 12, 12, 14, 20, 30, 17, 13],
  recentDetections: [
    { at: '20:14', type: 'Honeytoken', path: 'POST /api/auth/login', action: 'Alerte', alert: true },
    { at: '20:14', type: 'Injection SQL', path: 'GET /api/tickets/search', action: 'Bloqué', alert: false },
    { at: '20:13', type: 'IDOR', path: 'GET /api/tickets/1039', action: 'Bloqué · 403', alert: false },
    { at: '20:12', type: 'Force brute', path: 'POST /api/auth/login', action: 'Compte bloqué', alert: false },
  ],
  incident: {
    id: 7,
    ref: 'IR-007',
    title: 'Le compte piège admin.backup a été utilisé depuis 203.0.113.42',
    steps: [
      { label: 'Détecter', detail: 'alerte Loki · 20:14', state: 'done' },
      { label: 'Contenir', detail: 'IP bannie, jeton révoqué', state: 'done' },
      { label: 'Éradiquer', detail: 'rotation des secrets', state: 'current' },
      { label: 'Rétablir', detail: 'à venir', state: 'todo' },
      { label: 'Apprendre', detail: 'post-mortem', state: 'todo' },
    ],
  },
}


export const managedUsers: ManagedUser[] = [
  { id: 1, name: 'Hamdi Chouchen', initials: 'HC', email: 'hamdi.chouchen@sentinel.local', role: 'admin', status: 'actif', lastLogin: 'à l’instant', mfa: true },
  { id: 2, name: 'Sami Ben Salah', initials: 'SB', email: 'sami.bensalah@sentinel.local', role: 'agent', status: 'actif', lastLogin: 'il y a 20 min', mfa: true },
  { id: 3, name: 'Omar Allagui', initials: 'OA', email: 'omar.allagui@sentinel.local', role: 'agent', status: 'actif', lastLogin: 'il y a 5 min', mfa: true },
  { id: 12, name: 'Fatma Amri', initials: 'FA', email: 'fatma.amri@exemple.tn', role: 'client', status: 'actif', lastLogin: 'il y a 1 h', mfa: false },
  { id: 14, name: 'M. Trabelsi', initials: 'MT', email: 'm.trabelsi@exemple.tn', role: 'client', status: 'bloqué', lastLogin: 'hier 19:41', mfa: false },
  { id: 15, name: 'N. Karoui', initials: 'NK', email: 'n.karoui@exemple.tn', role: 'client', status: 'actif', lastLogin: 'il y a 3 h', mfa: false },
  { id: 16, name: 'A. Chaabane', initials: 'AC', email: 'a.chaabane@exemple.tn', role: 'client', status: 'actif', lastLogin: 'il y a 2 j', mfa: false },
  { id: 99, name: 'admin.backup (piège)', initials: 'AB', email: 'admin.backup@sentinel.local', role: 'admin', status: 'bloqué', lastLogin: '20:14 · 203.0.113.42', mfa: false, honeytoken: true },
]

export const auditLog: AuditEntry[] = [
  { id: 9, at: '20:31', actor: 'Omar Allagui', actorRole: 'agent', action: 'contact.reveal', target: 'Ticket #HD-1046 · A. Chaabane', ip: '10.42.0.17', correlationId: 'c1f7a0e2' },
  { id: 8, at: '20:16', actor: 'Hamdi Chouchen', actorRole: 'admin', action: 'user.block', target: 'admin.backup (piège)', ip: '10.42.0.5', correlationId: 'b81e4d90' },
  { id: 7, at: '20:14', actor: 'admin.backup', actorRole: 'admin', action: 'auth.login', target: 'Compte piège · honeytoken', ip: '203.0.113.42', correlationId: 'c03d9a11' },
  { id: 6, at: '19:58', actor: 'Sami Ben Salah', actorRole: 'agent', action: 'contact.reveal', target: 'Ticket #HD-1050 · M. Trabelsi', ip: '10.42.0.21', correlationId: 'a77f2c3b' },
  { id: 5, at: '19:41', actor: 'M. Trabelsi', actorRole: 'client', action: 'auth.login_failed', target: '5ᵉ essai · compte bloqué 15 min', ip: '198.51.100.23', correlationId: '9e0b6611' },
  { id: 4, at: '18:02', actor: 'Hamdi Chouchen', actorRole: 'admin', action: 'user.role_change', target: 'Sami Ben Salah · client → agent', ip: '10.42.0.5', correlationId: '6d2c1e88' },
  { id: 3, at: '17:40', actor: 'L. Hamdi', actorRole: 'client', action: 'ticket.export', target: 'Export de ses données personnelles', ip: '198.51.100.61', correlationId: '51ab09fe' },
  { id: 2, at: '16:05', actor: 'Fatma Amri', actorRole: 'client', action: 'profile.update', target: 'Nom affiché', ip: '198.51.100.12', correlationId: '3f9e7720' },
]
