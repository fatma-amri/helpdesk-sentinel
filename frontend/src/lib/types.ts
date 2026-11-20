export type Role = 'client' | 'agent' | 'admin'

export type TicketStatus = 'nouveau' | 'en_cours' | 'en_attente' | 'resolu'
export type Priority = 'basse' | 'moyenne' | 'haute'
export type Category = 'Facturation' | 'Compte' | 'Sécurité' | 'Technique' | 'Notifications'

export interface User {
  id: number
  name: string
  initials: string
  role: Role
  /** Masqué côté serveur pour les agents : seul l'admin ou un « afficher » audité le révèle */
  email: string
  phone?: string
}

export interface Attachment {
  id?: number
  name: string
  sizeKb: number
  scanned: boolean
}

export interface Message {
  id: number
  author: string
  authorInitials: string
  role: Role
  at: string
  body: string
  internal?: boolean
  attachment?: Attachment
}

export interface Ticket {
  id: number
  ref: string
  title: string
  status: TicketStatus
  priority: Priority
  category: Category
  containsPersonalData: boolean
  clientName: string
  clientEmailMasked: string
  clientPhoneMasked: string
  assignee?: string
  /** Minutes restantes avant l'échéance SLA (négatif = dépassé) */
  slaMinutesLeft: number
  slaTotalMinutes: number
  slaDeadline: string
  updatedLabel: string
  messages: Message[]
}

export interface PipelineCheck {
  stage: string
  tool: string
  result: string
  /** null = pas encore exécuté (pipeline non branché) */
  passed: boolean | null
}

export interface ClusterControl {
  title: string
  detail: string
  value: string
  tone: 'ok' | 'alert' | 'neutral'
}

export interface Detection {
  at: string
  type: string
  path: string
  action: string
  alert: boolean
}

export interface IncidentStep {
  label: string
  detail: string
  state: 'done' | 'current' | 'todo'
}

export interface SecurityOverview {
  deployedRef: string
  deployedAgo: string
  build: { number: number; checks: PipelineCheck[] }
  blockedBuild: { number: number; tool: string; finding: string; file: string } | null
  cluster: ClusterControl[]
  detections24h: number
  detectionsPerHour: number[]
  recentDetections: Detection[]
  incident: { id: number; ref: string; title: string; closed?: boolean; steps: IncidentStep[] } | null
}

export interface ManagedUser {
  id: number
  name: string
  initials: string
  email: string
  role: Role
  status: 'actif' | 'bloqué'
  lastLogin: string
  mfa: boolean
  honeytoken?: boolean
}

export type AuditAction =
  | 'contact.reveal'
  | 'user.role_change'
  | 'user.block'
  | 'user.unblock'
  | 'auth.login'
  | 'auth.login_failed'
  | 'ticket.export'
  | 'profile.update'
  | 'incident.step'

export interface AuditEntry {
  id: number
  at: string
  actor: string
  actorRole: Role
  action: AuditAction
  target: string
  ip: string
  correlationId: string
}

export interface NewTicketInput {
  title: string
  category: Category
  priority: Priority
  description: string
  file?: File | null
  screenshotUrl?: string
}
