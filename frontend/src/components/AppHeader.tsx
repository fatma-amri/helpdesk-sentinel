import { LogOut } from 'lucide-react'
import type { ReactNode } from 'react'
import { Link, NavLink, useNavigate } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'
import { Avatar, Logo, Pill } from './ui'
import { cx } from '../lib/format'
import type { NavItem } from '../lib/routes'

const roleBadge = {
  client: null,
  agent: <Pill className="bg-progress-bg text-progress-fg">Agent</Pill>,
  admin: <Pill className="bg-waiting-bg text-waiting-fg">Admin</Pill>,
}

export function AppHeader({ nav, right }: { nav: NavItem[]; right?: ReactNode }) {
  const { user, signOut } = useAuth()
  const navigate = useNavigate()
  if (!user) return null

  return (
    <header className="flex min-h-16 flex-wrap items-center gap-4 border-b border-line bg-white px-6 py-3">
      <span className="flex items-center gap-2.5">
        <Logo />
        {roleBadge[user.role]}
      </span>
      <nav aria-label="Navigation principale" className="flex flex-wrap gap-1">
        {nav.map((item) =>
          item.disabled ? (
            <span key={item.label} className="flex min-h-11 items-center px-3 text-[15px] font-semibold text-ash" title="Bientôt">
              {item.label}
            </span>
          ) : (
            <NavLink
              key={item.label}
              to={item.to}
              end
              className={({ isActive }) =>
                cx(
                  'flex min-h-11 items-center border-b-[3px] px-3 text-[15px] no-underline',
                  isActive ? 'border-ink font-bold text-ink' : 'border-transparent font-semibold text-mute hover:text-ink',
                )
              }
            >
              {item.label}
            </NavLink>
          ),
        )}
      </nav>
      <div className="ml-auto flex items-center gap-3">
        {right}
        <Link to="/profil" aria-label="Mon profil" title="Mon profil" className="rounded-full">
          <Avatar initials={user.initials} />
        </Link>
        <button
          type="button"
          aria-label="Se déconnecter"
          title="Se déconnecter"
          onClick={() => {
            signOut()
            navigate('/connexion')
          }}
          className="flex size-11 items-center justify-center rounded-full bg-cream hover:bg-line"
        >
          <LogOut size={18} aria-hidden />
        </button>
      </div>
    </header>
  )
}
