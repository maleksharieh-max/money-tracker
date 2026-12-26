import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Budgets } from './components/Budgets'
import { StatusIcon } from './components/icons'
import { Purchases } from './components/Purchases'
import { QuickAdd } from './components/QuickAdd'
import { InstallFirst, Setup } from './components/Setup'
import { NOT_SAVED } from './components/Sheet'
import { Tank } from './components/Tank'
import { categoryName } from './lib/categories'
import { monthName, toDay, type Day } from './lib/dates'
import { askToKeepData, deletePurchase, loadAll, savePlan, savePurchase, saveSetup, type Everything } from './lib/db'
import { money } from './lib/money'
import { describe, planFor, quietStreak, viewMonth, type Plan, type Purchase } from './lib/month'

type Screen = { name: 'home' | 'add' | 'budgets' | 'purchases' } | { name: 'edit'; purchase: Purchase }
type Toast = { text: string; undo?: () => void; key: number }

/** Today's date, kept right when the app is left open past midnight or reopened days later. */
function useToday(): Day {
  const [today, setToday] = useState(() => toDay(new Date()))
  useEffect(() => {
    const check = () => setToday(toDay(new Date()))
    const timer = setInterval(check, 30_000)
    document.addEventListener('visibilitychange', check)
    addEventListener('pageshow', check)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', check)
      removeEventListener('pageshow', check)
    }
  }, [])
  return today
}

const onHomeScreen = () => matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true
const isIPhone = () => /iPhone|iPad|iPod/.test(navigator.userAgent)

