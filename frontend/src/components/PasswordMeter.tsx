import { motion } from 'framer-motion'
import { Check, X } from 'lucide-react'
import { cx } from '../lib/format'
import { passwordRules } from '../lib/password'

export function PasswordMeter({ value }: { value: string }) {
  const passed = passwordRules.filter((r) => r.test(value)).length
  const tones = ['bg-line', 'bg-brand', 'bg-[#E8912D]', 'bg-[#C7A400]', 'bg-done-fg']
  const words = ['', 'Faible', 'Moyen', 'Bon', 'Solide']
  return (
    <div className="flex flex-col gap-2">
      <div className="flex items-center gap-2">
        <div className="flex flex-1 gap-1" aria-hidden>
          {[0, 1, 2, 3].map((i) => (
            <span key={i} className="h-1.5 flex-1 overflow-hidden rounded-full bg-line-soft">
              <motion.span className={cx('block h-full', tones[passed])} initial={false} animate={{ width: i < passed ? '100%' : '0%' }} transition={{ duration: 0.3 }} />
            </span>
          ))}
        </div>
        <span className="w-14 text-right text-xs font-bold" aria-live="polite">{words[passed]}</span>
      </div>
      <ul className="m-0 grid list-none grid-cols-2 gap-x-4 gap-y-1 p-0">
        {passwordRules.map((r) => {
          const ok = r.test(value)
          return (
            <li key={r.id} className={cx('flex items-center gap-1.5 text-xs transition-colors', ok ? 'text-done-fg' : 'text-mute')}>
              <motion.span key={String(ok)} initial={{ scale: 0.5 }} animate={{ scale: 1 }}>
                {ok ? <Check size={13} strokeWidth={3} aria-hidden /> : <X size={13} aria-hidden />}
              </motion.span>
              {r.label}
            </li>
          )
        })}
      </ul>
    </div>
  )
}
