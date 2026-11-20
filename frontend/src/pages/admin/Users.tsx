import { AnimatePresence, motion } from 'framer-motion'
import { AlertTriangle, Search, ShieldCheck, ShieldOff } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { useAuth } from '../../auth/AuthContext'
import { AppHeader } from '../../components/AppHeader'
import { Avatar, Button, Pill } from '../../components/ui'
import { listUsers, setUserBlocked, setUserRole } from '../../lib/api'
import { cx, stagger } from '../../lib/format'
import { navByRole } from '../../lib/routes'
import type { ManagedUser, Role } from '../../lib/types'

const roleLabel: Record<Role, string> = { client: 'Client', agent: 'Agent', admin: 'Admin' }
const roleTone: Record<Role, string> = { client: 'bg-cream', agent: 'bg-progress-bg text-progress-fg', admin: 'bg-waiting-bg text-waiting-fg' }

interface Pending {
  user: ManagedUser
  role: Role
}

export default function Users() {
  const { user: me } = useAuth()
  const [users, setUsers] = useState<ManagedUser[] | null>(null)
  const [filter, setFilter] = useState<Role | 'all'>('all')
  const [query, setQuery] = useState('')
  const [pending, setPending] = useState<Pending | null>(null)
  const [toast, setToast] = useState('')

  const reload = () => listUsers().then(setUsers)
  useEffect(() => {
    reload()
  }, [])

  const flash = (m: string) => {
    setToast(m)
    setTimeout(() => setToast(''), 2400)
  }

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase()
    return (users ?? []).filter((u) => (filter === 'all' || u.role === filter) && (!q || u.name.toLowerCase().includes(q) || u.email.toLowerCase().includes(q)))
  }, [users, filter, query])

  const confirmRole = async () => {
    if (!pending || !me) return
    await setUserRole(pending.user.id, pending.role, me.name)
    setPending(null)
    await reload()
    flash(`Rôle de ${pending.user.name} : ${roleLabel[pending.role]} · inscrit à l’audit`)
  }

  const toggleBlock = async (u: ManagedUser) => {
    if (!me) return
    await setUserBlocked(u.id, u.status === 'actif', me.name)
    await reload()
    flash(`${u.name} ${u.status === 'actif' ? 'bloqué' : 'débloqué'}`)
  }

  const counts = (r: Role | 'all') => (users ?? []).filter((u) => r === 'all' || u.role === r).length

  return (
    <div className="min-h-screen">
      <AppHeader nav={navByRole.admin} />
      <main className="mx-auto flex max-w-[1320px] flex-col gap-6 px-6 pt-7 pb-14">
        <div className="flex flex-wrap items-end gap-4">
          <div className="flex flex-col gap-1.5">
            <h1 className="m-0 text-[40px] leading-[1.1] font-extrabold tracking-[-1.2px]">Utilisateurs & rôles</h1>
            <p className="m-0 text-[15px] text-body">Seul un administrateur peut changer un rôle. Chaque changement est inscrit au journal d’audit.</p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {(['all', 'client', 'agent', 'admin'] as const).map((r) => (
            <button
              key={r}
              type="button"
              aria-pressed={filter === r}
              onClick={() => setFilter(r)}
              className={cx('relative min-h-10 rounded-full px-4 text-sm font-bold', filter === r ? 'text-white' : 'bg-cream hover:bg-line')}
            >
              {filter === r && <motion.span layoutId="role-filter" className="absolute inset-0 rounded-full bg-ink" transition={{ type: 'spring', stiffness: 500, damping: 35 }} />}
              <span className="relative">{r === 'all' ? 'Tous' : `${roleLabel[r]}s`} · {counts(r)}</span>
            </button>
          ))}
          <label className="ml-auto flex min-h-11 w-full max-w-sm items-center gap-2.5 rounded-full bg-cream px-4 text-sm focus-within:bg-white focus-within:ring-1 focus-within:ring-ash">
            <Search size={16} className="text-mute" aria-hidden />
            <span className="sr-only">Rechercher un utilisateur</span>
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Nom ou e-mail…" className="min-w-0 flex-1 border-0 bg-transparent outline-none" />
          </label>
        </div>

        <div className="overflow-x-auto rounded-[32px] border border-line bg-white">
          <table className="w-full min-w-[860px] border-collapse text-left text-sm">
            <thead>
              <tr className="border-b border-line text-xs text-mute">
                <th className="px-6 py-3.5 font-bold">Utilisateur</th>
                <th className="px-3 py-3.5 font-bold">Rôle</th>
                <th className="px-3 py-3.5 font-bold">Statut</th>
                <th className="px-3 py-3.5 font-bold">MFA</th>
                <th className="px-3 py-3.5 font-bold">Dernière connexion</th>
                <th className="px-6 py-3.5 text-right font-bold">Actions</th>
              </tr>
            </thead>
            {!users ? (
              <tbody>
                {[0, 1, 2, 3].map((i) => (
                  <tr key={i}><td colSpan={6} className="px-6 py-3"><div className="h-10 animate-pulse rounded-xl bg-cream" /></td></tr>
                ))}
              </tbody>
            ) : (
              <motion.tbody variants={stagger.container} initial="hidden" animate="show" key={filter + query}>
                {visible.map((u) => {
                  const trap = u.honeytoken ?? u.id === 99
                  const self = u.id === me?.id
                  return (
                    <motion.tr key={u.id} variants={stagger.item} className={cx('border-b border-line-soft last:border-0', trap && 'bg-brand-soft/40')}>
                      <td className="px-6 py-3">
                        <span className="flex items-center gap-3">
                          <Avatar initials={u.initials} size={36} />
                          <span className="flex flex-col">
                            <span className="font-bold">{u.name}{self && <span className="font-medium text-mute"> · vous</span>}</span>
                            <span className="font-mono text-xs text-mute">{u.email}</span>
                          </span>
                        </span>
                      </td>
                      <td className="px-3 py-3">
                        <label className="sr-only" htmlFor={`role-${u.id}`}>Rôle de {u.name}</label>
                        <select
                          id={`role-${u.id}`}
                          value={u.role}
                          disabled={self || trap}
                          onChange={(e) => setPending({ user: u, role: e.target.value as Role })}
                          className={cx('min-h-9 rounded-full border-0 px-3 text-xs font-bold disabled:opacity-70', roleTone[u.role])}
                        >
                          {(Object.keys(roleLabel) as Role[]).map((r) => <option key={r} value={r}>{roleLabel[r]}</option>)}
                        </select>
                      </td>
                      <td className="px-3 py-3">
                        {trap ? <Pill className="bg-brand text-white">Piège · honeytoken</Pill> : <Pill className={u.status === 'actif' ? 'bg-done-bg text-done-fg' : 'bg-brand-soft text-brand-ink'}>{u.status === 'actif' ? 'Actif' : 'Bloqué'}</Pill>}
                      </td>
                      <td className="px-3 py-3">
                        {u.mfa ? <span className="flex items-center gap-1 text-xs font-bold text-done-fg"><ShieldCheck size={14} aria-hidden /> Activée</span> : <span className="flex items-center gap-1 text-xs text-mute"><ShieldOff size={14} aria-hidden /> Non</span>}
                      </td>
                      <td className="px-3 py-3 text-[13px] text-body">{u.lastLogin}</td>
                      <td className="px-6 py-3 text-right">
                        {!self && !trap && (
                          <Button onClick={() => toggleBlock(u)} className={cx('min-h-9 rounded-xl text-xs', u.status === 'actif' ? '' : 'bg-done-bg text-done-fg hover:bg-[#B5E8CC]')}>
                            {u.status === 'actif' ? 'Bloquer' : 'Débloquer'}
                          </Button>
                        )}
                      </td>
                    </motion.tr>
                  )
                })}
                {visible.length === 0 && <tr><td colSpan={6} className="px-6 py-10 text-center text-mute">Aucun utilisateur trouvé.</td></tr>}
              </motion.tbody>
            )}
          </table>
        </div>
      </main>

      <AnimatePresence>
        {pending && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-20 flex items-center justify-center bg-black/50 p-6" onClick={() => setPending(null)}>
            <motion.div
              role="dialog"
              aria-modal="true"
              aria-labelledby="confirm-title"
              initial={{ scale: 0.94, y: 12 }}
              animate={{ scale: 1, y: 0 }}
              exit={{ scale: 0.96, opacity: 0 }}
              onClick={(e) => e.stopPropagation()}
              className="flex w-full max-w-md flex-col gap-4 rounded-[32px] bg-white p-8 shadow-[0_0_16px_rgba(0,0,0,.18)]"
            >
              <span className={cx('flex size-12 items-center justify-center rounded-full', pending.role === 'admin' ? 'bg-brand-soft text-brand' : 'bg-cream')}>
                <AlertTriangle size={22} aria-hidden />
              </span>
              <h2 id="confirm-title" className="m-0 text-[22px] font-extrabold tracking-tight">Changer le rôle de {pending.user.name} ?</h2>
              <p className="m-0 text-[15px] leading-normal text-body">
                <b>{roleLabel[pending.user.role]}</b> → <b>{roleLabel[pending.role]}</b>.{' '}
                {pending.role === 'admin' ? 'Cette personne aura accès à tous les comptes, aux journaux et à la sécurité.' : 'Ses accès changent dès sa prochaine requête.'}
              </p>
              <div className="flex justify-end gap-2">
                <Button onClick={() => setPending(null)}>Annuler</Button>
                <Button variant="primary" onClick={confirmRole}>Confirmer</Button>
              </div>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>

      <AnimatePresence>
        {toast && (
          <motion.div role="status" initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: 16 }} className="fixed right-6 bottom-6 z-10 rounded-2xl bg-ink px-4 py-3 text-sm font-semibold text-white shadow-[0_0_16px_rgba(0,0,0,.18)]">
            {toast}
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
