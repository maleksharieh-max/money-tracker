import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Budgets } from './components/Budgets'
import { Card } from './components/Card'
import { CategoryIcon } from './components/icons'
import { Home } from './components/Home'
import { Menu, type PageName } from './components/Menu'
import { NOT_SAVED } from './components/Morph'
import { Purchases } from './components/Purchases'
import { QuickAdd } from './components/QuickAdd'
import { Install, InstallFirst, isIPhone, onHomeScreen } from './components/Install'
import { Setup } from './components/Setup'
import { Sort } from './components/Sort'
import { categoryName, type CategoryId } from './lib/categories'
import { dayNumber, daysBetween, monthOf, nextFirst, plainDay, toDay, type Day } from './lib/dates'
import { askToKeepData, deletePurchase, loadAll, savePlan, savePurchase, saveImport, saveSetup, saveSorted, saveStart, undoImport, type Everything } from './lib/db'
import { checkedUpTo, compare, readFile, settle, toSort, type Batch, type Changes, type Parsed, type Pile } from './lib/intake'
import { amountAt, money } from './lib/money'
import { placeKey } from './lib/places'
import { sortable } from './lib/spending'
import { describe, planFor, quietStreak, viewMonth, type Plan, type Purchase } from './lib/month'

type From = () => HTMLElement | null
/** One page can be open over the home page, and adding or editing can open over that. */
type Screen = { name: PageName; from: From; file?: Parsed }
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

  const checked = checkedUpTo(data.purchases)
  const since = checked ? daysBetween(checked, today) : null
  const card = !data.purchases.some((p) => p.tap) ? 'Load what your iPhone wrote down' : since === null ? 'Not checked against your bank yet' : since > 9 ? `${since} days since you checked your bank` : 'Checked against your bank'

  const waiting = notYet ? 0 : toSort(data.purchases).length

  function openEntry(next: Entry) {
    // Before the start there's nothing to type in, but the list can be tried out.
    if (notYet && !next.editing) {
      setToast(null)
      setScreen({ name: 'card', from: next.from })
      return setBehind(true)
    }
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
      const only = c.put.find((p) => p.id === c.batch.added[0])
      if (n === 1 && only) say(amountAt(only), only.category)
      else if (n + joined) say(n ? `Added ${n} ${n === 1 ? 'purchase' : 'purchases'}` : `Joined ${joined} ${joined === 1 ? 'purchase' : 'purchases'}`)
    }
    return ok
  }
  /** Most lists from the phone need no questions, so they're saved right away. A bank file is always shown first. */
  async function takeFile(f: File, done: () => void): Promise<{ review?: Parsed; problem?: string }> {
    const text = await f.text().catch(() => null)
    const parsed = text === null ? null : readFile(text)
    if (!parsed) return { problem: 'That file isn\u2019t one I can read. It should be money.txt from Shortcuts, or the CSV from your bank\u2019s website.' }
    const p = compare(parsed, data!.purchases, data!.seen, data!.learned, startsOn)
    if (parsed.kind === 'bank' || p.maybe.length || p.unclear.length) return { review: parsed }
    if (p.fresh.length + p.same.length) {
      if (!(await bringIn(settle(p, new Set(), data!.seen, data!.opening, Date.now(), () => crypto.randomUUID())))) return { problem: NOT_SAVED }
    } else if (p.early.length) say(amountAt(p.early.at(-1)!), undefined, `It works. Counting starts ${plainDay(startsOn!)}`)
    else if (parsed.rows.length) say('Nothing new on the list')
    else if (parsed.blank) say('Your shortcut works', undefined, 'Now pay for something with a tap')
    else say('There\u2019s nothing on the list yet')
    done()
    return {}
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

  const close = { onClose: closeScreen, onLeave: forward }
  // An open page covers everything outside it, so the message has to sit inside whichever is showing.
  const message = <ToastBar toast={toast} />

  return (
    <>
      <Home onSort={(from) => { setToast(null); setScreen({ name: 'sort', from }); setBehind(true) }} plan={plan} view={view} words={words} purchases={counted} today={day} notYet={notYet} behind={behind} waiting={waiting} message={screen ? null : message}
        onAdd={(from) => openEntry({ from })} onEdit={(editing, from) => openEntry({ editing, from })} onMenu={openMenu} />
      {menu && <Menu view={view} waiting={waiting} card={card} start={start} from={menu} onOpen={openPage} onClose={closeMenu} onLeave={forward} />}
      {screen?.name === 'install' && <Install from={screen.from} {...close} />}
      {screen?.name === 'budgets' && <Budgets plan={plan} from={screen.from} onSave={changePlan} {...close} />}
      {screen?.name === 'sort' && <Sort plan={plan} purchases={data.purchases} today={today} from={screen.from} onSort={sort} {...close} />}
      {screen?.name === 'card' && (
        <Card purchases={data.purchases} seen={data.seen} learned={data.learned} opening={data.opening} last={data.lastImport} today={today} from={screen.from}
          startsOn={startsOn} file={screen.file ?? null} onFile={takeFile} onImport={bringIn} onUndo={takeBack} {...close} />
      )}
      {screen?.name === 'purchases' && (
        <Purchases purchases={data.purchases} opening={data.opening} planFor={(m) => planFor(data.plans, m) ?? plan} today={today} from={screen.from} message={message}
          onEdit={(editing, from) => openEntry({ editing, from })} {...close} />
      )}
      {entry && (
        <QuickAdd plan={plan} view={view} today={today} editing={entry.editing} from={entry.from}
          onFile={async (f, done) => {
            const got = await takeFile(f, done)
            // Something on it needs an answer, so carry on over on the card page.
            if (got.review) { setScreen({ name: 'card', from: entry.from, file: got.review }); setTimeout(closeEntry, 560) }
            return got.problem
          }}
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
