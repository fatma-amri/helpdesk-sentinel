import { AnimatePresence, motion } from 'framer-motion'
import { Download, Eye, KeyRound, ListChecks, LogIn, Search, ShieldAlert, UserCog, UserX } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import { AppHeader } from '../../components/AppHeader'
import { Button, Pill } from '../../components/ui'
import { listAudit } from '../../lib/api'
import { cx } from '../../lib/format'
import { navByRole } from '../../lib/routes'
import type { AuditAction, AuditEntry } from '../../lib/types'

const actionInfo: Record<AuditAction, { label: string; icon: typeof Eye; tone: string }> = {
  'contact.reveal': { label: 'Donnée personnelle affichée', icon: Eye, tone: 'bg-waiting-bg text-waiting-fg' },
  'user.role_change': { label: 'Rôle modifié', icon: UserCog, tone: 'bg-progress-bg text-progress-fg' },
  'user.block': { label: 'Compte bloqué', icon: UserX, tone: 'bg-brand-soft text-brand-ink' },
  'user.unblock': { label: 'Compte débloqué', icon: UserX, tone: 'bg-done-bg text-done-fg' },
  'auth.login': { label: 'Connexion', icon: LogIn, tone: 'bg-cream' },
  'auth.login_failed': { label: 'Connexion refusée', icon: ShieldAlert, tone: 'bg-brand-soft text-brand-ink' },
  'ticket.export': { label: 'Export de données', icon: Download, tone: 'bg-new-bg text-new-fg' },
  'profile.update': { label: 'Profil modifié', icon: KeyRound, tone: 'bg-cream' },
  'incident.step': { label: 'Étape d’incident validée', icon: ListChecks, tone: 'bg-progress-bg text-progress-fg' },
}
const unknownAction = { label: 'Action', icon: ListChecks, tone: 'bg-cream' }

const filters: { id: 'all' | 'pii' | 'access' | 'auth'; label: string; actions?: AuditAction[] }[] = [
  { id: 'all', label: 'Tout' },
  { id: 'pii', label: 'Données personnelles', actions: ['contact.reveal', 'ticket.export'] },
  { id: 'access', label: 'Droits d’accès', actions: ['user.role_change', 'user.block', 'user.unblock'] },
  { id: 'auth', label: 'Connexions', actions: ['auth.login', 'auth.login_failed'] },
]

/** Un compte du personnel (agent/admin) utilisé depuis l'extérieur du réseau interne est suspect. */
const isInternal = (ip: string) => /^(::ffff:)?(10\.|127\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)|^::1$/.test(ip)
const isSuspicious = (e: AuditEntry) => !isInternal(e.ip) && e.actorRole !== 'client'

