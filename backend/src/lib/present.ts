// Transforme les lignes SQL en objets attendus par le frontend (src/lib/types.ts côté React).
import type { Role } from './auth.js'

const TZ = 'Africa/Tunis'

export const initials = (name: string) =>
  name
    .split(/[\s.]+/)
    .filter(Boolean)
    .map((w) => w[0])
    .join('')
    .slice(0, 2)
    .toUpperCase()

export function maskEmail(email: string) {
  const [local, domain = ''] = email.split('@')
  const [host, ...tld] = domain.split('.')
  return `${local[0] ?? ''}${'•'.repeat(Math.max(4, local.length - 1))}@${host.slice(0, 2)}•••.${tld.join('.') || '•'}`
}

export function maskPhone(phone: string | null) {
  if (!phone) return '—'
  const digits = phone.replace(/\D/g, '')
  return `+${digits.slice(0, 3)} •• ••• •${digits.slice(-2)}`
}

export const clock = (d: Date) => d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit', timeZone: TZ })

export function relative(d: Date) {
  const min = Math.round((Date.now() - d.getTime()) / 60_000)
  if (min < 1) return 'à l’instant'
  if (min < 60) return `il y a ${min} min`
  const h = Math.round(min / 60)
  if (h < 24) return `il y a ${h} h`
  return `le ${d.toLocaleDateString('fr-FR', { day: 'numeric', month: 'short', timeZone: TZ })}`
}

export interface TicketRow {
  id: number
  title: string
  status: 'nouveau' | 'en_cours' | 'en_attente' | 'resolu'
  priority: string
  category: string
  contains_personal_data: boolean
  client_name: string
  client_email: string
  client_phone: string | null
  assignee_name: string | null
  created_at: Date
  updated_at: Date
  sla_due_at: Date
  resolved_at: Date | null
}

export interface MessageRow {
  id: number
  ticket_id: number
  body: string
  internal: boolean
  created_at: Date
  author_name: string
  author_role: Role
  author_id: number
  att_id: number | null
  att_name: string | null
  att_size: number | null
  att_verified: boolean | null
}

export function presentMessage(m: MessageRow, viewerId: number) {
  const mine = m.author_id === viewerId
  return {
    id: m.id,
    author: mine && m.author_role === 'client' ? 'Vous' : m.author_name.split(' ')[0],
    authorInitials: initials(m.author_name),
    role: m.author_role,
    at: clock(m.created_at),
    body: m.body,
    internal: m.internal || undefined,
    attachment: m.att_id
      ? { id: m.att_id, name: m.att_name, sizeKb: Math.round((m.att_size ?? 0) / 1024), scanned: !!m.att_verified }
      : undefined,
  }
}

export function presentTicket(t: TicketRow, messages: ReturnType<typeof presentMessage>[]) {
  const total = Math.max(1, Math.round((t.sla_due_at.getTime() - t.created_at.getTime()) / 60_000))
  const left = t.status === 'resolu' ? 0 : Math.round((t.sla_due_at.getTime() - Date.now()) / 60_000)
  const sameDay = t.sla_due_at.toDateString() === new Date().toDateString()
  return {
    id: t.id,
    ref: `#HD-${t.id}`,
    title: t.title,
    status: t.status,
    priority: t.priority,
    category: t.category,
    containsPersonalData: t.contains_personal_data,
    clientName: t.client_name,
    // Toujours masqués dans les listes : l'affichage en clair passe par POST /tickets/:id/contact (audité)
    clientEmailMasked: maskEmail(t.client_email),
    clientPhoneMasked: maskPhone(t.client_phone),
    assignee: t.assignee_name ?? undefined,
    slaMinutesLeft: left,
    slaTotalMinutes: total,
    slaDeadline: t.status === 'resolu' ? '—' : sameDay ? clock(t.sla_due_at) : `demain ${clock(t.sla_due_at)}`,
    updatedLabel: t.status === 'resolu' && t.resolved_at ? `Clos ${relative(t.resolved_at)}` : relative(t.updated_at),
    messages,
  }
}
