import { AnimatePresence, motion } from 'framer-motion'
import { AlertTriangle, Check } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'
import { Button, Logo } from '../components/ui'
import { cx } from '../lib/format'
import { login, USE_MOCK } from '../lib/api'
import { homeFor } from '../lib/routes'
import type { Role } from '../lib/types'

const roles: { id: Role; label: string; email: string }[] = [
  { id: 'client', label: 'Client', email: 'fatma.amri@exemple.tn' },
  { id: 'agent', label: 'Agent', email: 'omar.allagui@sentinel.local' },
  { id: 'admin', label: 'Admin', email: 'hamdi.chouchen@sentinel.local' },
]

const steps = [
  ['Vous ouvrez un ticket', 'Le sujet est classé automatiquement et envoyé à la bonne équipe.'],
  ['Un agent le prend en charge', 'Vous voyez le délai garanti (SLA) et chaque réponse en direct.'],
  ['Vous validez la solution', 'Le ticket est clos ; l’historique reste consultable.'],
]

const promises = [
  ['Données masquées', 'E-mail et téléphone cachés aux agents par défaut.'],
  ['Accès tracés', 'Chaque consultation est inscrite au journal d’audit.'],
  ['Session protégée', 'Blocage après 5 essais, jeton court.'],
]

export default function Login() {
  const { signIn } = useAuth()
  const navigate = useNavigate()
  const [role, setRole] = useState<Role>('client')
  const [email, setEmail] = useState(roles[0].email)
  const [password, setPassword] = useState('')
  const [error, setError] = useState<{ msg: string; left?: number } | null>(null)
  const [busy, setBusy] = useState(false)
  const [shake, setShake] = useState(0)

  const pickRole = (r: (typeof roles)[number]) => {
    setRole(r.id)
    setEmail(r.email)
    setError(null)
  }

  const onSubmit = async (e: FormEvent) => {
    e.preventDefault()
    setBusy(true)
    const res = await login(email, password, role)
    setBusy(false)
    if (res.user) {
      signIn(res.user)
      navigate(homeFor[res.user.role])
    } else {
      setError({ msg: res.error ?? 'Connexion impossible.', left: res.attemptsLeft })
      setShake((s) => s + 1)
    }
  }

  return (
    <div className="flex min-h-screen flex-wrap">
      <section className="flex min-w-0 flex-[1_1_520px] flex-col gap-10 bg-white px-8 py-10 sm:px-14">
        <Logo name="HelpDesk Sentinel" size={36} />

        <motion.form
          key={shake}
          onSubmit={onSubmit}
          animate={shake ? { x: [0, -10, 10, -6, 6, 0] } : {}}
          transition={{ duration: 0.4 }}
          className="my-auto flex w-full max-w-[420px] flex-col gap-[18px]"
        >
          <div className="flex flex-col gap-2">
            <h1 className="m-0 text-[40px] leading-[1.1] font-extrabold tracking-[-1.2px]">Connexion</h1>
            <p className="m-0 text-body">Suivez vos demandes ou traitez celles de vos clients.</p>
          </div>

          <fieldset className="relative m-0 flex gap-1 rounded-full border-0 bg-cream p-1">
            <legend className="sr-only">Je suis</legend>
            {roles.map((r) => (
              <button
                key={r.id}
                type="button"
                aria-pressed={role === r.id}
                onClick={() => pickRole(r)}
                className={cx('relative min-h-10 flex-1 rounded-full text-sm font-bold', role === r.id ? 'text-white' : 'text-ink hover:bg-line')}
              >
                {role === r.id && (
                  <motion.span layoutId="role-pill" className="absolute inset-0 rounded-full bg-ink" transition={{ type: 'spring', stiffness: 500, damping: 35 }} />
                )}
                <span className="relative">{r.label}</span>
              </button>
            ))}
          </fieldset>

          <div className="flex flex-col gap-1.5">
            <label htmlFor="email" className="text-sm font-semibold">Adresse e-mail</label>
            <input
              id="email"
              type="email"
              autoComplete="username"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className="min-h-12 rounded-2xl border border-ash px-4 text-base outline-none focus:border-2 focus:border-ink focus:shadow-[0_0_0_4px_rgba(67,94,229,.35)]"
            />
          </div>
          <div className="flex flex-col gap-1.5">
            <div className="flex justify-between">
              <label htmlFor="password" className="text-sm font-semibold">Mot de passe</label>
              <a href="#" className="text-sm font-semibold text-ink">Oublié ?</a>
            </div>
            <input
              id="password"
              type="password"
              autoComplete="current-password"
              required
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              className="min-h-12 rounded-2xl border border-ash px-4 text-base outline-none focus:border-2 focus:border-ink focus:shadow-[0_0_0_4px_rgba(67,94,229,.35)]"
            />
          </div>

          <AnimatePresence>
            {error && (
              <motion.div
                role="alert"
                initial={{ opacity: 0, height: 0 }}
                animate={{ opacity: 1, height: 'auto' }}
                exit={{ opacity: 0, height: 0 }}
                className="overflow-hidden"
              >
                <div className="flex items-start gap-2.5 rounded-2xl bg-progress-bg px-3.5 py-3 text-sm leading-snug text-progress-fg">
                  <AlertTriangle size={18} className="mt-px shrink-0" aria-hidden />
                  <span>
                    {error.msg}
                    {error.left !== undefined && (
                      <> Il vous reste <b>{error.left} essai{error.left > 1 ? 's' : ''}</b> avant un blocage de 15 minutes.</>
                    )}
                  </span>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          <Button type="submit" variant="primary" disabled={busy} className="min-h-[52px] text-base">
            {busy ? 'Vérification…' : 'Se connecter'}
          </Button>
          <p className="m-0 text-center text-sm text-mute">
            Nouveau client ? <Link to="/inscription" className="font-semibold text-ink">Créer un compte</Link>
          </p>
          {USE_MOCK && <p className="m-0 text-center text-xs text-mute">Démo : n’importe quel mot de passe de 4 caractères ou plus.</p>}
        </motion.form>

        <p className="m-0 text-xs text-mute">Projet DevSecOps · ING-5-SSIR · F. Amri, O. Allagui, H. Chouchen</p>
      </section>

      <section className="flex min-w-0 flex-[1_1_520px] flex-col justify-center gap-8 px-8 py-14 sm:px-14">
        <motion.h2
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          className="m-0 max-w-[520px] text-[44px] leading-[1.1] font-extrabold tracking-[-1.2px]"
        >
          Une demande, un suivi clair, des données protégées.
        </motion.h2>

        <ol className="m-0 flex max-w-[520px] list-none flex-col p-0">
          {steps.map(([title, desc], i) => (
            <motion.li
              key={title}
              initial={{ opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.15 + i * 0.15 }}
              className="flex gap-4"
            >
              <div className="flex flex-col items-center">
                <span
                  className={cx(
                    'flex size-9 shrink-0 items-center justify-center rounded-full text-sm font-extrabold',
                    i === 0 ? 'bg-brand text-white' : 'border-2 border-ink bg-white',
                  )}
                >
                  {i + 1}
                </span>
                {i < steps.length - 1 && (
                  <span className="relative my-1 min-h-7 w-0.5 flex-1 bg-line-strong">
                    <motion.span
                      className="absolute inset-x-0 top-0 bg-ink"
                      initial={{ height: 0 }}
                      animate={{ height: '100%' }}
                      transition={{ delay: 0.6 + i * 0.4, duration: 0.7 }}
                    />
                  </span>
                )}
              </div>
              <div className="flex flex-col gap-1 pb-5">
                <span className="text-lg font-bold">{title}</span>
                <span className="text-[15px] leading-snug text-body">{desc}</span>
              </div>
            </motion.li>
          ))}
        </ol>

        <div className="grid max-w-[520px] grid-cols-[repeat(auto-fit,minmax(150px,1fr))] gap-2">
          {promises.map(([title, desc], i) => (
            <motion.div
              key={title}
              initial={{ opacity: 0, y: 12 }}
              animate={{ opacity: 1, y: 0 }}
              transition={{ delay: 0.6 + i * 0.1 }}
              className="flex flex-col gap-2 rounded-2xl border border-line bg-white p-4"
            >
              <motion.span
                initial={{ scale: 0 }}
                animate={{ scale: 1 }}
                transition={{ delay: 0.9 + i * 0.12, type: 'spring', stiffness: 500, damping: 15 }}
                className="flex size-[26px] items-center justify-center rounded-full bg-done-bg text-done-fg"
              >
                <Check size={14} strokeWidth={3} aria-hidden />
              </motion.span>
              <span className="text-sm font-bold">{title}</span>
              <span className="text-[13px] leading-snug text-mute">{desc}</span>
            </motion.div>
          ))}
        </div>
      </section>
    </div>
  )
}
