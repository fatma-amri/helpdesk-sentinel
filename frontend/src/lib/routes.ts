import type { Role } from './types'

export const homeFor: Record<Role, string> = {
  client: '/client',
  agent: '/agent',
  admin: '/admin/securite',
}

export interface NavItem {
  to: string
  label: string
  disabled?: boolean
}

/** Menu principal de chaque rôle (le serveur refuse de toute façon les routes d'un autre rôle). */
export const navByRole: Record<Role, NavItem[]> = {
  client: [
    { to: '/client', label: 'Mes tickets' },
    { to: '/client/nouveau', label: 'Nouveau ticket' },
  ],
  agent: [{ to: '/agent', label: 'Boîte de réception' }],
  admin: [
    { to: '/admin/securite', label: 'Sécurité' },
    { to: '/admin/utilisateurs', label: 'Utilisateurs & rôles' },
    { to: '/admin/audit', label: 'Journal d’audit' },
  ],
}
