import { motion } from 'framer-motion'
import { Compass, ShieldX } from 'lucide-react'
import { Link } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext'
import { Logo } from '../components/ui'
import { homeFor } from '../lib/routes'

const content = {
  403: {
    icon: ShieldX,
    tone: 'bg-brand-soft text-brand',
    title: 'Accès refusé',
    text: 'Cette page n’est pas disponible avec votre compte. Si vous pensez que c’est une erreur, contactez un administrateur.',
  },
  404: {
    icon: Compass,
    tone: 'bg-cream text-ink',
    title: 'Page introuvable',
    text: 'L’adresse n’existe pas ou a changé.',
  },
}

/** Pages d'erreur génériques : jamais de détail technique (pile d'appels, version, chemin interne). */
export default function ErrorPage({ code }: { code: 403 | 404 }) {
  const { user } = useAuth()
  const c = content[code]
  const Icon = c.icon
  const home = user ? homeFor[user.role] : '/connexion'

  return (
    <div className="flex min-h-screen flex-col items-center px-6 py-10">
      <Logo name="HelpDesk Sentinel" size={36} />
      <div className="my-auto flex max-w-md flex-col items-center gap-5 text-center">
        <motion.span
          initial={{ scale: 0, rotate: -15 }}
          animate={{ scale: 1, rotate: 0 }}
          transition={{ type: 'spring', stiffness: 300, damping: 14 }}
          className={`flex size-20 items-center justify-center rounded-full ${c.tone}`}
        >
          <Icon size={36} aria-hidden />
        </motion.span>
        <motion.span initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.1 }} className="font-mono text-sm text-mute">
          Erreur {code}
        </motion.span>
        <motion.h1 initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.15 }} className="m-0 text-[44px] leading-[1.05] font-extrabold tracking-[-1.2px]">
          {c.title}
        </motion.h1>
        <motion.p initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.2 }} className="m-0 text-base leading-normal text-body">
          {c.text}
        </motion.p>
        <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.25 }}>
          <Link to={home} className="inline-flex min-h-12 items-center rounded-2xl bg-ink px-6 text-sm font-bold text-white no-underline hover:bg-black">
            {user ? 'Retour à l’accueil' : 'Se connecter'}
          </Link>
        </motion.div>
      </div>
    </div>
  )
}
