import { AnimatePresence, motion } from 'framer-motion'
import { Eye, Lock, LogOut, Search } from 'lucide-react'
import { useEffect, useMemo, useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../../auth/AuthContext'
import { Avatar, Button, Logo, Pill, SlaBar, StatusPill } from '../../components/ui'
import { cx, formatSla, slaTextClass, statusLabel } from '../../lib/format'
import { listTickets, revealContact, sendMessage, updateTicket, USE_MOCK } from '../../lib/api'
import { richText } from '../../lib/richText'
import type { Ticket, TicketStatus } from '../../lib/types'

type Queue = 'mine' | 'unassigned' | 'late' | 'security'

const queues: { id: Queue; label: string; test: (t: Ticket, me: string) => boolean; alert?: boolean }[] = [
  { id: 'mine', label: 'Mes tickets', test: (t, me) => t.assignee === me },
  { id: 'unassigned', label: 'Non assignés', test: (t) => !t.assignee },
  { id: 'late', label: 'SLA dépassé', test: (t) => t.slaMinutesLeft < 0, alert: true },
  { id: 'security', label: 'Sécurité', test: (t) => t.category === 'Sécurité' },
]

const incoming: Ticket = {
  id: 1057, ref: '#HD-1057', title: 'Je ne reçois plus le code de vérification par SMS',
  status: 'nouveau', priority: 'haute', category: 'Compte', containsPersonalData: true,
  clientName: 'S. Ben Ali', clientEmailMasked: 's••••@ex•••.tn', clientPhoneMasked: '+216 •• ••• •88',
  slaMinutesLeft: 60, slaTotalMinutes: 60, slaDeadline: '21:40', updatedLabel: 'à l’instant', messages: [],
}

const quickReplies = [
  'Bonjour, je prends votre demande en charge.',
  'Pouvez-vous me préciser l’heure à laquelle le problème est apparu ?',
  'Le problème est corrigé de notre côté, pouvez-vous réessayer ?',
]

export default function AgentInbox() {
  const { user, signOut } = useAuth()
  const navigate = useNavigate()
  const me = user?.name ?? ''
  const [tickets, setTickets] = useState<Ticket[]>([])
  const [queue, setQueue] = useState<Queue | 'all'>('all')
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const [query, setQuery] = useState('')
  const [newId, setNewId] = useState<number | null>(null)

  useEffect(() => {
    if (!user) return
    listTickets('agent', user.name).then((list) => {
      setTickets(list)
      setSelectedId(list.find((t) => t.slaMinutesLeft < 0 && t.assignee === user.name)?.id ?? list[0]?.id ?? null)
    })
    if (USE_MOCK) {
      // Démo : un nouveau ticket arrive quelques secondes après l'ouverture
      const timer = setTimeout(() => {
        setTickets((all) => (all.some((t) => t.id === incoming.id) ? all : [incoming, ...all]))
        setNewId(incoming.id)
      }, 2500)
      return () => clearTimeout(timer)
    }
    // Backend réel : on interroge l'API toutes les 15 s et on signale les nouveaux tickets.
    const poll = setInterval(() => {
      listTickets('agent', user.name).then((list) =>
        setTickets((all) => {
          const added = list.filter((t) => !all.some((a) => a.id === t.id))
          if (added.length) setNewId(added[0].id)
          return [...added, ...all.map((t) => list.find((x) => x.id === t.id) ?? t)]
        }),
      )
    }, 15_000)
    return () => clearInterval(poll)
  }, [user])

  // Avec le vrai backend, la recherche est faite par l'API (requête paramétrée côté serveur).
  useEffect(() => {
    if (USE_MOCK || !user) return
    const timer = setTimeout(() => {
      listTickets('agent', user.name, query).then((list) =>
        setTickets((all) => {
          const fresh = new Map(list.map((t) => [t.id, t]))
          return query ? list : all.map((t) => fresh.get(t.id) ?? t).concat(list.filter((t) => !all.some((a) => a.id === t.id)))
        }),
      )
    }, 300)
    return () => clearTimeout(timer)
  }, [query, user])

  const visible = useMemo(() => {
    const q = queue === 'all' ? null : queues.find((x) => x.id === queue)
    const needle = query.trim().toLowerCase()
    return tickets
      .filter((t) => (q ? q.test(t, me) : true))
      .filter((t) => !needle || t.title.toLowerCase().includes(needle) || t.ref.toLowerCase().includes(needle))
      .sort((a, b) => (a.id === newId ? -1 : b.id === newId ? 1 : a.slaMinutesLeft - b.slaMinutesLeft))
  }, [tickets, queue, query, me, newId])

  const selected = tickets.find((t) => t.id === selectedId) ?? null
  const update = (id: number, patch: Partial<Ticket>) => setTickets((all) => all.map((t) => (t.id === id ? { ...t, ...patch } : t)))

  return (
    <div className="flex min-h-screen flex-wrap">
      <nav aria-label="Files de tickets" className="flex max-w-full flex-[1_1_220px] flex-col gap-0.5 border-r border-line bg-white px-3 py-[18px]">
        <div className="flex items-center gap-2 px-2 pb-[18px]">
          <Logo />
          <Pill className="ml-auto bg-progress-bg text-progress-fg">Agent</Pill>
        </div>
        <span className="px-2.5 pt-2 pb-1 text-xs font-bold text-mute">FILES</span>
        {[{ id: 'all' as const, label: 'Tous les tickets', test: () => true, alert: false }, ...queues].map((q) => {
          const n = tickets.filter((t) => q.test(t, me)).length
          return (
            <button
              key={q.id}
              type="button"
              aria-pressed={queue === q.id}
              onClick={() => setQueue(q.id)}
              className={cx('flex min-h-10 items-center gap-2 rounded-[10px] px-2.5 text-left text-sm hover:bg-cream', queue === q.id ? 'bg-cream font-bold' : 'font-medium text-body')}
            >
              {q.label}
              <span className={cx('ml-auto rounded-full px-2 py-0.5 text-[11.5px] font-bold', q.alert && n ? 'bg-brand text-white' : 'bg-line-soft')}>{n}</span>
            </button>
          )
        })}
        <span className="px-2.5 pt-4 pb-1 text-xs font-bold text-mute">ÉQUIPE EN LIGNE</span>
        <div className="flex gap-2 px-2.5 py-1">
          {['OA', 'SB', 'HC'].map((i, k) => (
            <span key={i} className={cx('rounded-full', k < 2 && 'outline-2 outline-offset-2 outline-[#34D399]')}>
              <Avatar initials={i} size={32} />
            </span>
          ))}
        </div>
        <div className="mt-auto flex items-center gap-2.5 rounded-2xl bg-cream p-3">
          <Link to="/profil" className="flex items-center gap-2.5 text-ink no-underline" title="Mon profil">
            <Avatar initials={user?.initials ?? '?'} size={34} />
            <span className="text-sm font-semibold">{me}</span>
          </Link>
          <button
            type="button"
            aria-label="Se déconnecter"
            title="Se déconnecter"
            onClick={() => {
              signOut()
              navigate('/connexion')
            }}
            className="ml-auto flex size-9 items-center justify-center rounded-full hover:bg-line"
          >
            <LogOut size={16} aria-hidden />
          </button>
        </div>
      </nav>

      <section className="flex min-w-0 flex-[1_1_420px] flex-col border-r border-line bg-white">
        <div className="flex flex-col gap-3 border-b border-line px-5 pt-[18px] pb-3">
          <div className="flex items-baseline gap-2.5">
            <h1 className="m-0 text-[22px] font-extrabold tracking-tight">
              {queue === 'all' ? 'Tous les tickets' : queues.find((q) => q.id === queue)?.label}
            </h1>
            <span className="text-[13px] text-mute">triés par échéance SLA</span>
          </div>
          <label className="flex min-h-[42px] items-center gap-2.5 rounded-full bg-cream px-3.5 text-sm text-mute focus-within:bg-white focus-within:ring-1 focus-within:ring-ash">
            <Search size={16} aria-hidden />
            <span className="sr-only">Rechercher</span>
            <input
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Rechercher par numéro, sujet…"
              className="min-w-0 flex-1 border-0 bg-transparent text-ink outline-none"
            />
          </label>
        </div>
        <ul className="m-0 list-none p-0">
          <AnimatePresence initial={false}>
            {visible.map((t) => (
              <motion.li
                key={t.id}
                layout
                initial={{ opacity: 0, height: 0, backgroundColor: '#FDE2E4' }}
                animate={{ opacity: 1, height: 'auto', backgroundColor: t.id === selectedId ? '#FBFBF9' : '#FFFFFF' }}
                exit={{ opacity: 0, height: 0 }}
                transition={{ duration: 0.45, ease: [0.2, 0.8, 0.2, 1], backgroundColor: { duration: t.id === newId ? 2.2 : 0.2 } }}
                className="overflow-hidden border-b border-line"
              >
                <button
                  type="button"
                  onClick={() => {
                    setSelectedId(t.id)
                    if (t.id === newId) setNewId(null)
                  }}
                  aria-current={t.id === selectedId}
                  className={cx('flex w-full flex-col gap-2 px-5 py-3.5 text-left hover:bg-cream', t.id === selectedId && 'shadow-[inset_3px_0_0_#111]')}
                >
                  <span className="flex items-center gap-2">
                    {t.id === newId ? (
                      <span className="flex items-center gap-1.5 text-xs font-bold text-brand">
                        <motion.span className="size-2 rounded-full bg-brand" animate={{ opacity: [1, 0.3, 1] }} transition={{ repeat: Infinity, duration: 1.4 }} />
                        Nouveau · à l’instant
                      </span>
                    ) : (
                      <StatusPill status={t.status} />
                    )}
                    <span className={cx('text-[11.5px] font-bold', t.priority === 'haute' ? 'text-brand' : 'text-mute')}>
                      {t.priority === 'haute' ? 'Haute' : t.priority === 'moyenne' ? 'Moyenne' : 'Basse'}
                    </span>
                    {t.containsPersonalData && <Lock size={13} strokeWidth={2.6} className="text-waiting-fg" aria-label="Contient des données personnelles" />}
                    <span className="ml-auto font-mono text-[11px] text-mute">{t.ref}</span>
                  </span>
                  <span className="text-[14.5px] leading-snug font-semibold">{t.title}</span>
                  <span className="flex items-center gap-2.5">
                    <SlaBar minutesLeft={t.slaMinutesLeft} total={t.slaTotalMinutes} height={5} />
                    <span className={cx('min-w-16 text-right text-xs font-bold', slaTextClass(t.slaMinutesLeft))}>{formatSla(t.slaMinutesLeft)}</span>
                  </span>
                </button>
              </motion.li>
            ))}
          </AnimatePresence>
          {visible.length === 0 && <li className="p-8 text-center text-sm text-mute">Aucun ticket dans cette file.</li>}
        </ul>
      </section>

      <AnimatePresence mode="wait">
        {selected && (
          <motion.main
            key={selected.id}
            initial={{ opacity: 0, x: 14 }}
            animate={{ opacity: 1, x: 0 }}
            exit={{ opacity: 0 }}
            transition={{ duration: 0.22 }}
            className="flex min-w-0 flex-[999_1_480px] flex-col gap-4 px-6 py-5"
          >
            <AgentTicket ticket={selected} me={me} onUpdate={(p) => update(selected.id, p)} />
          </motion.main>
        )}
      </AnimatePresence>
    </div>
  )
}

function AgentTicket({ ticket, me, onUpdate }: { ticket: Ticket; me: string; onUpdate: (p: Partial<Ticket>) => void }) {
  const [contact, setContact] = useState<{ email: string; phone: string } | null>(null)
  const [revealing, setRevealing] = useState(false)
  const [mode, setMode] = useState<'reply' | 'note'>('reply')
  const [text, setText] = useState('')
  const [toast, setToast] = useState('')

  const flash = (msg: string) => {
    setToast(msg)
    setTimeout(() => setToast(''), 2600)
  }

  const reveal = async () => {
    setRevealing(true)
    setContact(await revealContact(ticket.id, me))
    setRevealing(false)
    flash('Consultation inscrite au journal d’audit')
  }

  const { user } = useAuth()

  const send = async (e: FormEvent) => {
    e.preventDefault()
    if (!text.trim() || !user) return
    try {
      const msg = await sendMessage(ticket.id, user, text.trim(), { internal: mode === 'note' })
      onUpdate({
        messages: [...ticket.messages, msg],
        ...(mode === 'reply' && ticket.status !== 'resolu' ? { status: 'en_attente' as TicketStatus } : {}),
        ...(!ticket.assignee ? { assignee: me } : {}),
      })
      setText('')
      flash(mode === 'note' ? 'Note interne ajoutée' : 'Réponse envoyée · ticket « En attente »')
    } catch (err) {
      flash(err instanceof Error ? err.message : 'Envoi impossible.')
    }
  }

  const patch = async (p: { status?: TicketStatus; assignToMe?: true }, message: string) => {
    try {
      const fresh = await updateTicket(ticket.id, p)
      onUpdate(fresh ?? { ...(p.status ? { status: p.status } : {}), ...(p.assignToMe ? { assignee: me, status: 'en_cours' as TicketStatus } : {}) })
      flash(message)
    } catch (err) {
      flash(err instanceof Error ? err.message : 'Action impossible.')
    }
  }


  return (
    <>
      <div className="flex flex-wrap items-center gap-2">
        <span className="font-mono text-xs text-mute">{ticket.ref}</span>
        {ticket.slaMinutesLeft < 0 ? (
          <Pill className="bg-brand-soft text-brand-ink">SLA dépassé · {formatSla(-ticket.slaMinutesLeft)}</Pill>
        ) : (
          <Pill>SLA · {formatSla(ticket.slaMinutesLeft)}</Pill>
        )}
        <label className="ml-auto flex items-center gap-2 text-[13px] font-bold">
          <span className="sr-only">Statut</span>
          <select
            value={ticket.status}
            onChange={(e) => {
              const st = e.target.value as TicketStatus
              void patch({ status: st }, `Statut : ${statusLabel[st]}`)
            }}
            className="min-h-[38px] rounded-xl border-0 bg-cream px-3 font-bold"
          >
            {(Object.keys(statusLabel) as TicketStatus[]).map((s) => (
              <option key={s} value={s}>{statusLabel[s]}</option>
            ))}
          </select>
        </label>
        {!ticket.assignee && (
          <Button onClick={() => void patch({ assignToMe: true }, 'Ticket pris en charge')} className="min-h-[38px] rounded-xl">
            Prendre en charge
          </Button>
        )}
      </div>
      <h2 className="m-0 text-[26px] leading-tight font-extrabold tracking-[-0.8px]">{ticket.title}</h2>

      <div className="flex flex-wrap items-center gap-3 rounded-2xl border border-line bg-white p-4">
        <Avatar initials={ticket.clientName.split(/[\s.]+/).filter(Boolean).map((w) => w[0]).join('').slice(0, 2)} size={44} />
        <div className="flex min-w-[200px] flex-1 flex-col gap-1">
          <span className="font-bold">{ticket.clientName} <span className="text-[13px] font-medium text-mute">· {ticket.category}</span></span>
          <span className="flex flex-wrap gap-3 font-mono text-[13px] text-body">
            <AnimatePresence mode="wait">
              <motion.span key={contact ? 'c' : 'm'} initial={{ opacity: 0, y: 4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }} className="flex flex-wrap gap-3">
                <span>{contact?.email ?? ticket.clientEmailMasked}</span>
                <span>{contact?.phone ?? ticket.clientPhoneMasked}</span>
              </motion.span>
            </AnimatePresence>
          </span>
        </div>
        {!contact && (
          <Button onClick={reveal} disabled={revealing} className="min-h-[38px] rounded-xl bg-waiting-bg text-[12.5px] text-waiting-fg hover:bg-[#E2DCF7]">
            <Eye size={14} aria-hidden /> {revealing ? 'Vérification…' : 'Afficher · inscrit à l’audit'}
          </Button>
        )}
      </div>

      <div className="flex flex-col gap-2.5" aria-live="polite">
        {ticket.messages.length === 0 && <p className="text-sm text-mute">Aucun échange pour l’instant.</p>}
        <AnimatePresence initial={false}>
          {ticket.messages.map((m) =>
            m.internal ? (
              <motion.div key={m.id} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} className="flex gap-2.5 rounded-2xl border border-dashed border-[#E8C27A] bg-[#FFF8E8] px-3.5 py-3 text-sm leading-normal text-progress-fg">
                <Lock size={16} className="mt-0.5 shrink-0" aria-hidden />
                <span><b>Note interne · {m.author} · {m.at}</b> — {m.body}</span>
              </motion.div>
            ) : (
              <motion.div
                key={m.id}
                initial={{ opacity: 0, y: 8 }}
                animate={{ opacity: 1, y: 0 }}
                className={cx(
                  'max-w-[80%] px-3.5 py-3 text-[14.5px] leading-normal whitespace-pre-wrap',
                  m.role === 'client' ? 'self-start rounded-[16px_16px_16px_4px] border border-line bg-white' : 'self-end rounded-[16px_16px_4px_16px] bg-ink text-white',
                )}
              >
                <b className={cx('mb-0.5 block text-xs', m.role === 'client' ? 'text-mute' : 'text-white/70')}>{m.author} · {m.at}</b>
                <span dangerouslySetInnerHTML={{ __html: richText(m.body) }} />
              </motion.div>
            ),
          )}
        </AnimatePresence>
      </div>

      <form onSubmit={send} className={cx('mt-auto overflow-hidden rounded-2xl border bg-white', mode === 'note' ? 'border-[#E8C27A]' : 'border-line-strong')}>
        <div role="tablist" className="flex gap-1 px-2 pt-2">
          {(['reply', 'note'] as const).map((m) => (
            <button
              key={m}
              type="button"
              role="tab"
              aria-selected={mode === m}
              onClick={() => setMode(m)}
              className={cx('relative min-h-[38px] px-3.5 text-[13px]', mode === m ? 'font-bold' : 'font-semibold text-mute')}
            >
              {m === 'reply' ? 'Répondre au client' : 'Note interne'}
              {mode === m && <motion.span layoutId="tab-line" className="absolute inset-x-0 bottom-0 h-[3px] bg-ink" />}
            </button>
          ))}
        </div>
        <label htmlFor="agent-reply" className="sr-only">{mode === 'reply' ? 'Réponse au client' : 'Note interne'}</label>
        <textarea
          id="agent-reply"
          rows={3}
          value={text}
          maxLength={4000}
          onChange={(e) => setText(e.target.value)}
          placeholder={mode === 'reply' ? 'Votre réponse, visible par le client…' : 'Visible uniquement par l’équipe…'}
          className={cx('block w-full resize-none border-0 border-t border-line px-4 py-3 text-[14.5px] leading-normal outline-none', mode === 'note' && 'bg-[#FFFCF4]')}
        />
        <div className="flex flex-wrap items-center gap-2 border-t border-line bg-page px-3 py-2.5">
          {mode === 'reply' &&
            quickReplies.map((q) => (
              <button key={q} type="button" onClick={() => setText(q)} className="min-h-9 max-w-[220px] truncate rounded-full bg-cream px-3 text-[12.5px] font-bold hover:bg-line" title={q}>
                {q}
              </button>
            ))}
          <Button type="submit" variant={mode === 'reply' ? 'primary' : 'dark'} className="ml-auto rounded-xl">
            {mode === 'reply' ? 'Envoyer' : 'Ajouter la note'}
          </Button>
        </div>
      </form>

      <AnimatePresence>
        {toast && (
          <motion.div
            role="status"
            initial={{ opacity: 0, y: 16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: 16 }}
            className="fixed right-6 bottom-6 z-10 rounded-2xl bg-ink px-4 py-3 text-sm font-semibold text-white shadow-[0_0_16px_rgba(0,0,0,.18)]"
          >
            {toast}
          </motion.div>
        )}
      </AnimatePresence>
    </>
  )
}
