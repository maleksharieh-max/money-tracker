import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Budgets } from './components/Budgets'
import { Card } from './components/Card'
import { CategoryIcon } from './components/icons'
import { Home } from './components/Home'
import { Live } from './components/Live'
import { Menu, type PageName } from './components/Menu'
import { NOT_SAVED } from './components/Morph'
import { Purchases } from './components/Purchases'
import { QuickAdd } from './components/QuickAdd'
import { Install, InstallFirst, isIPhone, onHomeScreen } from './components/Install'
import { Setup } from './components/Setup'
import { Sort } from './components/Sort'
import { amountAt, type Outcome } from './lib/alerts'
import { categoryName, type CategoryId } from './lib/categories'
import { dayNumber, daysBetween, monthOf, nextFirst, plainDay, toDay, type Day } from './lib/dates'
import { askToKeepData, deletePurchase, loadAll, savePlan, savePurchase, saveImport, saveSetup, saveSorted, saveStart, undoImport, type Everything, type Link } from './lib/db'
import { toSort, type Batch, type Changes, type Pile } from './lib/intake'
import { collect, disconnect, dropNote, keepPings, leaveNote } from './lib/live'
import { money } from './lib/money'
import { placeKey } from './lib/places'
import { sortable } from './lib/spending'
import { describe, planFor, quietStreak, viewMonth, type Plan, type Purchase } from './lib/month'

type From = () => HTMLElement | null
/** One page can be open over the home page, and adding or editing can open over that. */
type Screen = { name: PageName; from: From }
type Entry = { from: From; editing?: Purchase }
type Toast = { text: string; kind?: CategoryId; note?: string; key: number }

/** Everything saved. Places that used to be unknown get sorted now if the app has learned them since. */
async function fetchAll(): Promise<Everything> {
  const all = await loadAll()
  const sorted = new Map(sortable(all.purchases, all.learned).map((p) => [p.id, p]))
  if (!sorted.size) return all
  await Promise.all([...sorted.values()].map(savePurchase)).catch(() => null)
  return { ...all, purchases: all.purchases.map((p) => sorted.get(p.id) ?? p) }
}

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