export function App() {
  const today = useToday()
  const [data, setData] = useState<Everything | null>(null)
  const [broken, setBroken] = useState(false)
  const [skipInstall, setSkipInstall] = useState(false)
  const [screen, setScreen] = useState<Screen>({ name: 'home' })
  const [toast, setToast] = useState<Toast | null>(null)
  const toastKey = useRef(0)

  const load = useCallback(() => {
    setBroken(false)
    loadAll().then(setData, () => setBroken(true))
  }, [])
  useEffect(load, [load])

  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => setToast(null), toast.undo ? 6000 : 3500)
    return () => clearTimeout(timer)
  }, [toast])

  const say = (text: string, undo?: () => void) => setToast({ text, undo, key: ++toastKey.current })
  const home = useCallback(() => setScreen({ name: 'home' }), [])

  /** Runs a save and says so plainly if the phone refuses it. */
  async function attempt(work: () => Promise<unknown>): Promise<boolean> {
    try {
      await work()
      return true
    } catch {
      say(NOT_SAVED)
      return false
    }
  }

  const plan = data ? planFor(data.plans, today.slice(0, 7)) : undefined
  const view = useMemo(() => (data && plan ? viewMonth(plan, data.purchases, today, data.opening[today.slice(0, 7)]) : null), [data, plan, today])

  if (broken) {
    return (
      <main className="stuck">
        <h1>Can&rsquo;t open your saved data</h1>
        <p>This can happen in a private tab, or when the phone is out of space. Nothing has been deleted.</p>
        <button type="button" className="primary" onClick={load}>Try again</button>
      </main>
    )
  }
  if (!data) return null
  if (!plan || !view) {
    if (isIPhone() && !onHomeScreen() && !skipInstall) return <InstallFirst onSkip={() => setSkipInstall(true)} />
    return (
      <>
        <Setup today={today} onDone={async (p, already) => {
          const ok = await attempt(() => saveSetup(p, already, today))
          if (ok) {
            void askToKeepData()
            load()
          }
          return ok
        }} />
        <ToastBar toast={toast} onDone={() => setToast(null)} />
      </>
    )
  }

  const put = (p: Purchase) => setData((d) => d && { ...d, purchases: [...d.purchases.filter((x) => x.id !== p.id), p] })
  const drop = (id: string) => setData((d) => d && { ...d, purchases: d.purchases.filter((x) => x.id !== id) })

  async function remove(p: Purchase) {
    if (!(await attempt(() => deletePurchase(p.id)))) return false
    drop(p.id)
    say(`Deleted ${money(p.cents)}`, () => void attempt(() => savePurchase(p)).then((ok) => ok && put(p)))
    return true
  }

  function saved(p: Purchase, isNew: boolean) {
    put(p)
    if (!isNew) return say('Changes saved')
    say(`Saved ${money(p.cents)}, ${categoryName(p.category)}`, () => void attempt(() => deletePurchase(p.id)).then((ok) => ok && drop(p.id)))
  }

  async function changePlan(next: Omit<Plan, 'month'>) {
    const p: Plan = { ...next, month: today.slice(0, 7) }
    const ok = await attempt(() => savePlan(p))
    if (ok) {
      setData((d) => d && { ...d, plans: [...d.plans.filter((x) => x.month !== p.month), p] })
      say('Budgets saved')
    }
    return ok
  }

  const words = describe(view, quietStreak(plan, data.purchases, today, data.startedOn ?? today), money)
  const [safeDollars, safeCents] = money(view.safeToday, { alwaysCents: true }).split('.')

  return (
    <>
      <main className={`home is-${view.status}`}>
        <div className="wall" aria-hidden="true"><i /><i /></div>
        <header>
          <StatusIcon status={view.status} />
          <div className="say">
            <h1>{words.word}</h1>
            <p>{words.detail}</p>
          </div>
          <p className="month"><b>{monthName(view.month)}</b>{view.daysLeft === 1 ? 'Last day' : `${view.daysLeft} days left`}</p>
        </header>
        <Tank tank={plan.tank} left={view.left} save={plan.save} line={view.line} status={view.status}
          label={`${words.word}. ${money(Math.max(0, view.left))} left of ${money(plan.tank)}. Today\u2019s line is ${money(view.line)}.`} />
        <section className="sill">
          <ToastBar toast={toast} onDone={() => setToast(null)} />
          <div className="numbers">
            <p className="safe"><strong>{safeDollars}<sup>.{safeCents}</sup></strong>safe to spend today</p>
            <p className="ess"><strong>{money(Math.round(view.essentials / 100) * 100)}</strong>on essentials</p>
          </div>
          <nav>
            <button type="button" className="tab" onClick={() => setScreen({ name: 'purchases' })}>
              <svg viewBox="0 0 28 28" width="28" height="28" aria-hidden="true"><path d="M3 5.5A1.5 1.5 0 0 1 4.5 4h3A1.5 1.5 0 0 1 9 5.5v2A1.5 1.5 0 0 1 7.5 9h-3A1.5 1.5 0 0 1 3 7.5zm0 7A1.5 1.5 0 0 1 4.5 11h3A1.5 1.5 0 0 1 9 12.5v2A1.5 1.5 0 0 1 7.5 16h-3A1.5 1.5 0 0 1 3 14.5zm0 7A1.5 1.5 0 0 1 4.5 18h3A1.5 1.5 0 0 1 9 19.5v2A1.5 1.5 0 0 1 7.5 23h-3A1.5 1.5 0 0 1 3 21.5zM12 5h13v3H12zm0 7h10v3H12zm0 7h13v3H12z" fill="currentColor" /></svg>
              Purchases
            </button>
            <button type="button" className="plus" aria-label="Add a purchase" onClick={() => { setToast(null); setScreen({ name: 'add' }) }}>
              <svg viewBox="0 0 40 40" width="40" height="40" aria-hidden="true"><path d="M20 6v28M6 20h28" stroke="currentColor" strokeWidth="5" strokeLinecap="round" /></svg>
            </button>
            <button type="button" className="tab" onClick={() => setScreen({ name: 'budgets' })}>
              <svg viewBox="0 0 28 28" width="28" height="28" aria-hidden="true"><path d="M3 3h6.5v2H9v16.3a2.75 2.75 0 0 1-5.5 0V5H3zm2.5 2v6H7V5zM10.75 3h6.5v2h-.5v16.3a2.75 2.75 0 0 1-5.5 0V5h-.5zm2.5 2v10h1.5V5zM18.5 3H25v2h-.5v16.3a2.75 2.75 0 0 1-5.5 0V5h-.5zM21 5v3h1.5V5z" fill="currentColor" fillRule="evenodd" /></svg>
              Budgets
            </button>
          </nav>
        </section>
      </main>
      {(screen.name === 'add' || screen.name === 'edit') && (
        <QuickAdd plan={plan} view={view} today={today} editing={screen.name === 'edit' ? screen.purchase : undefined}
          onSave={(p) => attempt(() => savePurchase(p))} onSaved={saved} onDelete={remove} onClose={home} />
      )}
      {screen.name === 'budgets' && <Budgets plan={plan} view={view} onSave={changePlan} onClose={home} />}
      {screen.name === 'purchases' && (
        <Purchases purchases={data.purchases} opening={data.opening} planFor={(m) => planFor(data.plans, m) ?? plan} today={today}
          onEdit={(purchase) => setScreen({ name: 'edit', purchase })} onClose={home} />
      )}
    </>
  )
}

function ToastBar({ toast, onDone }: { toast: Toast | null; onDone: () => void }) {
  return (
    <div className="toast-area" role="status">
      {toast && (
        <div className="toast" key={toast.key}>
          <span>{toast.text}</span>
          {toast.undo && <button type="button" onClick={() => { toast.undo!(); onDone() }}>Undo</button>}
        </div>
      )}
    </div>
  )
}
