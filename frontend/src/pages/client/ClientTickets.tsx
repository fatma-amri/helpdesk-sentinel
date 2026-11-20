import { AnimatePresence, motion } from 'framer-motion'
import { Check, FileText, Lock, Paperclip, X } from 'lucide-react'
import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../auth/AuthContext'
import { navByRole } from '../../lib/routes'
import { AppHeader } from '../../components/AppHeader'
import { Avatar, Button, Pill, PersonalDataBadge, SlaBar, StatusPill, Stepper, TypingDots } from '../../components/ui'
import { cx, formatSla, stagger } from '../../lib/format'
import { listTickets, sendMessage } from '../../lib/api'
import type { Message, Ticket } from '../../lib/types'

const ALLOWED = ['application/pdf', 'image/png', 'image/jpeg']
const MAX_BYTES = 5 * 1024 * 1024

const stepIndex = { nouveau: 0, en_cours: 1, en_attente: 1, resolu: 2 } as const

export default function ClientTickets() {
  const { user } = useAuth()
  const [tickets, setTickets] = useState<Ticket[] | null>(null)
  const [selectedId, setSelectedId] = useState<number | null>(null)
  const [filter, setFilter] = useState<'open' | 'closed'>('open')

  useEffect(() => {
    if (!user) return
    listTickets('client', user.name).then((list) => {
      setTickets(list)
      setSelectedId(list.find((t) => t.status !== 'resolu')?.id ?? list[0]?.id ?? null)
    })
  }, [user])

  const open = tickets?.filter((t) => t.status !== 'resolu') ?? []
  const closed = tickets?.filter((t) => t.status === 'resolu') ?? []
  const visible = filter === 'open' ? open : closed
  const selected = tickets?.find((t) => t.id === selectedId) ?? null

  const addMessage = (m: Message) =>
    setTickets((all) => all?.map((t) => (t.id === selectedId ? { ...t, messages: [...t.messages, m] } : t)) ?? null)

  return (
    <div className="min-h-screen">
      <AppHeader
        nav={navByRole.client}
        right={
          <>
            <Pill className="hidden bg-done-bg text-done-fg sm:inline-flex">
              <Lock size={12} strokeWidth={3} aria-hidden /> Session sécurisée
            </Pill>
            <Link to="/client/nouveau" className="inline-flex min-h-11 items-center rounded-2xl bg-brand px-4 text-sm font-bold text-white no-underline hover:bg-brand-hover">Nouveau ticket</Link>
          </>
        }
      />

      <div className="mx-auto flex max-w-[1320px] flex-wrap items-start gap-6 p-6">
        <aside className="flex max-w-full min-w-0 flex-[1_1_320px] flex-col gap-3">
          <div className="flex items-baseline justify-between">
            <h2 className="m-0 text-[22px] font-extrabold tracking-tight">Mes tickets</h2>
            <span className="text-[13px] text-mute">{tickets?.length ?? '…'} au total</span>
          </div>
          <div className="flex gap-1.5">
            {(['open', 'closed'] as const).map((f) => (
              <button
                key={f}
                type="button"
                aria-pressed={filter === f}
                onClick={() => setFilter(f)}
                className={cx('min-h-9 rounded-full px-3.5 text-[13px] font-bold', filter === f ? 'bg-ink text-white' : 'bg-cream hover:bg-line')}
              >
                {f === 'open' ? `Ouverts · ${open.length}` : `Résolus · ${closed.length}`}
              </button>
            ))}
          </div>

          {!tickets ? (
            [0, 1, 2].map((i) => <div key={i} className="h-24 animate-pulse rounded-2xl bg-cream" />)
          ) : (
            <motion.ul key={filter} variants={stagger.container} initial="hidden" animate="show" className="m-0 flex list-none flex-col gap-3 p-0">
              {visible.map((t) => (
                <motion.li key={t.id} variants={stagger.item}>
                  <button
                    type="button"
                    onClick={() => setSelectedId(t.id)}
                    aria-current={t.id === selectedId}
                    className={cx(
                      'flex w-full flex-col gap-2 rounded-2xl px-4 py-3.5 text-left transition-colors hover:bg-cream',
                      t.id === selectedId ? 'border-2 border-ink bg-white' : 'border border-line',
                    )}
                  >
                    <span className="flex items-center gap-2">
                      <StatusPill status={t.status} />
                      <span className="ml-auto font-mono text-[11px] text-mute">{t.ref}</span>
                    </span>
                    <span className="text-[15px] leading-snug font-semibold">{t.title}</span>
                    <span className="text-[12.5px] text-mute">{t.updatedLabel}</span>
                  </button>
                </motion.li>
              ))}
              {visible.length === 0 && <li className="rounded-2xl bg-cream p-6 text-center text-sm text-mute">Aucun ticket ici.</li>}
            </motion.ul>
          )}
        </aside>

        <AnimatePresence mode="wait">
          {selected && (
            <motion.main
              key={selected.id}
              initial={{ opacity: 0, x: 16 }}
              animate={{ opacity: 1, x: 0 }}
              exit={{ opacity: 0, x: -16 }}
              transition={{ duration: 0.25 }}
              className="flex min-w-0 flex-[999_1_560px] flex-col overflow-hidden rounded-[32px] border border-line bg-white"
            >
              <TicketDetail ticket={selected} onSend={addMessage} />
            </motion.main>
          )}
        </AnimatePresence>
      </div>
    </div>
  )
}