export function App() {
  const today = useToday()
  const [data, setData] = useState<Everything | null>(null)
  const [broken, setBroken] = useState(false)
  const [skipInstall, setSkipInstall] = useState(false)
  const [screen, setScreen] = useState<Screen | null>(null)
  const [entry, setEntry] = useState<Entry | null>(null)
  // True from the moment something opens until the moment it starts to close.
  const [behind, setBehind] = useState(false)
  const [menu, setMenu] = useState<From | null>(null)
  const [toast, setToast] = useState<Toast | null>(null)
  const toastKey = useRef(0)

  const load = useCallback(() => {
    setBroken(false)
    fetchAll().then(setData, () => setBroken(true))
  }, [])
  useEffect(load, [load])

  useEffect(() => {
    if (!toast) return
    const timer = setTimeout(() => setToast(null), 3500)
    return () => clearTimeout(timer)
  }, [toast])

  const say = useCallback((text: string, kind?: CategoryId, note?: string) => setToast({ text, kind, note, key: ++toastKey.current }), [])
  const forward = useCallback(() => setBehind(false), [])
  const stay = useCallback(() => {}, [])
  const closeScreen = useCallback(() => setScreen(null), [])
  const closeMenu = useCallback(() => setMenu(null), [])
  const closeEntry = useCallback(() => setEntry(null), [])

  /** Something came in from the iPhone. Reload, so the pile moves, and say what it was. */
  const arrived = useCallback((all: Outcome[]) => {
    fetchAll().then(setData, () => {})
    const bought = all.flatMap((o) => (o.kind === 'purchase' && o.isNew ? [o.purchase] : []))
    if (bought.length === 1) {
      say(amountAt(bought[0], money), bought[0].category)
    } else if (bought.length) say(`${bought.length} purchases came in`)
    const early = all.flatMap((o) => (o.kind === 'early' ? [o] : [])).at(-1)
    if (!bought.length && early) say(amountAt(early, money), undefined, `It works. Counting starts ${plainDay(early.startsOn)}`)
    if (!bought.length && !early && all.some((o) => o.kind === 'test')) say('Your shortcut got through')
  }, [say])

  // While the app is on screen, keep checking for purchases. It asks nobody anything until a relay is connected.
  const linked = Boolean(data?.link)
  useEffect(() => {
    if (!linked) return
    let busy = false
    const check = async () => {
      if (busy || document.visibilityState !== 'visible') return
      busy = true
      const got = await collect().catch(() => []) // offline is fine, they wait
      busy = false
      if (got.length) arrived(got)
    }
    const heard = (e: MessageEvent) => {
      if (e.data?.type !== 'arrived') return
      if (e.data.outcomes.length) arrived(e.data.outcomes as Outcome[])
      else void check()
    }
    void check()
    const timer = setInterval(check, 8000)
    document.addEventListener('visibilitychange', check)
    navigator.serviceWorker?.addEventListener('message', heard)
    return () => {
      clearInterval(timer)
      document.removeEventListener('visibilitychange', check)
      navigator.serviceWorker?.removeEventListener('message', heard)
    }
  }, [linked, arrived])

  const link = data?.link
  useEffect(() => { if (link) void keepPings(link) }, [link])
  useEffect(() => { if (data?.link) void leaveNote(data) }, [data])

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

  // Before the start date the home page shows the first day, full and untouched.
  const startsOn = data?.startsOn ?? null
  const notYet = Boolean(startsOn && today < startsOn)
  const day = notYet ? startsOn! : today
  const plan = data ? planFor(data.plans, monthOf(day)) : undefined
  const counted = useMemo(() => (data ? (startsOn ? data.purchases.filter((p) => p.date >= startsOn || monthOf(p.date) !== monthOf(startsOn)) : data.purchases) : []), [data, startsOn])
  const view = useMemo(() => (data && plan ? viewMonth(plan, counted, day, data.opening[monthOf(day)]) : null), [data, plan, counted, day])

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
        <Setup today={today} onDone={async (p, already, on) => {
          const ok = await attempt(() => saveSetup(p, already, today, on))
          if (ok) {
            void askToKeepData()
            load()
          }
          return ok
        }} />
        <ToastBar toast={toast} />
      </>
    )
  }

  const put = (p: Purchase) => setData((d) => d && { ...d, purchases: [...d.purchases.filter((x) => x.id !== p.id), p] })
  const drop = (id: string) => setData((d) => d && { ...d, purchases: d.purchases.filter((x) => x.id !== id) })

  async function remove(p: Purchase) {
    if (!(await attempt(() => deletePurchase(p.id)))) return false
    drop(p.id)
    say(`Deleted ${money(p.cents)}`)
    return true
  }

  function saved(p: Purchase, isNew: boolean) {
    put(p)
    if (isNew) return say(`${money(p.cents, { alwaysCents: true })}${p.place ? ` at ${p.place}` : ''}`, p.category)
    const was = data!.purchases.find((x) => x.id === p.id)
    if (!p.place || was?.category === p.category) return say('Changes saved')
    // Moving one purchase teaches the app where that place belongs.
    const key = placeKey(p.place)
    const same = data!.purchases.filter((x) => x.id !== p.id && x.unsorted && placeKey(x.place ?? '') === key).map(({ unsorted: _, ...x }) => ({ ...x, category: p.category }))
    void attempt(() => saveSorted(key, p.category, [p, ...same])).then((ok) => {
      if (!ok) return
      load()
      say(`${p.place} goes to ${categoryName(p.category)} from now on`)
    })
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

  const toGo = notYet ? daysBetween(today, day) : 0
  const words = notYet
    ? { word: `Starts ${plainDay(day)}`, detail: toGo === 1 ? 'Tomorrow' : `${toGo} days to go` }
    : describe(view, quietStreak(plan, data.purchases, today, data.startedOn ?? today), money)
  // Only offered in the month it was set up, when waiting for the 1st still makes sense.
  const canWait = dayNumber(today) > 1 && data.startedOn !== null && monthOf(data.startedOn) === monthOf(today)
  const start = notYet ? { on: day, set: true } : canWait ? { on: nextFirst(today), set: false } : null

  const waiting = notYet ? 0 : toSort(data.purchases).length

  function openEntry(next: Entry) {
    if (notYet && !next.editing) return say('Nothing to add yet', undefined, `Counting starts ${plainDay(day)}`)
    setToast(null)
    setEntry(next)
    setBehind(true)
  }
  function openMenu(from: From) {
    setToast(null)
    setMenu(() => from)
    setBehind(true)
  }
  /** Pages open out of their row in the menu. Once one covers the menu, the menu is put away, so closing goes straight home. */
  function openPage(name: PageName, row: HTMLElement) {
    if (name === 'start') return void changeStart(notYet ? null : nextFirst(today))
    const button = menu
    setScreen({ name, from: () => (row.isConnected ? row : (button?.() ?? null)) })
    setTimeout(closeMenu, 560)
  }

  async function changeStart(on: Day | null) {
    if (!(await attempt(() => saveStart(on, today)))) return
    load()
    setMenu(null)
    setBehind(false)
    if (on) say('You\u2019re all set', undefined, `Nothing counts until ${plainDay(on)}`)
    else say('Counting from today')
  }

  async function bringIn(c: Changes) {
    const ok = await attempt(() => saveImport(c))
    if (ok) {
      load()
      const [n, joined] = [c.batch.added.length, c.batch.before.length]
      say(n ? `Added ${n} ${n === 1 ? 'purchase' : 'purchases'}` : `Joined ${joined} ${joined === 1 ? 'purchase' : 'purchases'}`)
    }
    return ok
  }
  async function takeBack(b: Batch) {
    const ok = await attempt(() => undoImport(b))
    if (ok) load()
    return ok
  }
  async function sort(pile: Pile, category: CategoryId) {
    const done = pile.items.map(({ unsorted: _, ...p }) => ({ ...p, category }))
    const key = placeKey(pile.place)
    const ok = await attempt(() => saveSorted(key, category, done))
    if (ok) setData((d) => d && { ...d, learned: { ...d.learned, [key]: category }, purchases: [...d.purchases.filter((p) => !done.some((x) => x.id === p.id)), ...done] })
    return ok
  }

  async function unlink(l: Link) {
    await attempt(() => disconnect(l))
    await dropNote()
    load()
  }

  const close = { onClose: closeScreen, onLeave: forward }
  // An open page covers everything outside it, so the message has to sit inside whichever is showing.
  const message = <ToastBar toast={toast} />

  return (
    <>
      <Home onSort={(from) => { setToast(null); setScreen({ name: 'sort', from }); setBehind(true) }} plan={plan} view={view} words={words} purchases={counted} today={day} notYet={notYet} behind={behind} waiting={waiting} message={screen ? null : message}
        onAdd={(from) => openEntry({ from })} onEdit={(editing, from) => openEntry({ editing, from })} onMenu={openMenu} />
      {menu && <Menu view={view} waiting={waiting} live={linked} start={start} from={menu} onOpen={openPage} onClose={closeMenu} onLeave={forward} />}
      {screen?.name === 'install' && <Install from={screen.from} {...close} />}
      {screen?.name === 'budgets' && <Budgets plan={plan} from={screen.from} onSave={changePlan} {...close} />}
      {screen?.name === 'sort' && <Sort plan={plan} purchases={data.purchases} today={today} from={screen.from} onSort={sort} {...close} />}
      {screen?.name === 'card' && (
        <Card purchases={data.purchases} seen={data.seen} learned={data.learned} opening={data.opening} last={data.lastImport} today={today} from={screen.from}
          onImport={bringIn} onUndo={takeBack} {...close}
          live={<Live link={data.link} heard={data.heard} skipped={data.skipped} purchases={data.purchases} today={today} startsOn={data.startsOn} onChange={load} onDisconnect={unlink} />} />
      )}
      {screen?.name === 'purchases' && (
        <Purchases purchases={data.purchases} opening={data.opening} planFor={(m) => planFor(data.plans, m) ?? plan} today={today} from={screen.from} message={message}
          onEdit={(editing, from) => openEntry({ editing, from })} {...close} />
      )}
      {entry && (
        <QuickAdd plan={plan} view={view} today={today} editing={entry.editing} from={entry.from}
          onSave={(p) => attempt(() => savePurchase(p))} onSaved={saved} onDelete={remove} onClose={closeEntry} onLeave={screen ? stay : forward} />
      )}
    </>
  )
}

function ToastBar({ toast }: { toast: Toast | null }) {
  return (
    <div className="toast-area" role="status">
      {toast && (
        <div className="toast" key={toast.key}><span>{toast.text}</span>{toast.kind && <span className="toast-kind"><CategoryIcon id={toast.kind} size={19} />{categoryName(toast.kind)}</span>}{toast.note && <span className="toast-kind">{toast.note}</span>}</div>
      )}
    </div>
  )
}
