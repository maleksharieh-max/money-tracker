import { useCallback, useEffect, useLayoutEffect, useRef, type ReactNode } from 'react'
import { isStill } from '../lib/motion'
import { Cross } from './icons'

/** Shown on the open screen, because messages on the home screen are hidden behind it. */
export const NOT_SAVED = 'That didn\u2019t save. Close the app, open it and try again.'

type Props = {
  title: string
  /** The thing that was tapped. The screen grows out of it and goes back into it. */
  from: () => HTMLElement | null
  onClose: () => void
  /** Called the moment it starts closing, so the home screen can come forward at the same time. */
  onLeave: () => void
  /** Grow as a circle, for the round + button. */
  round?: boolean
  className?: string
  hideTitle?: boolean
  children: (close: (then?: () => void) => void) => ReactNode
}

const OPEN = 520
const SHUT = 360

/** A full screen that opens out of whatever was tapped. */
export function Morph({ title, from, onClose, onLeave, round, className = '', hideTitle, children }: Props) {
  const ref = useRef<HTMLDialogElement>(null)
  const closing = useRef(false)

  const shape = useCallback((): [string, string] => {
    const el = from()
    const me = ref.current!.getBoundingClientRect()
    if (!el?.isConnected) return ['inset(45% 45% 45% 45% round 24px)', 'inset(0px 0px 0px 0px round 0px)']
    const r = el.getBoundingClientRect()
    if (round) {
      const x = r.left + r.width / 2 - me.left
      const y = r.top + r.height / 2 - me.top
      const far = Math.hypot(Math.max(x, me.width - x), Math.max(y, me.height - y))
      return [`circle(${Math.min(r.width, r.height) / 2}px at ${x}px ${y}px)`, `circle(${Math.ceil(far)}px at ${x}px ${y}px)`]
    }
    const radius = getComputedStyle(el).borderTopLeftRadius
    return [`inset(${r.top - me.top}px ${me.right - r.right}px ${me.bottom - r.bottom}px ${r.left - me.left}px round ${radius})`, 'inset(0px 0px 0px 0px round 0px)']
  }, [from, round])

  useLayoutEffect(() => {
    const el = ref.current!
    if (!el.open) el.showModal()
    if (!isStill()) {
      const [small, full] = shape()
      const grow = el.animate([{ clipPath: small }, { clipPath: full }], { duration: OPEN, easing: 'cubic-bezier(.3,.85,.2,1)' })
      // The big number in a tile slides and scales into the big number on its screen.
      const hero = el.querySelector<HTMLElement>('[data-hero]')
      const source = from()?.querySelector<HTMLElement>('[data-hero]')
      if (hero && source) {
        const a = source.getBoundingClientRect()
        const b = hero.getBoundingClientRect()
        const scale = parseFloat(getComputedStyle(source).fontSize) / parseFloat(getComputedStyle(hero).fontSize)
        hero.animate([{ transform: `translate(${a.left - b.left}px, ${a.top - b.top}px) scale(${scale})` }, { transform: 'none' }], { duration: OPEN, easing: 'cubic-bezier(.3,.85,.2,1)' })
      }
      return () => {
        grow.cancel()
        el.close()
      }
    }
    return () => el.close()
  }, [shape, from])

  // The screen underneath can change size while this is open (keyboard, rotation), so measure again on the way out.
  const close = useCallback(
    (then?: () => void) => {
      if (closing.current) return
      closing.current = true
      onLeave()
      const el = ref.current!
      const end = () => {
        onClose()
        then?.()
      }
      if (isStill()) return end()
      const [small, full] = shape()
      el.classList.add('is-closing')
      el.animate([{ clipPath: full }, { clipPath: small }], { duration: SHUT, easing: 'cubic-bezier(.45,0,.15,1)', fill: 'forwards' })
      setTimeout(end, SHUT - 10)
    },
    [onClose, onLeave, shape],
  )

  useEffect(() => {
    closing.current = false
  }, [])

  return (
    <dialog
      ref={ref}
      className={`page ${round ? 'is-round' : ''} ${className}`}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
    >
      <header className="page-head">
        <h2 className={hideTitle ? 'sr-only' : undefined}>{title}</h2>
        <button type="button" className="round-button" onClick={() => close()} aria-label="Close"><Cross /></button>
      </header>
      {children(close)}
    </dialog>
  )
}