function TicketDetail({ ticket, onSend }: { ticket: Ticket; onSend: (m: Message) => void }) {
  const { user } = useAuth()
  const [text, setText] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [fileError, setFileError] = useState('')
  const fileRef = useRef<HTMLInputElement>(null)
  const isOpen = ticket.status !== 'resolu'

  const onFile = (e: ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0]
    e.target.value = ''
    if (!f) return
    // Premier filtre côté navigateur ; le serveur revérifie type réel, taille et antivirus.
    if (!ALLOWED.includes(f.type)) return setFileError('Format refusé : PDF, PNG ou JPG uniquement.')
    if (f.size > MAX_BYTES) return setFileError('Fichier trop lourd : 5 Mo maximum.')
    setFileError('')
    setFile(f)
  }

  const [sending, setSending] = useState(false)
  const [sendError, setSendError] = useState('')

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!user || (!text.trim() && !file)) return
    setSending(true)
    setSendError('')
    try {
      onSend(await sendMessage(ticket.id, user, text.trim(), { file }))
      setText('')
      setFile(null)
    } catch (err) {
      setSendError(err instanceof Error ? err.message : 'Envoi impossible.')
    } finally {
      setSending(false)
    }
  }

  return (
    <>
      <div className="flex flex-col gap-3.5 border-b border-line px-8 pt-7 pb-5">
        <div className="flex flex-wrap items-center gap-2">
          <span className="font-mono text-xs text-mute">{ticket.ref}</span>
          <StatusPill status={ticket.status} />
          <Pill>{ticket.category}</Pill>
          {ticket.containsPersonalData && <PersonalDataBadge />}
        </div>
        <h1 className="m-0 text-[30px] leading-[1.15] font-extrabold tracking-[-1px]">{ticket.title}</h1>
        <Stepper labels={['Reçu', 'Pris en charge', 'Résolu']} current={stepIndex[ticket.status]} />
        {isOpen && (
          <div className="flex flex-wrap items-center gap-3 rounded-2xl bg-cream px-4 py-3">
            <span className="text-[13px] font-semibold">Réponse garantie avant</span>
            <span className="text-[15px] font-extrabold">{ticket.slaDeadline}</span>
            <SlaBar minutesLeft={ticket.slaMinutesLeft} total={ticket.slaTotalMinutes} height={8} />
            <span className="text-[13px] text-mute">
              {ticket.slaMinutesLeft < 0 ? 'délai dépassé, un responsable est prévenu' : `reste ${formatSla(ticket.slaMinutesLeft)}`}
            </span>
          </div>
        )}
      </div>

      <div className="flex min-h-[260px] flex-col gap-4 bg-page px-8 py-6" aria-live="polite">
        {ticket.messages.length === 0 && (
          <p className="m-auto text-sm text-mute">Pas encore de message sur ce ticket.</p>
        )}
        <AnimatePresence initial>
          {ticket.messages
            .filter((m) => !m.internal)
            .map((m, i) => (
              <motion.div
                key={m.id}
                initial={{ opacity: 0, y: 10 }}
                animate={{ opacity: 1, y: 0 }}
                transition={{ delay: Math.min(i, 3) * 0.12 }}
                className={cx('flex max-w-[72%] gap-2.5', m.role === 'client' ? 'flex-col items-end self-end' : 'self-start')}
              >
                {m.role !== 'client' && <Avatar initials={m.authorInitials} size={36} />}
                <div className={cx('flex flex-col gap-1.5', m.role === 'client' && 'items-end')}>
                  <span className="text-xs text-mute">
                    {m.author}
                    {m.role === 'agent' && ' · Agent'} · {m.at}
                  </span>
                  {m.body && (
                    <div
                      className={cx(
                        'px-4 py-3.5 text-[15px] leading-normal whitespace-pre-wrap',
                        m.role === 'client' ? 'rounded-[16px_16px_4px_16px] bg-ink text-white' : 'rounded-[16px_16px_16px_4px] border border-line bg-white',
                      )}
                    >
                      {/* Texte rendu tel quel par React : pas d'injection HTML possible ici (v2) */}
                      {m.body}
                    </div>
                  )}
                  {m.attachment && (
                    <span className="flex items-center gap-2 rounded-xl border border-line bg-white px-3 py-2 text-[13px]">
                      <FileText size={16} aria-hidden /> {m.attachment.name} · {m.attachment.sizeKb} Ko
                      {m.attachment.scanned && (
                        <span className="flex items-center gap-1 text-xs font-semibold text-done-fg">
                          <Check size={12} strokeWidth={3} aria-hidden /> vérifié
                        </span>
                      )}
                    </span>
                  )}
                </div>
              </motion.div>
            ))}
        </AnimatePresence>
        {ticket.status === 'en_cours' && ticket.assignee && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} transition={{ delay: 0.6 }} className="flex items-center gap-2.5 self-start">
            <Avatar initials={ticket.assignee.split(' ').map((w) => w[0]).join('')} size={36} />
            <TypingDots label={`${ticket.assignee.split(' ')[0]} écrit`} />
          </motion.div>
        )}
      </div>

      {isOpen ? (
        <form onSubmit={submit} className="flex flex-col gap-2.5 border-t border-line px-6 pt-4 pb-6">
          <AnimatePresence>
            {file && (
              <motion.span
                initial={{ opacity: 0, y: 6 }}
                animate={{ opacity: 1, y: 0 }}
                exit={{ opacity: 0 }}
                className="flex items-center gap-2 self-start rounded-xl bg-cream px-3 py-2 text-[13px]"
              >
                <FileText size={15} aria-hidden /> {file.name}
                <button type="button" aria-label="Retirer le fichier" onClick={() => setFile(null)} className="rounded-full p-1 hover:bg-line">
                  <X size={14} aria-hidden />
                </button>
              </motion.span>
            )}
          </AnimatePresence>
          <div className="flex items-center gap-2.5 rounded-2xl border border-ash py-1.5 pr-1.5 pl-4 focus-within:border-ink">
            <label htmlFor="reply" className="sr-only">Votre message</label>
            <input
              id="reply"
              value={text}
              maxLength={4000}
              onChange={(e) => setText(e.target.value)}
              placeholder="Écrire un message…"
              className="min-h-11 min-w-0 flex-1 border-0 bg-transparent text-[15px] outline-none"
            />
            <input ref={fileRef} type="file" accept=".pdf,.png,.jpg,.jpeg" className="hidden" onChange={onFile} />
            <button
              type="button"
              aria-label="Joindre un fichier"
              onClick={() => fileRef.current?.click()}
              className="flex size-11 items-center justify-center rounded-full bg-cream hover:bg-line"
            >
              <Paperclip size={18} aria-hidden />
            </button>
            <Button type="submit" variant="primary" disabled={sending} className="rounded-xl px-5">{sending ? 'Envoi…' : 'Envoyer'}</Button>
          </div>
          <span className={cx('text-xs', fileError || sendError ? 'font-semibold text-brand' : 'text-mute')} role={fileError || sendError ? 'alert' : undefined}>
            {fileError || sendError || 'PDF, PNG ou JPG · 5 Mo max · chaque fichier est vérifié avant d’être partagé'}
          </span>
        </form>
      ) : (
        <p className="m-0 border-t border-line px-8 py-5 text-sm text-mute">Ce ticket est clos. Ouvrez un nouveau ticket si le problème revient.</p>
      )}
    </>
  )
}
