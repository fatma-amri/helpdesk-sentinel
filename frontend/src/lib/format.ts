import type { TicketStatus } from './types'

export function cx(...parts: Array<string | false | null | undefined>) {
  return parts.filter(Boolean).join(' ')
}

export const statusLabel: Record<TicketStatus, string> = {
  nouveau: 'Nouveau',
  en_cours: 'En cours',
  en_attente: 'En attente',
  resolu: 'Résolu',
}

export function formatSla(minutes: number) {
  const sign = minutes < 0 ? '−' : ''
  const m = Math.abs(minutes)
  const h = Math.floor(m / 60)
  const r = m % 60
  return h ? `${sign}${h} h ${String(r).padStart(2, '0')}` : `${sign}${r} min`
}

export function slaTextClass(minutes: number) {
  return minutes < 0 ? 'text-brand' : minutes < 60 ? 'text-[#A35F00]' : 'text-ink'
}

/** Conteneur dont les enfants apparaissent en cascade. */
export const stagger = {
  container: { hidden: {}, show: { transition: { staggerChildren: 0.06 } } },
  item: { hidden: { opacity: 0, y: 12 }, show: { opacity: 1, y: 0, transition: { duration: 0.4, ease: 'easeOut' } } },
} as const
