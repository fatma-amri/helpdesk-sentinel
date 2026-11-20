import { motion } from 'framer-motion'
import { Check, Lock, ShieldCheck } from 'lucide-react'
import type { ButtonHTMLAttributes, ReactNode } from 'react'
import { cx, statusLabel } from '../lib/format'
import type { TicketStatus } from '../lib/types'

export function Logo({ name = 'Sentinel', size = 32 }: { name?: string; size?: number }) {
  return (
    <span className="flex items-center gap-2.5">
      <span
        className="flex items-center justify-center rounded-[10px] bg-brand text-white"
        style={{ width: size, height: size }}
      >
        <ShieldCheck size={size * 0.55} strokeWidth={2.4} aria-hidden />
      </span>
      <span className="text-[17px] font-extrabold tracking-tight">{name}</span>
    </span>
  )
}

const avatarTones = ['bg-progress-bg text-progress-fg', 'bg-waiting-bg text-waiting-fg', 'bg-done-bg text-done-fg', 'bg-new-bg text-new-fg']

export function Avatar({ initials, size = 40, className }: { initials: string; size?: number; className?: string }) {
  const tone = avatarTones[(initials.charCodeAt(0) + (initials.charCodeAt(1) || 0)) % avatarTones.length]
  return (
    <span
      className={cx('flex shrink-0 items-center justify-center rounded-full font-bold', tone, className)}
      style={{ width: size, height: size, fontSize: size * 0.34 }}
      aria-hidden
    >
      {initials}
    </span>
  )
}

const statusTone: Record<TicketStatus, string> = {
  nouveau: 'bg-new-bg text-new-fg',
  en_cours: 'bg-progress-bg text-progress-fg',
  en_attente: 'bg-waiting-bg text-waiting-fg',
  resolu: 'bg-done-bg text-done-fg',
}

export function StatusPill({ status }: { status: TicketStatus }) {
  return <Pill className={statusTone[status]}>{statusLabel[status]}</Pill>
}

export function Pill({ children, className }: { children: ReactNode; className?: string }) {
  return (
    <span className={cx('inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-bold whitespace-nowrap', className ?? 'bg-cream')}>
      {children}
    </span>
  )
}

export function PersonalDataBadge() {
  return (
    <Pill className="bg-waiting-bg text-waiting-fg">
      <Lock size={11} strokeWidth={3} aria-hidden />
      Données personnelles
    </Pill>
  )
}

type Variant = 'primary' | 'secondary' | 'ghost' | 'dark'

const variants: Record<Variant, string> = {
  primary: 'bg-brand text-white hover:bg-brand-hover',
  secondary: 'bg-cream text-ink hover:bg-line',
  ghost: 'bg-transparent text-ink hover:bg-cream',
  dark: 'bg-ink text-white hover:bg-black',
}

export function Button({
  variant = 'secondary',
  className,
  children,
  ...rest
}: ButtonHTMLAttributes<HTMLButtonElement> & { variant?: Variant }) {
  return (
    <motion.button
      whileTap={{ scale: 0.97 }}
      className={cx(
        'inline-flex min-h-11 items-center justify-center gap-2 rounded-2xl px-4 text-sm font-bold transition-colors disabled:cursor-not-allowed disabled:opacity-50',
        variants[variant],
        className,
      )}
      {...(rest as object)}
    >
      {children}
    </motion.button>
  )
}

/** Barre de délai SLA : se vide à l'affichage jusqu'à la part de temps restante. */
export function SlaBar({ minutesLeft, total, height = 6 }: { minutesLeft: number; total: number; height?: number }) {
  const ratio = Math.max(0.03, Math.min(1, minutesLeft / total))
  const color = minutesLeft < 0 ? 'bg-brand' : minutesLeft < 60 ? 'bg-[#C77700]' : 'bg-ink'
  return (
    <div className="flex-1 overflow-hidden rounded-full bg-line-soft" style={{ height }}>
      <motion.div
        className={cx('h-full rounded-full', color)}
        initial={{ width: '100%' }}
        animate={{ width: `${minutesLeft < 0 ? 3 : ratio * 100}%` }}
        transition={{ duration: 1.6, ease: [0.4, 0, 0.2, 1] }}
      />
    </div>
  )
}

/** Étapes numérotées reliées par un trait (avancement d'un ticket, plan de réponse…). */
export function Stepper({ labels, current }: { labels: string[]; current: number }) {
  return (
    <ol className="flex max-w-xl items-center" aria-label={`Étape ${current + 1} sur ${labels.length}`}>
      {labels.map((label, i) => {
        const done = i < current
        const active = i === current
        return (
          <li key={label} className={cx('flex items-center', i < labels.length - 1 && 'flex-1')}>
            <span className="flex items-center gap-2">
              <motion.span
                initial={{ scale: 0 }}
                animate={{ scale: 1 }}
                transition={{ delay: 0.2 + i * 0.15, type: 'spring', stiffness: 400, damping: 18 }}
                className={cx(
                  'flex size-[26px] items-center justify-center rounded-full text-xs font-extrabold',
                  done && 'bg-ink text-white',
                  active && 'bg-brand text-white',
                  !done && !active && 'border-2 border-line-strong bg-white text-mute',
                )}
              >
                {done ? <Check size={14} strokeWidth={3.2} aria-hidden /> : i + 1}
              </motion.span>
              <span className={cx('text-[13px] whitespace-nowrap', active ? 'font-bold' : done ? 'font-semibold' : 'text-mute')}>
                {label}
              </span>
            </span>
            {i < labels.length - 1 && (
              <span className="relative mx-2.5 h-0.5 min-w-6 flex-1 overflow-hidden bg-line-strong">
                <motion.span
                  className="absolute inset-y-0 left-0 bg-ink"
                  initial={{ width: 0 }}
                  animate={{ width: done ? '100%' : 0 }}
                  transition={{ delay: 0.35 + i * 0.15, duration: 0.4 }}
                />
              </span>
            )}
          </li>
        )
      })}
    </ol>
  )
}

export function TypingDots({ label }: { label: string }) {
  return (
    <span aria-label={label} role="status" className="flex gap-1.5 rounded-full border border-line bg-white px-4 py-3">
      {[0, 1, 2].map((i) => (
        <motion.span
          key={i}
          className="size-[7px] rounded-full bg-mute"
          animate={{ y: [0, -4, 0], opacity: [0.35, 1, 0.35] }}
          transition={{ duration: 1.2, repeat: Infinity, delay: i * 0.15 }}
        />
      ))}
    </span>
  )
}
