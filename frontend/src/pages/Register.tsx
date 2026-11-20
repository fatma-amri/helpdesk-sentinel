import { AnimatePresence, motion } from 'framer-motion'
import { MailCheck } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { PasswordMeter } from '../components/PasswordMeter'
import { Button, Logo } from '../components/ui'
import { register } from '../lib/api'
import { cx } from '../lib/format'
import { passwordRules } from '../lib/password'

const field = 'min-h-12 rounded-2xl border border-ash px-4 text-base outline-none focus:border-2 focus:border-ink'

export default function Register() {
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [confirm, setConfirm] = useState('')
  const [consent, setConsent] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [sentTo, setSentTo] = useState('')

  const strong = passwordRules.every((r) => r.test(password))
  const valid = name.trim().length >= 2 && /\S+@\S+\.\S+/.test(email) && strong && password === confirm && consent

  const submit = async (e: FormEvent) => {
    e.preventDefault()
    if (!valid) return setError('Vérifiez les champs : mot de passe solide, confirmation identique et accord coché.')
    setError('')
    setBusy(true)
    await register({ name: name.trim(), email: email.trim(), password })
    setBusy(false)
    setSentTo(email.trim())
  }

  return (
    <div className="flex min-h-screen flex-col items-center gap-8 px-6 py-10">
      <Link to="/connexion" className="no-underline text-ink"><Logo name="HelpDesk Sentinel" size={36} /></Link>

      <div className="w-full max-w-[480px] rounded-[32px] border border-line bg-white p-8">
        <AnimatePresence mode="wait">
          {sentTo ? (
            <motion.div key="sent" initial={{ opacity: 0, scale: 0.96 }} animate={{ opacity: 1, scale: 1 }} className="flex flex-col items-center gap-4 py-6 text-center" role="status">
              <motion.span initial={{ scale: 0, rotate: -20 }} animate={{ scale: 1, rotate: 0 }} transition={{ type: 'spring', stiffness: 400, damping: 14 }} className="flex size-16 items-center justify-center rounded-full bg-done-bg text-done-fg">
                <MailCheck size={30} aria-hidden />
              </motion.span>
              <h1 className="m-0 text-[28px] font-extrabold tracking-[-0.8px]">Vérifiez votre boîte mail</h1>
              <p className="m-0 text-[15px] leading-normal text-body">
                Si l’adresse <b>{sentTo}</b> peut être utilisée, vous allez recevoir un lien pour activer votre compte. Il expire dans 30 minutes.
              </p>
              <Link to="/connexion" className="mt-2 inline-flex min-h-11 items-center rounded-2xl bg-ink px-5 text-sm font-bold text-white no-underline">Retour à la connexion</Link>
            </motion.div>
          ) : (
            <motion.form key="form" exit={{ opacity: 0, scale: 0.98 }} onSubmit={submit} noValidate className="flex flex-col gap-[18px]">
              <div className="flex flex-col gap-2">
                <h1 className="m-0 text-[34px] leading-[1.1] font-extrabold tracking-[-1px]">Créer un compte</h1>
                <p className="m-0 text-body">Pour ouvrir et suivre vos tickets.</p>
              </div>
              <div className="flex flex-col gap-1.5">
                <label htmlFor="r-name" className="text-sm font-semibold">Nom complet</label>
                <input id="r-name" autoComplete="name" value={name} maxLength={80} onChange={(e) => setName(e.target.value)} className={field} />
              </div>
              <div className="flex flex-col gap-1.5">
                <label htmlFor="r-email" className="text-sm font-semibold">Adresse e-mail</label>
                <input id="r-email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} className={field} />
              </div>
              <div className="flex flex-col gap-1.5">
                <label htmlFor="r-pw" className="text-sm font-semibold">Mot de passe</label>
                <input id="r-pw" type="password" autoComplete="new-password" value={password} onChange={(e) => setPassword(e.target.value)} className={field} />
              </div>
              <PasswordMeter value={password} />
              <div className="flex flex-col gap-1.5">
                <label htmlFor="r-conf" className="text-sm font-semibold">Confirmer le mot de passe</label>
                <input id="r-conf" type="password" autoComplete="new-password" value={confirm} onChange={(e) => setConfirm(e.target.value)} className={cx(field, confirm && confirm !== password && 'border-brand')} />
                {confirm && confirm !== password && <span className="text-xs font-semibold text-brand">Les mots de passe ne correspondent pas.</span>}
              </div>
              <label className="flex items-start gap-3 text-sm leading-snug text-body">
                <input type="checkbox" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-0.5 size-5 shrink-0 accent-ink" />
                J’accepte que mes données soient utilisées pour traiter mes demandes. Je peux demander leur export ou leur suppression à tout moment.
              </label>
              {error && <span role="alert" className="text-sm font-semibold text-brand">{error}</span>}
              <Button type="submit" variant="primary" disabled={busy} className="min-h-[52px] text-base">{busy ? 'Création…' : 'Créer mon compte'}</Button>
              <p className="m-0 text-center text-sm text-mute">Déjà inscrit ? <Link to="/connexion" className="font-semibold text-ink">Se connecter</Link></p>
            </motion.form>
          )}
        </AnimatePresence>
      </div>
    </div>
  )
}