export default function Audit() {
  const [entries, setEntries] = useState<AuditEntry[] | null>(null)
  const [filter, setFilter] = useState<(typeof filters)[number]['id']>('all')
  const [query, setQuery] = useState('')
  const [open, setOpen] = useState<number | null>(null)

  useEffect(() => {
    listAudit().then(setEntries)
  }, [])

  const visible = useMemo(() => {
    const f = filters.find((x) => x.id === filter)
    const q = query.trim().toLowerCase()
    return (entries ?? []).filter(
      (e) => (!f?.actions || f.actions.includes(e.action)) && (!q || [e.actor, e.target, e.ip, e.correlationId].some((v) => v.toLowerCase().includes(q))),
    )
  }, [entries, filter, query])

  const exportCsv = () => {
    const rows = [['heure', 'acteur', 'rôle', 'action', 'cible', 'ip', 'corrélation'], ...visible.map((e) => [e.at, e.actor, e.actorRole, e.action, e.target, e.ip, e.correlationId])]
    // Échappe les guillemets et neutralise les formules (=, +, -, @) pour éviter l'injection CSV
    const csv = rows.map((r) => r.map((v) => `"${String(v).replace(/^([=+\-@])/, "'$1").replace(/"/g, '""')}"`).join(';')).join('\n')
    const a = document.createElement('a')
    a.href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
    a.download = 'journal-audit.csv'
    a.click()
    URL.revokeObjectURL(a.href)
  }

  return (
    <div className="min-h-screen">
      <AppHeader nav={navByRole.admin} />
      <main className="mx-auto flex max-w-[1320px] flex-col gap-6 px-6 pt-7 pb-14">
        <div className="flex flex-wrap items-end gap-4">
          <div className="flex flex-col gap-1.5">
            <h1 className="m-0 text-[40px] leading-[1.1] font-extrabold tracking-[-1.2px]">Journal d’audit</h1>
            <p className="m-0 text-[15px] text-body">Qui a fait quoi, sur quoi, depuis où. Les entrées ne peuvent être ni modifiées ni supprimées.</p>
          </div>
          <Button onClick={exportCsv} className="ml-auto" disabled={!entries}>
            <Download size={16} aria-hidden /> Exporter (CSV)
          </Button>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          {filters.map((f) => (
            <button
              key={f.id}
              type="button"
              aria-pressed={filter === f.id}
              onClick={() => setFilter(f.id)}
              className={cx('relative min-h-10 rounded-full px-4 text-sm font-bold', filter === f.id ? 'text-white' : 'bg-cream hover:bg-line')}
            >
              {filter === f.id && <motion.span layoutId="audit-filter" className="absolute inset-0 rounded-full bg-ink" transition={{ type: 'spring', stiffness: 500, damping: 35 }} />}
              <span className="relative">{f.label}</span>
            </button>
          ))}
          <label className="ml-auto flex min-h-11 w-full max-w-sm items-center gap-2.5 rounded-full bg-cream px-4 text-sm focus-within:bg-white focus-within:ring-1 focus-within:ring-ash">
            <Search size={16} className="text-mute" aria-hidden />
            <span className="sr-only">Rechercher dans le journal</span>
            <input value={query} onChange={(e) => setQuery(e.target.value)} placeholder="Personne, cible, IP, identifiant…" className="min-w-0 flex-1 border-0 bg-transparent outline-none" />
          </label>
        </div>

        <ol className="m-0 flex list-none flex-col gap-2 p-0">
          {!entries && [0, 1, 2, 3, 4].map((i) => <li key={i} className="h-[68px] animate-pulse rounded-2xl bg-cream" />)}
          <AnimatePresence initial={false}>
            {visible.map((e, i) => {
              const info = actionInfo[e.action] ?? { ...unknownAction, label: e.action }
              const Icon = info.icon
              const ext = isSuspicious(e)
              return (
                <motion.li
                  key={e.id}
                  layout
                  initial={{ opacity: 0, y: 10 }}
                  animate={{ opacity: 1, y: 0, transition: { delay: Math.min(i, 8) * 0.04 } }}
                  exit={{ opacity: 0, height: 0 }}
                  className="overflow-hidden rounded-2xl border border-line bg-white"
                >
                  <button
                    type="button"
                    aria-expanded={open === e.id}
                    onClick={() => setOpen(open === e.id ? null : e.id)}
                    className="grid w-full grid-cols-[60px_40px_minmax(0,1fr)_130px] items-center gap-3 px-5 py-3.5 text-left hover:bg-page sm:grid-cols-[60px_40px_minmax(0,1fr)_220px_130px]"
                  >
                    <span className="font-mono text-xs text-mute">{e.at}</span>
                    <span className={cx('flex size-9 items-center justify-center rounded-full', info.tone)}><Icon size={16} aria-hidden /></span>
                    <span className="flex min-w-0 flex-col">
                      <span className="truncate text-sm font-bold">{info.label}</span>
                      <span className="truncate text-[13px] text-body">{e.target}</span>
                    </span>
                    <span className="hidden min-w-0 flex-col sm:flex">
                      <span className="truncate text-sm font-semibold">{e.actor}</span>
                      <span className="text-xs text-mute">{e.actorRole}</span>
                    </span>
                    <Pill className={cx('justify-self-end font-mono', ext ? 'bg-brand-soft text-brand-ink' : 'bg-cream')}>{e.ip}</Pill>
                  </button>
                  <AnimatePresence>
                    {open === e.id && (
                      <motion.div initial={{ height: 0 }} animate={{ height: 'auto' }} exit={{ height: 0 }} className="overflow-hidden">
                        <dl className="m-0 grid grid-cols-[repeat(auto-fit,minmax(180px,1fr))] gap-3 border-t border-line-soft bg-page px-5 py-4 text-[13px]">
                          <div><dt className="text-xs text-mute">Identifiant de corrélation</dt><dd className="m-0 font-mono">{e.correlationId}</dd></div>
                          <div><dt className="text-xs text-mute">Acteur</dt><dd className="m-0">{e.actor} ({e.actorRole})</dd></div>
                          <div><dt className="text-xs text-mute">Origine</dt><dd className="m-0">{isInternal(e.ip) ? 'Réseau interne' : ext ? 'Externe — compte du personnel, à vérifier' : 'Externe (client)'}</dd></div>
                          <div><dt className="text-xs text-mute">Retrouver dans Loki</dt><dd className="m-0 font-mono">{`{app="helpdesk"} |= "${e.correlationId}"`}</dd></div>
                        </dl>
                      </motion.div>
                    )}
                  </AnimatePresence>
                </motion.li>
              )
            })}
          </AnimatePresence>
          {entries && visible.length === 0 && <li className="rounded-2xl bg-cream p-8 text-center text-sm text-mute">Aucune entrée pour ce filtre.</li>}
        </ol>
      </main>
    </div>
  )
}
