import { AnimatePresence, motion } from 'framer-motion'
import { Laptop, Lock, ShieldCheck, Smartphone } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { useAuth } from '../auth/AuthContext'
import { AppHeader } from '../components/AppHeader'
import { PasswordMeter } from '../components/PasswordMeter'
import { Avatar, Button, Pill } from '../components/ui'
import { updateProfile } from '../lib/api'
import { cx } from '../lib/format'
import { passwordRules } from '../lib/password'
import { navByRole } from '../lib/routes'

const roleLabel = { client: 'Client', agent: 'Agent', admin: 'Administrateur' }

const sessions = [
  { id: 1, icon: Laptop, label: 'Chrome · Windows', place: 'Tunis · cette session', current: true },
  { id: 2, icon: Smartphone, label: 'Safari · iPhone', place: 'Sousse · il y a 2 j', current: false },
]

const field = 'min-h-12 rounded-2xl border border-ash px-4 text-base outline-none focus:border-2 focus:border-ink'
const card = 'flex flex-col gap-5 rounded-[32px] border border-line bg-white p-7'

export default function Profile() {
  const { user, signIn } = useAuth()
  const [name, setName] = useState(user?.name ?? '')
  const [notify, setNotify] = useState(true)
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  const [confirm, setConfirm] = useState('')
  const [pwError, setPwError] = useState('')
  const [list, setList] = useState(sessions)
  const [toast, setToast] = useState('')

  if (!user) return null

  const flash = (m: string) => {
    setToast(m)
    setTimeout(() => setToast(''), 2400)
  }

  const saveIdentity = async (e: FormEvent) => {
    e.preventDefault()
    // On n'envoie que les champs autorisés : jamais « role » ni « id ».
    const res = await updateProfile(user, { name: name.trim(), notifyByEmail: notify })
    if (res.ok) {
      signIn(res.user ?? { ...user, name: name.trim(), initials: name.trim().split(/\s+/).map((w) => w[0]).join('').slice(0, 2).toUpperCase() })
      flash('Profil enregistré')
    } else flash(res.error ?? 'Échec.')
  }

  const strong = passwordRules.every((r) => r.test(next))
  const savePassword = async (e: FormEvent) => {
    e.preventDefault()
    if (!strong) return setPwError('Le nouveau mot de passe ne respecte pas les règles.')
    if (next !== confirm) return setPwError('Les deux mots de passe ne correspondent pas.')
    const res = await updateProfile(user, { currentPassword: current, newPassword: next })
    if (!res.ok) return setPwError(res.error ?? 'Échec.')
    setPwError('')
    setCurrent('')
    setNext('')
    setConfirm('')
    flash('Mot de passe changé · les autres sessions sont déconnectées')
    setList((l) => l.filter((s) => s.current))
  }

  return (
    <div className="min-h-screen">
      <AppHeader nav={navByRole[user.role]} />

      <main className="mx-auto flex max-w-[1080px] flex-col gap-6 px-6 pt-8 pb-14">
        <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="flex flex-wrap items-center gap-5">
          <Avatar initials={user.initials} size={72} />
          <div className="flex flex-col gap-1">
            <h1 className="m-0 text-[36px] leading-[1.1] font-extrabold tracking-[-1px]">Mon profil</h1>
            <span className="text-body">{user.name}</span>
          </div>
        </motion.div>

        <div className="grid grid-cols-[repeat(auto-fit,minmax(420px,1fr))] gap-5">
          <motion.form initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.05 }} onSubmit={saveIdentity} className={card}>
            <h2 className="m-0 text-xl font-extrabold tracking-tight">Identité</h2>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="p-name" className="text-sm font-semibold">Nom affiché</label>
              <input id="p-name" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} className={field} />
            </div>
            <div className="flex flex-col gap-1.5">
              <span className="text-sm font-semibold">Adresse e-mail</span>
              <span className="flex min-h-12 items-center rounded-2xl bg-cream px-4 text-base text-body">{user.email || 'adresse vérifiée'}</span>
              <span className="text-xs text-mute">Pour la changer, ouvrez un ticket « Compte » : on vérifie votre identité d’abord.</span>
            </div>
            <div className="flex flex-col gap-1.5">
              <span className="text-sm font-semibold">Rôle</span>
              <span className="flex min-h-12 items-center gap-2.5 rounded-2xl bg-cream px-4">
                <Lock size={15} className="text-mute" aria-hidden />
                <span className="font-semibold">{roleLabel[user.role]}</span>
                <span className="ml-auto text-xs text-mute">défini par un administrateur</span>
              </span>
            </div>
            <label className="flex items-center justify-between gap-4 rounded-2xl bg-cream px-4 py-3">
              <span className="flex flex-col">
                <span className="text-sm font-semibold">Notifications par e-mail</span>
                <span className="text-xs text-mute">À chaque réponse sur vos tickets</span>
              </span>
              <button
                type="button"
                role="switch"
                aria-checked={notify}
                onClick={() => setNotify((v) => !v)}
                className={cx('relative h-7 w-12 shrink-0 rounded-full transition-colors', notify ? 'bg-ink' : 'bg-line-strong')}
              >
                <motion.span layout transition={{ type: 'spring', stiffness: 600, damping: 32 }} className={cx('absolute top-1 size-5 rounded-full bg-white', notify ? 'right-1' : 'left-1')} />
              </button>
            </label>
            <Button type="submit" variant="dark" className="self-start">Enregistrer</Button>
          </motion.form>

          <motion.form initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 }} onSubmit={savePassword} className={card}>
            <h2 className="m-0 text-xl font-extrabold tracking-tight">Mot de passe</h2>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="p-cur" className="text-sm font-semibold">Mot de passe actuel</label>
              <input id="p-cur" type="password" autoComplete="current-password" value={current} onChange={(e) => setCurrent(e.target.value)} className={field} />
            </div>
            <div className="flex flex-col gap-1.5">
              <label htmlFor="p-new" className="text-sm font-semibold">Nouveau mot de passe</label>
              <input id="p-new" type="password" autoComplete="new-password" value={next} onChange={(e) => setNext(e.target.value)} className={field} />
            </div>
            <PasswordMeter value={next} />
            <div className="flex flex-col gap-1.5">
              <label htmlFor="p-conf" className="text-sm font-semibold">Confirmer</label>
              <input id="p-conf" type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} className={cx(field, confirm && confirm !== next && 'border-brand')} />
            </div>
            {pwError && <span role="alert" className="text-sm font-semibold text-brand">{pwError}</span>}
            <Button type="submit" variant="primary" className="self-start" disabled={!current || !next}>Changer le mot de passe</Button>
          </motion.form>
        </div>

        <motion.section initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.15 }} className={card}>
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="m-0 text-xl font-extrabold tracking-tight">Sessions actives</h2>
            <Pill className="bg-done-bg text-done-fg"><ShieldCheck size={12} aria-hidden /> Jeton valable 15 min, renouvelé automatiquement</Pill>
          </div>
          <ul className="m-0 flex list-none flex-col p-0">
            <AnimatePresence initial={false}>
              {list.map((s) => (
                <motion.li key={s.id} layout exit={{ opacity: 0, height: 0 }} className="flex items-center gap-3 overflow-hidden border-t border-line-soft py-3">
                  <span className="flex size-10 items-center justify-center rounded-full bg-cream"><s.icon size={18} aria-hidden /></span>
                  <div className="flex flex-col">
                    <span className="text-sm font-bold">{s.label}</span>
                    <span className="text-xs text-mute">{s.place}</span>
                  </div>
                  {s.current ? (
                    <Pill className="ml-auto bg-done-bg text-done-fg">Cet appareil</Pill>
                  ) : (
                    <Button className="ml-auto min-h-9 rounded-xl" onClick={() => { setList((l) => l.filter((x) => x.id !== s.id)); flash('Session déconnectée') }}>
                      Déconnecter
                    </Button>
                  )}
                </motion.li>
              ))}
            </AnimatePresence>
          </ul>
        </motion.section>
      </main>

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
