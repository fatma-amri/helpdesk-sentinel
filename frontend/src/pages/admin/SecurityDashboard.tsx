import { AnimatePresence, motion } from 'framer-motion'
import { Check, XCircle } from 'lucide-react'
import { useEffect, useState } from 'react'
import { AppHeader } from '../../components/AppHeader'
import { Button, Pill } from '../../components/ui'
import { cx } from '../../lib/format'
import { navByRole } from '../../lib/routes'
import { advanceIncident, getSecurityOverview, USE_MOCK } from '../../lib/api'
import type { IncidentStep, SecurityOverview } from '../../lib/types'

const card = 'rounded-[32px] border border-line bg-white px-7 py-6'

export default function SecurityDashboard() {
  const [data, setData] = useState<SecurityOverview | null>(null)
  const [toast, setToast] = useState(false)
  const [steps, setSteps] = useState<IncidentStep[]>([])

  useEffect(() => {
    getSecurityOverview().then((d) => {
      setData(d)
      setSteps(d.incident?.steps ?? [])
    })
    const show = setTimeout(() => setToast(true), 2600)
    const hide = setTimeout(() => setToast(false), 9000)
    return () => {
      clearTimeout(show)
      clearTimeout(hide)
    }
  }, [])

  const advance = async () => {
    if (!data?.incident) return
    await advanceIncident(data.incident.id)
    if (!USE_MOCK) {
      const fresh = await getSecurityOverview()
      setData(fresh)
      setSteps(fresh.incident?.steps ?? [])
      return
    }
    setSteps((s) => {
      const i = s.findIndex((x) => x.state === 'current')
      if (i < 0) return s
      return s.map((x, k) => (k === i ? { ...x, state: 'done' } : k === i + 1 ? { ...x, state: 'current' } : x))
    })
  }

  if (!data) {
    return (
      <div className="min-h-screen">
        <AppHeader nav={navByRole.admin} />
        <div className="mx-auto flex max-w-[1320px] flex-col gap-6 p-6">
          {[180, 260, 200].map((h) => <div key={h} className="animate-pulse rounded-[32px] bg-cream" style={{ height: h }} />)}
        </div>
      </div>
    )
  }

  const maxBar = Math.max(...data.detectionsPerHour)
  const peak = data.detectionsPerHour.indexOf(maxBar)
  const allDone = steps.length > 0 && steps.every((s) => s.state === 'done')
  const latest = data.recentDetections[0]
  const pending = data.build.checks.some((c) => c.passed === null)
  const failed = data.build.checks.some((c) => c.passed === false)

  return (
    <div className="relative min-h-screen">
      <AppHeader nav={navByRole.admin} />

      <AnimatePresence>
        {toast && (
          <motion.div
            role="status"
            initial={{ opacity: 0, y: -16 }}
            animate={{ opacity: 1, y: 0 }}
            exit={{ opacity: 0, y: -16 }}
            className="fixed right-6 bottom-6 z-10 flex items-center gap-3 rounded-2xl bg-ink px-4 py-3 text-sm text-white shadow-[0_0_16px_rgba(0,0,0,.18)]"
          >
            <motion.span className="size-2.5 rounded-full bg-[#FF5A6E]" animate={{ opacity: [1, 0.3, 1] }} transition={{ repeat: Infinity, duration: 1.4 }} />
            <span><b>{latest ? `${latest.type} · ${latest.action}` : 'Aucune détection'}</b>{latest && <> · {latest.path} · {latest.at}</>}</span>
            <button type="button" onClick={() => setToast(false)} className="font-bold underline">Fermer</button>
          </motion.div>
        )}
      </AnimatePresence>

      <main className="mx-auto flex max-w-[1320px] flex-col gap-7 px-6 pt-7 pb-14">
        <motion.div initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} className="flex flex-wrap items-end gap-4">
          <div className="flex flex-col gap-1.5">
            <h1 className="m-0 text-[40px] leading-[1.1] font-extrabold tracking-[-1.2px]">Sécurité de l’application</h1>
            <p className="m-0 text-[15px] text-body">Du code à la production : chaque contrôle, son dernier résultat et ce qu’il a bloqué.</p>
          </div>
          <span className="ml-auto flex items-center gap-2 rounded-full border border-line bg-white px-3 py-2 text-[13px] text-body">
            Déployé : <span className="font-mono text-xs">{data.deployedRef}</span> · {data.deployedAgo}
          </span>
        </motion.div>

        <section className={cx(card, 'flex flex-col gap-[18px]')}>
          <div className="flex flex-wrap items-center gap-2.5">
            <h2 className="m-0 text-xl font-extrabold tracking-tight">Pipeline CI · build #{data.build.number}</h2>
            {pending ? (
              <Pill>Pipeline pas encore branché</Pill>
            ) : (
              <Pill className={failed ? 'bg-brand-soft text-brand-ink' : 'bg-done-bg text-done-fg'}>
                {failed ? 'Bloqué' : 'Réussi'} · {data.build.checks.filter((c) => c.passed).length} / {data.build.checks.length} contrôles
              </Pill>
            )}
            <span className="ml-auto text-[13px] text-mute">Politique : une faille critique ou haute bloque le build</span>
          </div>
          <ol className="m-0 grid list-none grid-cols-[repeat(auto-fit,minmax(170px,1fr))] gap-y-4 p-0">
            {data.build.checks.map((c, i) => {
              const delay = 0.3 + i * 0.45
              return (
                <li key={c.tool} className="flex flex-col gap-2.5">
                  <div className="flex items-center">
                    <motion.span
                      initial={{ scale: 0 }}
                      animate={{ scale: [0, 1.2, 1] }}
                      transition={{ delay, duration: 0.4 }}
                      className={cx('flex size-7 shrink-0 items-center justify-center rounded-full text-white', c.passed === null ? 'bg-line-strong' : c.passed ? 'bg-done-fg' : 'bg-brand')}
                    >
                      {c.passed === null ? <span className="text-xs font-bold text-mute">…</span> : c.passed ? <Check size={14} strokeWidth={3.2} aria-hidden /> : <XCircle size={14} aria-hidden />}
                    </motion.span>
                    {i < data.build.checks.length - 1 && (
                      <span className="relative mx-2 h-[3px] flex-1 overflow-hidden rounded-full bg-line">
                        <motion.span className={cx('absolute inset-y-0 left-0', pending ? 'bg-line-strong' : 'bg-done-fg')} initial={{ width: 0 }} animate={{ width: '100%' }} transition={{ delay: delay + 0.15, duration: 0.4, ease: 'linear' }} />
                      </span>
                    )}
                  </div>
                  <div className="mr-3 flex min-h-[104px] flex-col gap-1 rounded-2xl border border-line p-3.5 transition-colors hover:border-ash">
                    <span className="text-xs font-bold text-mute">{c.stage}</span>
                    <span className="text-[15px] font-bold">{c.tool}</span>
                    <span className="text-[13px] leading-snug text-body">{c.result}</span>
                  </div>
                </li>
              )
            })}
          </ol>
          {data.blockedBuild && (
          <div className="flex flex-wrap items-center gap-3 rounded-2xl bg-brand-soft px-4 py-3 text-sm text-brand-ink">
            <XCircle size={18} aria-hidden />
            <span>
              <b>Build #{data.blockedBuild.number} bloqué</b> — {data.blockedBuild.tool} a trouvé <span className="font-mono">{data.blockedBuild.finding}</span> dans{' '}
              <span className="font-mono">{data.blockedBuild.file}</span>. Secret révoqué, puis historique nettoyé.
            </span>
            <a href="#" className="ml-auto font-bold text-brand-ink">Voir la preuve</a>
          </div>
          )}
        </section>

        <div className="flex flex-wrap gap-5">
          <section className={cx(card, 'flex min-w-0 flex-[1_1_360px] flex-col gap-1')}>
            <h2 className="m-0 mb-2 text-xl font-extrabold tracking-tight">Cluster Kubernetes</h2>
            {data.cluster.map((k, i) => (
              <motion.div key={k.title} initial={{ opacity: 0, x: -8 }} animate={{ opacity: 1, x: 0 }} transition={{ delay: 0.2 + i * 0.08 }} className="flex items-center gap-3 border-t border-line-soft py-3">
                <span className={cx('flex size-7 shrink-0 items-center justify-center rounded-full', k.tone === 'neutral' && k.value === 'à déployer' ? 'bg-line-soft text-mute' : 'bg-done-bg text-done-fg')}>
                  {k.tone === 'neutral' && k.value === 'à déployer' ? <span className="text-xs font-bold">…</span> : <Check size={14} strokeWidth={3} aria-hidden />}
                </span>
                <div className="flex flex-col gap-0.5">
                  <span className="text-[14.5px] font-bold">{k.title}</span>
                  <span className="text-[13px] text-mute">{k.detail}</span>
                </div>
                <Pill className={cx('ml-auto', k.tone === 'alert' ? 'bg-brand-soft text-brand-ink' : k.tone === 'ok' ? 'bg-done-bg text-done-fg' : 'bg-cream')}>{k.value}</Pill>
              </motion.div>
            ))}
          </section>

          <section className={cx(card, 'flex min-w-0 flex-[1.3_1_460px] flex-col gap-3.5')}>
            <div className="flex items-baseline gap-2.5">
              <h2 className="m-0 text-xl font-extrabold tracking-tight">Détections · 24 h</h2>
              <span className="text-[13px] text-mute">journaux Loki, alertes Prometheus</span>
              <span className="ml-auto text-[28px] font-extrabold tracking-tight">{data.detections24h}</span>
            </div>
            <div role="img" aria-label={`Détections par heure sur 24 heures, pic de ${maxBar} vers ${peak} h`} className="flex h-[110px] items-end gap-1">
              {data.detectionsPerHour.map((v, i) => (
                <motion.span
                  key={i}
                  title={`${i} h : ${v}`}
                  initial={{ scaleY: 0 }}
                  animate={{ scaleY: 1 }}
                  transition={{ delay: i * 0.025, duration: 0.6, ease: [0.2, 0.8, 0.2, 1] }}
                  className={cx('block flex-1 origin-bottom rounded-t', i === peak ? 'bg-brand' : 'bg-ink')}
                  style={{ height: `${Math.max(3, (v / maxBar) * 108)}px` }}
                />
              ))}
            </div>
            <div className="flex flex-col">
              {data.recentDetections.map((d, i) => (
                <div key={i} className="grid grid-cols-[56px_1fr_auto] items-center gap-3 border-t border-line-soft py-2.5 text-[13.5px]">
                  <span className="font-mono text-xs text-mute">{d.at}</span>
                  <span><b>{d.type}</b> <span className="font-mono text-xs text-body">{d.path}</span></span>
                  <Pill className={d.alert ? 'bg-brand text-white' : 'bg-done-bg text-done-fg'}>{d.action}</Pill>
                </div>
              ))}
            </div>
          </section>
        </div>

        {data.incident ? (
        <section className={cx('flex flex-col gap-4 rounded-[32px] border-2 bg-white px-7 py-6 transition-colors', allDone ? 'border-done-fg' : 'border-brand')}>
          <div className="flex flex-wrap items-center gap-2.5">
            <Pill className={allDone ? 'bg-done-fg text-white' : 'bg-brand text-white'}>{data.incident!.ref} · {allDone ? 'clos' : 'critique'}</Pill>
            <h2 className="m-0 text-xl font-extrabold tracking-tight">{data.incident!.title}</h2>
            <Button variant="primary" onClick={() => void advance()} disabled={allDone} className="ml-auto rounded-xl">
              {allDone ? 'Plan terminé' : 'Valider l’étape en cours'}
            </Button>
          </div>
          <ol className="m-0 grid list-none grid-cols-[repeat(auto-fit,minmax(170px,1fr))] gap-2 p-0">
            {steps.map((s, i) => (
              <motion.li
                key={s.label}
                layout
                className={cx(
                  'flex items-center gap-3 rounded-2xl px-3.5 py-3',
                  s.state === 'current' && 'bg-progress-bg',
                  s.state === 'done' && 'bg-cream',
                  s.state === 'todo' && 'border border-dashed border-line-strong bg-white',
                )}
              >
                <motion.span
                  key={s.state}
                  initial={{ scale: 0.4 }}
                  animate={{ scale: 1 }}
                  transition={{ type: 'spring', stiffness: 500, damping: 16 }}
                  className={cx(
                    'flex size-7 shrink-0 items-center justify-center rounded-full text-[13px] font-extrabold',
                    s.state === 'done' && 'bg-done-fg text-white',
                    s.state === 'current' && 'bg-ink text-white',
                    s.state === 'todo' && 'bg-line-soft text-mute',
                  )}
                >
                  {s.state === 'done' ? <Check size={14} strokeWidth={3} aria-hidden /> : i + 1}
                </motion.span>
                <div className="flex flex-col gap-0.5">
                  <span className="text-[14.5px] font-bold">{s.label}</span>
                  <span className="text-[12.5px] text-mute">{s.detail}</span>
                </div>
              </motion.li>
            ))}
          </ol>
        </section>
        ) : (
          <section className={cx(card, 'flex items-center gap-3')}>
            <span className="flex size-9 items-center justify-center rounded-full bg-done-bg text-done-fg"><Check size={16} strokeWidth={3} aria-hidden /></span>
            <span className="font-bold">Aucun incident en cours.</span>
            <span className="text-sm text-mute">Un incident s’ouvre automatiquement si le compte piège est utilisé.</span>
          </section>
        )}
      </main>
    </div>
  )
}
