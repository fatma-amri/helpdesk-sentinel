import { AnimatePresence, motion } from 'framer-motion'
import { ArrowLeft, Check, FileText, Link2, Sparkles, UploadCloud, X } from 'lucide-react'
import { useMemo, useRef, useState, type DragEvent, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../../auth/AuthContext'
import { AppHeader } from '../../components/AppHeader'
import { Button, Pill } from '../../components/ui'
import { checkScreenshotUrl, createTicket, guessCategory } from '../../lib/api'
import { cx } from '../../lib/format'
import { navByRole } from '../../lib/routes'
import type { Category, Priority } from '../../lib/types'

const categories: Category[] = ['Facturation', 'Compte', 'Sécurité', 'Technique', 'Notifications']
const priorities: { id: Priority; label: string; hint: string }[] = [
  { id: 'basse', label: 'Basse', hint: 'Réponse sous 16 h' },
  { id: 'moyenne', label: 'Moyenne', hint: 'Réponse sous 4 h' },
  { id: 'haute', label: 'Haute', hint: 'Réponse sous 2 h' },
]

const articles: Record<Category, string[]> = {
  Facturation: ['Télécharger une facture', 'Comprendre un double prélèvement'],
  Compte: ['Réinitialiser son mot de passe', 'Compte bloqué après plusieurs essais'],
  Sécurité: ['Reconnaître un e-mail de phishing', 'Signaler un lien suspect'],
  Technique: ['Formats de pièces jointes acceptés', 'Vider le cache du navigateur'],
  Notifications: ['Gérer les notifications e-mail', 'Je ne reçois pas le code SMS'],
}

const ALLOWED = ['application/pdf', 'image/png', 'image/jpeg']
const MAX_BYTES = 5 * 1024 * 1024
const DESC_MAX = 2000

export default function NewTicket() {
  const { user } = useAuth()
  const navigate = useNavigate()
  const [title, setTitle] = useState('')
  const [category, setCategory] = useState<Category | null>(null)
  const [categoryTouched, setCategoryTouched] = useState(false)
  const [priority, setPriority] = useState<Priority>('moyenne')
  const [description, setDescription] = useState('')
  const [file, setFile] = useState<File | null>(null)
  const [fileError, setFileError] = useState('')
  const [dragging, setDragging] = useState(false)
  const [useUrl, setUseUrl] = useState(false)
  const [url, setUrl] = useState('')
  const [urlError, setUrlError] = useState('')
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState<string | null>(null)
  const fileRef = useRef<HTMLInputElement>(null)

  const guessed = useMemo(() => guessCategory(`${title} ${description}`), [title, description])
  const effectiveCategory = categoryTouched ? category : guessed ?? category

  const acceptFile = (f: File | undefined) => {
    if (!f) return
    // Premier filtre côté navigateur ; le serveur revérifie le type réel du fichier et le passe à l'antivirus.
    if (!ALLOWED.includes(f.type)) return setFileError('Format refusé : PDF, PNG ou JPG uniquement.')
    if (f.size > MAX_BYTES) return setFileError('Fichier trop lourd : 5 Mo maximum.')
    setFileError('')
    setFile(f)
  }

  const onDrop = (e: DragEvent) => {
    e.preventDefault()
    setDragging(false)
    acceptFile(e.dataTransfer.files?.[0])
  }

  const valid = title.trim().length >= 5 && description.trim().length >= 10 && !!effectiveCategory

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!user || !valid || !effectiveCategory) return
    if (useUrl && url) {
      const err = checkScreenshotUrl(url)
      if (err) return setUrlError(err)
    }
    setBusy(true)
    const t = await createTicket(
      { title: title.trim(), category: effectiveCategory, priority, description: description.trim(), file, screenshotUrl: useUrl ? url : undefined },
      user,
    )
    setBusy(false)
    setDone(t.ref)
    setTimeout(() => navigate('/client'), 1800)
  }

  return (
    <div className="min-h-screen">
      <AppHeader nav={navByRole.client} />

      <div className="mx-auto flex max-w-[1180px] flex-col gap-6 px-6 pt-6 pb-14">
        <Link to="/client" className="flex items-center gap-1.5 self-start text-sm font-semibold text-mute no-underline hover:text-ink">
          <ArrowLeft size={16} aria-hidden /> Mes tickets
        </Link>
        <div className="flex flex-col gap-1.5">
          <h1 className="m-0 text-[40px] leading-[1.1] font-extrabold tracking-[-1.2px]">Nouveau ticket</h1>
          <p className="m-0 text-body">Décrivez le problème : on le classe et on l’envoie à la bonne équipe.</p>
        </div>

        <div className="flex flex-wrap items-start gap-6">
          <form onSubmit={submit} noValidate className="flex min-w-0 flex-[999_1_560px] flex-col gap-6 rounded-[32px] border border-line bg-white p-8">
            <div className="flex flex-col gap-1.5">
              <label htmlFor="t-title" className="text-sm font-semibold">Sujet</label>
              <input
                id="t-title"
                value={title}
                maxLength={120}
                onChange={(e) => setTitle(e.target.value)}
                placeholder="Ex. : Impossible de télécharger ma facture"
                className="min-h-12 rounded-2xl border border-ash px-4 text-base outline-none focus:border-2 focus:border-ink"
              />
            </div>

            <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
              <legend className="mb-2 flex items-center gap-2 text-sm font-semibold">
                Catégorie
                <AnimatePresence>
                  {guessed && !categoryTouched && (
                    <motion.span initial={{ opacity: 0, scale: 0.9 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }}>
                      <Pill className="bg-new-bg text-new-fg"><Sparkles size={12} aria-hidden /> Classé automatiquement</Pill>
                    </motion.span>
                  )}
                </AnimatePresence>
              </legend>
              <div className="flex flex-wrap gap-2">
                {categories.map((c) => (
                  <button
                    key={c}
                    type="button"
                    aria-pressed={effectiveCategory === c}
                    onClick={() => {
                      setCategory(c)
                      setCategoryTouched(true)
                    }}
                    className={cx('relative min-h-10 rounded-full px-4 text-sm font-bold', effectiveCategory === c ? 'text-white' : 'bg-cream hover:bg-line')}
                  >
                    {effectiveCategory === c && <motion.span layoutId="cat-pill" className="absolute inset-0 rounded-full bg-ink" transition={{ type: 'spring', stiffness: 500, damping: 35 }} />}
                    <span className="relative">{c}</span>
                  </button>
                ))}
              </div>
            </fieldset>

            <fieldset className="m-0 flex flex-col gap-2 border-0 p-0">
              <legend className="mb-2 text-sm font-semibold">Urgence</legend>
              <div className="grid grid-cols-3 gap-2">
                {priorities.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    aria-pressed={priority === p.id}
                    onClick={() => setPriority(p.id)}
                    className={cx(
                      'flex flex-col items-start gap-0.5 rounded-2xl px-4 py-3 text-left transition-colors',
                      priority === p.id ? (p.id === 'haute' ? 'bg-brand-soft ring-2 ring-brand' : 'bg-white ring-2 ring-ink') : 'bg-cream hover:bg-line',
                    )}
                  >
                    <span className={cx('text-sm font-bold', priority === p.id && p.id === 'haute' && 'text-brand-ink')}>{p.label}</span>
                    <span className="text-xs text-mute">{p.hint}</span>
                  </button>
                ))}
              </div>
            </fieldset>

            <div className="flex flex-col gap-1.5">
              <div className="flex justify-between">
                <label htmlFor="t-desc" className="text-sm font-semibold">Description</label>
                <span className={cx('text-xs', description.length > DESC_MAX * 0.9 ? 'text-brand' : 'text-mute')}>{description.length} / {DESC_MAX}</span>
              </div>
              <textarea
                id="t-desc"
                rows={6}
                value={description}
                maxLength={DESC_MAX}
                onChange={(e) => setDescription(e.target.value)}
                placeholder="Que s’est-il passé ? Qu’attendiez-vous ? Depuis quand ?"
                className="resize-y rounded-2xl border border-ash px-4 py-3 text-[15px] leading-normal outline-none focus:border-2 focus:border-ink"
              />
              <span className="text-xs text-mute">Texte simple : le HTML n’est pas interprété.</span>
            </div>

            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between">
                <span className="text-sm font-semibold">Capture d’écran (facultatif)</span>
                <button type="button" onClick={() => { setUseUrl((v) => !v); setUrlError('') }} className="flex items-center gap-1.5 text-[13px] font-semibold text-mute hover:text-ink">
                  {useUrl ? <><UploadCloud size={14} aria-hidden /> Joindre un fichier</> : <><Link2 size={14} aria-hidden /> Importer depuis une adresse</>}
                </button>
              </div>

              <AnimatePresence mode="wait" initial={false}>
                {useUrl ? (
                  <motion.div key="url" initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -6 }} className="flex flex-col gap-1.5">
                    <label htmlFor="t-url" className="sr-only">Adresse de la capture</label>
                    <input
                      id="t-url"
                      type="url"
                      value={url}
                      onChange={(e) => { setUrl(e.target.value); setUrlError('') }}
                      onBlur={() => url && setUrlError(checkScreenshotUrl(url) ?? '')}
                      placeholder="https://i.imgur.com/ma-capture.png"
                      className={cx('min-h-12 rounded-2xl border px-4 font-mono text-sm outline-none focus:border-2', urlError ? 'border-brand focus:border-brand' : 'border-ash focus:border-ink')}
                    />
                    <span role={urlError ? 'alert' : undefined} className={cx('text-xs', urlError ? 'font-semibold text-brand' : 'text-mute')}>
                      {urlError || 'Adresses https:// de domaines autorisés uniquement.'}
                    </span>
                  </motion.div>
                ) : file ? (
                  <motion.div key="file" initial={{ opacity: 0, scale: 0.97 }} animate={{ opacity: 1, scale: 1 }} exit={{ opacity: 0 }} className="flex items-center gap-3 rounded-2xl bg-cream px-4 py-3">
                    <FileText size={20} aria-hidden />
                    <div className="flex flex-col">
                      <span className="text-sm font-semibold">{file.name}</span>
                      <span className="text-xs text-mute">{Math.round(file.size / 1024)} Ko · sera vérifié à l’envoi</span>
                    </div>
                    <button type="button" aria-label="Retirer le fichier" onClick={() => setFile(null)} className="ml-auto flex size-9 items-center justify-center rounded-full hover:bg-line">
                      <X size={16} aria-hidden />
                    </button>
                  </motion.div>
                ) : (
                  <motion.button
                    key="drop"
                    type="button"
                    initial={{ opacity: 0 }}
                    animate={{ opacity: 1, scale: dragging ? 1.01 : 1 }}
                    exit={{ opacity: 0 }}
                    onClick={() => fileRef.current?.click()}
                    onDragOver={(e) => { e.preventDefault(); setDragging(true) }}
                    onDragLeave={() => setDragging(false)}
                    onDrop={onDrop}
                    className={cx('flex flex-col items-center gap-2 rounded-2xl border-2 border-dashed px-4 py-7 text-center transition-colors', dragging ? 'border-ink bg-cream' : 'border-line-strong hover:border-ash')}
                  >
                    <UploadCloud size={26} aria-hidden />
                    <span className="text-sm font-semibold">Glissez un fichier ici ou cliquez pour choisir</span>
                    <span className="text-xs text-mute">PDF, PNG ou JPG · 5 Mo max</span>
                  </motion.button>
                )}
              </AnimatePresence>
              <input ref={fileRef} type="file" accept=".pdf,.png,.jpg,.jpeg" className="hidden" onChange={(e) => { acceptFile(e.target.files?.[0]); e.target.value = '' }} />
              {fileError && <span role="alert" className="text-xs font-semibold text-brand">{fileError}</span>}
            </div>

            <div className="flex flex-wrap items-center gap-3 border-t border-line pt-5">
              <span className="text-[13px] text-mute">{valid ? 'Prêt à envoyer.' : 'Sujet (5 caractères) et description (10 caractères) requis.'}</span>
              <Button type="button" onClick={() => navigate('/client')} className="ml-auto">Annuler</Button>
              <Button type="submit" variant="primary" disabled={!valid || busy}>{busy ? 'Envoi…' : 'Envoyer le ticket'}</Button>
            </div>
          </form>

          <aside className="flex min-w-0 flex-[1_1_300px] flex-col gap-4">
            <div className="flex flex-col gap-3 rounded-[32px] bg-cream p-6">
              <h2 className="m-0 text-lg font-extrabold tracking-tight">Ces articles peuvent aider</h2>
              <AnimatePresence mode="wait">
                <motion.ul key={effectiveCategory ?? 'none'} initial={{ opacity: 0, y: 6 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} className="m-0 flex list-none flex-col gap-2 p-0">
                  {(effectiveCategory ? articles[effectiveCategory] : ['Commencez à écrire : on vous propose des articles.']).map((a) => (
                    <li key={a} className={cx('rounded-2xl bg-white px-4 py-3 text-sm', effectiveCategory ? 'font-semibold' : 'text-mute')}>{a}</li>
                  ))}
                </motion.ul>
              </AnimatePresence>
            </div>
            <div className="flex flex-col gap-3 rounded-[32px] border border-line bg-white p-6">
              <h2 className="m-0 text-lg font-extrabold tracking-tight">Ce qui se passe ensuite</h2>
              {['Votre ticket reçoit un numéro.', 'Un agent le prend en charge.', 'Vous êtes prévenu à chaque réponse.'].map((s, i) => (
                <div key={s} className="flex items-center gap-3 text-sm">
                  <span className="flex size-7 shrink-0 items-center justify-center rounded-full bg-cream text-xs font-extrabold">{i + 1}</span>
                  {s}
                </div>
              ))}
            </div>
          </aside>
        </div>
      </div>

      <AnimatePresence>
        {done && (
          <motion.div initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} className="fixed inset-0 z-20 flex items-center justify-center bg-black/50 p-6">
            <motion.div
              role="status"
              initial={{ scale: 0.9, y: 16 }}
              animate={{ scale: 1, y: 0 }}
              className="flex w-full max-w-sm flex-col items-center gap-3 rounded-[32px] bg-white p-8 text-center shadow-[0_0_16px_rgba(0,0,0,.18)]"
            >
              <motion.span
                initial={{ scale: 0 }}
                animate={{ scale: 1 }}
                transition={{ delay: 0.15, type: 'spring', stiffness: 400, damping: 14 }}
                className="flex size-14 items-center justify-center rounded-full bg-done-bg text-done-fg"
              >
                <Check size={28} strokeWidth={3} aria-hidden />
              </motion.span>
              <span className="text-xl font-extrabold">Ticket {done} créé</span>
              <span className="text-sm text-mute">Vous allez être redirigé vers vos tickets…</span>
            </motion.div>
          </motion.div>
        )}
      </AnimatePresence>
    </div>
  )
}
