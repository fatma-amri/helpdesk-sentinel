// Couche d'accès aux données.
// VITE_USE_MOCK=true : données d'exemple (src/lib/mock.ts), sans backend.
// VITE_USE_MOCK=false : appels réels vers /api (backend Express).
import { auditLog, demoUsers, managedUsers, securityOverview, tickets } from './mock'
import type { AuditAction, AuditEntry, ManagedUser, Message, NewTicketInput, Role, SecurityOverview, Ticket, TicketStatus, User } from './types'

export const USE_MOCK = import.meta.env.VITE_USE_MOCK !== 'false'

/** Événement émis quand le serveur répond 401 : AuthProvider déconnecte l'interface. */
export const UNAUTHORIZED_EVENT = 'sentinel:unauthorized'

const wait = (ms = 250) => new Promise((r) => setTimeout(r, ms))

export class ApiError extends Error {
  status: number
  constructor(status: number, message: string) {
    super(message)
    this.status = status
  }
}

async function raw(path: string, init?: RequestInit) {
  const isForm = init?.body instanceof FormData
  return fetch(`/api${path}`, {
    ...init,
    credentials: 'include', // jeton en cookie httpOnly, jamais dans localStorage
    headers: {
      ...(isForm ? {} : { 'Content-Type': 'application/json' }),
      'X-Requested-With': 'sentinel', // exigé par l'API sur les requêtes qui modifient (anti-CSRF)
      ...init?.headers,
    },
  })
}

async function http<T>(path: string, init?: RequestInit): Promise<T> {
  const res = await raw(path, init)
  if (!res.ok) {
    if (res.status === 401) window.dispatchEvent(new Event(UNAUTHORIZED_EVENT))
    // Le serveur renvoie déjà des messages génériques ; on garde un repli si le corps est illisible.
    const body = await res.json().catch(() => ({}))
    throw new ApiError(res.status, body.error ?? (res.status === 429 ? 'Trop de tentatives.' : 'La requête a échoué.'))
  }
  return res.json() as Promise<T>
}

export interface LoginResult {
  user?: User
  error?: string
  attemptsLeft?: number
}

let mockFailures = 0

export async function login(email: string, password: string, role: Role): Promise<LoginResult> {
  if (!USE_MOCK) {
    const res = await raw('/auth/login', { method: 'POST', body: JSON.stringify({ email, password }) })
    const body = await res.json().catch(() => ({}))
    if (res.ok) return { user: body.user }
    return { error: body.error ?? 'Connexion impossible.', attemptsLeft: body.attemptsLeft }
  }
  await wait(400)
  if (password.length < 4) {
    mockFailures += 1
    const attemptsLeft = Math.max(0, 5 - mockFailures)
    return { error: 'Adresse e-mail ou mot de passe incorrect.', attemptsLeft }
  }
  mockFailures = 0
  return { user: demoUsers[role] }
}

export async function logout() {
  if (!USE_MOCK) await raw('/auth/logout', { method: 'POST' }).catch(() => undefined)
}

/** Vérifie que la session (cookie) est toujours valide. */
export async function me(): Promise<User | null> {
  if (USE_MOCK) return null
  const res = await raw('/auth/me')
  if (!res.ok) return null
  return (await res.json()).user
}

export async function listTickets(role: Role, userName: string, q = ''): Promise<Ticket[]> {
  if (!USE_MOCK) return http<Ticket[]>(`/tickets${q ? `?q=${encodeURIComponent(q)}` : ''}`)
  await wait()
  const needle = q.trim().toLowerCase()
  const match = (t: Ticket) => !needle || t.title.toLowerCase().includes(needle) || t.ref.toLowerCase().includes(needle)
  if (role === 'client') return tickets.filter((t) => t.clientName === userName && match(t))
  if (role === 'agent') return tickets.filter((t) => t.status !== 'resolu' && match(t))
  return tickets.filter(match)
}

