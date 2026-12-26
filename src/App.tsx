import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { BlockScreen, type BlockView } from './components/BlockScreen'
import { Budgets } from './components/Budgets'
import { Home, type TileName } from './components/Home'
import { NOT_SAVED } from './components/Morph'
import { EssentialsPage, SafePage, SavingsPage } from './components/Pages'
import { Purchases } from './components/Purchases'
import { QuickAdd } from './components/QuickAdd'
import { InstallFirst, Setup } from './components/Setup'
import { categoryName } from './lib/categories'
import { toDay, type Day } from './lib/dates'
import { askToKeepData, deletePurchase, loadAll, savePlan, savePurchase, saveSetup, type Everything } from './lib/db'
import { money } from './lib/money'
import { describe, planFor, quietStreak, viewMonth, type Plan, type Purchase } from './lib/month'

type From = () => HTMLElement | null
/** One screen can be open over the dashboard, and adding or editing can open over that. */
type Screen = { name: 'block'; start: BlockView } | { name: 'safe' | 'essentials' | 'savings' | 'purchases' | 'budgets'; from: From }
type Entry = { from: From; editing?: Purchase }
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
  const [screen, setScreen] = useState<Screen | null>(null)
  const [entry, setEntry] = useState<Entry | null>(null)
  // True from the moment something opens until the moment it starts to close.
  const [behind, setBehind] = useState(false)
  const [source, setSource] = useState<TileName | null>(null)
  const main = useRef<HTMLButtonElement>(null)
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
  const forward = useCallback(() => setBehind(false), [])
  const stay = useCallback(() => {}, [])
  const closeScreen = useCallback(() => { setScreen(null); setSource(null) }, [])
  const closeEntry = useCallback(() => setEntry(null), [])
  const mainTile = useCallback(() => main.current, [])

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

  function show(next: Screen, tile: TileName | null) {
    setToast(null)
    setSource(tile)
    setScreen(next)
    setBehind(true)
  }
  function openEntry(next: Entry) {
    setToast(null)
    setEntry(next)
    setBehind(true)
  }
  const page = { plan, view, onClose: closeScreen, onLeave: forward }
  // An open screen covers everything outside it, so the message has to sit inside whichever is showing.
  const message = <ToastBar toast={toast} onDone={() => setToast(null)} />

  return (
    <>
      <Home plan={plan} view={view} words={words} behind={behind} source={source} main={main}
        onTile={(name, el) => {
          if (name === 'main') show({ name: 'block', start: 0 }, 'main')
          else if (name === 'types') show({ name: 'block', start: 1 }, 'main')
          else if (name === 'days') show({ name: 'block', start: 2 }, 'main')
          else show({ name, from: () => el }, name)
        }}
        onDock={(name, el) => (name === 'add' ? openEntry({ from: () => el }) : show({ name, from: () => el }, null))}
      />
      {screen?.name !== 'block' && screen?.name !== 'purchases' && message}
      {screen?.name === 'block' && (
        <BlockScreen start={screen.start} plan={plan} view={view} words={words} purchases={data.purchases} today={today} tile={mainTile} message={message}
          onAdd={(from) => openEntry({ from })} onEdit={(editing, from) => openEntry({ editing, from })} onLeave={forward} onClose={closeScreen} />
      )}
      {screen?.name === 'safe' && <SafePage {...page} from={screen.from} />}
      {screen?.name === 'essentials' && <EssentialsPage {...page} from={screen.from} />}
      {screen?.name === 'savings' && <SavingsPage {...page} from={screen.from} />}
      {screen?.name === 'budgets' && <Budgets plan={plan} from={screen.from} onSave={changePlan} onClose={closeScreen} onLeave={forward} />}
      {screen?.name === 'purchases' && (
        <Purchases purchases={data.purchases} opening={data.opening} planFor={(m) => planFor(data.plans, m) ?? plan} today={today} from={screen.from} message={message}
          onEdit={(editing, from) => openEntry({ editing, from })} onClose={closeScreen} onLeave={forward} />
      )}
      {entry && (
        <QuickAdd plan={plan} view={view} today={today} editing={entry.editing} from={entry.from}
          onSave={(p) => attempt(() => savePurchase(p))} onSaved={saved} onDelete={remove} onClose={closeEntry} onLeave={screen ? stay : forward} />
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