export async function sendMessage(ticketId: number, author: User, body: string, opts: { file?: File | null; internal?: boolean } = {}): Promise<Message> {
  if (!USE_MOCK) {
    const form = new FormData()
    form.set('body', body)
    if (opts.internal) form.set('internal', 'true')
    if (opts.file) form.set('file', opts.file)
    return http<Message>(`/tickets/${ticketId}/messages`, { method: 'POST', body: form })
  }
  await wait(200)
  return {
    id: Date.now(),
    author: author.role === 'client' ? 'Vous' : author.name.split(' ')[0],
    authorInitials: author.initials,
    role: author.role,
    at: new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }),
    body,
    internal: opts.internal || undefined,
    attachment: opts.file ? { name: opts.file.name, sizeKb: Math.round(opts.file.size / 1024), scanned: true } : undefined,
  }
}

export async function updateTicket(ticketId: number, patch: { status?: TicketStatus; assignToMe?: true }): Promise<Ticket | null> {
  if (!USE_MOCK) return http<Ticket>(`/tickets/${ticketId}`, { method: 'PATCH', body: JSON.stringify(patch) })
  await wait(150)
  return null
}

export async function advanceIncident(id: number): Promise<void> {
  if (!USE_MOCK) {
    await http(`/admin/incidents/${id}/advance`, { method: 'POST' })
    return
  }
  await wait(200)
}

export async function getSecurityOverview(): Promise<SecurityOverview> {
  if (!USE_MOCK) return http<SecurityOverview>('/admin/security')
  await wait()
  return securityOverview
}

/** Révèle une donnée personnelle masquée. Côté serveur, chaque appel est inscrit au journal d'audit. */
export async function revealContact(ticketId: number, actor = 'Agent'): Promise<{ email: string; phone: string }> {
  if (!USE_MOCK) return http(`/tickets/${ticketId}/contact`, { method: 'POST' })
  await wait(300)
  const t = tickets.find((x) => x.id === ticketId)
  addAudit(actor, 'agent', 'contact.reveal', `Ticket ${t?.ref ?? ticketId} · ${t?.clientName ?? ''}`)
  return { email: 'm.trabelsi@exemple.tn', phone: '+216 20 555 042' }
}

// ---------- Journal d'audit (en mode démo, les actions de la session s'y ajoutent) ----------

function addAudit(actor: string, actorRole: Role, action: AuditAction, target: string) {
  auditLog.unshift({
    id: Date.now(),
    at: new Date().toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }),
    actor, actorRole, action, target,
    ip: '10.42.0.17',
    correlationId: Math.random().toString(16).slice(2, 10),
  })
}

export async function listAudit(): Promise<AuditEntry[]> {
  if (!USE_MOCK) return http<AuditEntry[]>('/admin/audit')
  await wait()
  return [...auditLog]
}

// ---------- Utilisateurs (admin) ----------

export async function listUsers(): Promise<ManagedUser[]> {
  if (!USE_MOCK) return http<ManagedUser[]>('/admin/users')
  await wait()
  return managedUsers.map((u) => ({ ...u }))
}

export async function setUserRole(id: number, role: Role, by: string): Promise<void> {
  if (!USE_MOCK) return http(`/admin/users/${id}/role`, { method: 'PUT', body: JSON.stringify({ role }) })
  await wait(300)
  const u = managedUsers.find((x) => x.id === id)
  if (!u) return
  addAudit(by, 'admin', 'user.role_change', `${u.name} · ${u.role} → ${role}`)
  u.role = role
}

export async function setUserBlocked(id: number, blocked: boolean, by: string): Promise<void> {
  if (!USE_MOCK) return http(`/admin/users/${id}/${blocked ? 'block' : 'unblock'}`, { method: 'POST' })
  await wait(300)
  const u = managedUsers.find((x) => x.id === id)
  if (!u) return
  u.status = blocked ? 'bloqué' : 'actif'
  addAudit(by, 'admin', blocked ? 'user.block' : 'user.unblock', u.name)
}

// ---------- Profil ----------

/** v2 : le serveur n'accepte que ces champs (liste blanche). Le rôle ne se change jamais ici. */
export interface ProfileUpdate {
  name?: string
  currentPassword?: string
  newPassword?: string
  notifyByEmail?: boolean
}

export async function updateProfile(user: User, patch: ProfileUpdate): Promise<{ ok: boolean; error?: string; user?: User }> {
  if (!USE_MOCK) {
    try {
      return await http('/users/me', { method: 'PATCH', body: JSON.stringify(patch) })
    } catch (err) {
      return { ok: false, error: err instanceof ApiError ? err.message : 'Échec.' }
    }
  }
  await wait(400)
  if (patch.newPassword && (patch.currentPassword?.length ?? 0) < 4) {
    return { ok: false, error: 'Mot de passe actuel incorrect.' }
  }
  addAudit(user.name, user.role, 'profile.update', patch.newPassword ? 'Mot de passe' : 'Nom affiché / préférences')
  return { ok: true }
}

// ---------- Inscription ----------

export async function register(input: { name: string; email: string; password: string }): Promise<{ ok: boolean; error?: string }> {
  if (!USE_MOCK) {
    try {
      return await http('/auth/register', { method: 'POST', body: JSON.stringify(input) })
    } catch (err) {
      return { ok: false, error: err instanceof ApiError ? err.message : 'Échec.' }
    }
  }
  await wait(500)
  // Réponse identique que l'e-mail existe ou non : on ne révèle pas quels comptes existent
  return { ok: true }
}

// ---------- Nouveau ticket ----------

const ALLOWED_SCREENSHOT_HOSTS = ['i.imgur.com', 'images.exemple.tn']

/** v2 : le serveur ne va chercher que les domaines autorisés et refuse les adresses internes (anti-SSRF). */
export function checkScreenshotUrl(raw: string): string | null {
  let url: URL
  try {
    url = new URL(raw)
  } catch {
    return 'Adresse invalide.'
  }
  if (url.protocol !== 'https:') return 'Seules les adresses https:// sont acceptées.'
  if (!ALLOWED_SCREENSHOT_HOSTS.includes(url.hostname)) {
    return `Domaine non autorisé. Domaines acceptés : ${ALLOWED_SCREENSHOT_HOSTS.join(', ')}.`
  }
  return null
}

export async function createTicket(input: NewTicketInput, user: User): Promise<Ticket> {
  if (!USE_MOCK) {
    const body = new FormData()
    body.set('title', input.title)
    body.set('category', input.category)
    body.set('priority', input.priority)
    body.set('description', input.description)
    if (input.file) body.set('file', input.file)
    if (input.screenshotUrl) body.set('screenshotUrl', input.screenshotUrl)
    return http<Ticket>('/tickets', { method: 'POST', body })
  }
  await wait(700)
  const id = Math.max(...tickets.map((t) => t.id)) + 1
  const sla = { haute: 120, moyenne: 240, basse: 960 }[input.priority]
  const ticket: Ticket = {
    id, ref: `#HD-${id}`, title: input.title, status: 'nouveau', priority: input.priority, category: input.category,
    containsPersonalData: input.category === 'Compte' || input.category === 'Facturation',
    clientName: user.name, clientEmailMasked: 'f••••@ex•••.tn', clientPhoneMasked: '+216 •• ••• •17',
    slaMinutesLeft: sla, slaTotalMinutes: sla, slaDeadline: `dans ${sla / 60} h`, updatedLabel: 'à l’instant',
    messages: [
      {
        id: 1, author: 'Vous', authorInitials: user.initials, role: 'client', at: 'à l’instant', body: input.description,
        attachment: input.file ? { name: input.file.name, sizeKb: Math.round(input.file.size / 1024), scanned: true } : undefined,
      },
    ],
  }
  tickets.unshift(ticket)
  return ticket
}

/** Classement automatique par mots-clés (même logique que côté serveur). */
export function guessCategory(text: string): NewTicketInput['category'] | null {
  const t = text.toLowerCase()
  if (/factur|paiement|prélèv|rembours|abonnement/.test(t)) return 'Facturation'
  if (/mot de passe|connexion|compte|e-mail|email|code/.test(t)) return 'Compte'
  if (/suspect|phishing|piratage|virus|arnaque/.test(t)) return 'Sécurité'
  if (/notification|alerte|sms/.test(t)) return 'Notifications'
  if (/erreur|bug|500|lent|plant|marche pas/.test(t)) return 'Technique'
  return null
}
