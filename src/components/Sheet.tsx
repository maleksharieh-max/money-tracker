import { useCallback, useEffect, useRef, type ReactNode } from 'react'

type Props = {
  title: string
  onClose: () => void
  /** Gives the content a way to close the sheet with its animation. */
  children: (close: (then?: () => void) => void) => ReactNode
  tall?: boolean
  hideTitle?: boolean
}

/** Shown inside the sheet, because messages on the home screen are hidden behind it. */
export const NOT_SAVED = 'That didn\u2019t save. Close the app, open it and try again.'

const QUICK = 190

/** A panel that slides up from the bottom, where a thumb can reach it. */
export function Sheet({ title, onClose, children, tall, hideTitle }: Props) {
  const ref = useRef<HTMLDialogElement>(null)
  const closing = useRef(false)

  useEffect(() => {
    const el = ref.current!
    if (!el.open) el.showModal()
    return () => el.close()
  }, [])

  const close = useCallback(
    (then?: () => void) => {
      if (closing.current) return
      closing.current = true
      const still = matchMedia('(prefers-reduced-motion: reduce)').matches
      ref.current?.classList.add('is-closing')
      setTimeout(() => {
        onClose()
        then?.()
      }, still ? 0 : QUICK)
    },
    [onClose],
  )

  return (
    <dialog
      ref={ref}
      className={`sheet${tall ? ' is-tall' : ''}`}
      aria-label={title}
      onCancel={(e) => {
        e.preventDefault()
        close()
      }}
      onClick={(e) => {
        if (e.target === ref.current) close()
      }}
    >
      <div className="sheet-body">
        <header className="sheet-head">
          <h2 className={hideTitle ? 'sr-only' : undefined}>{title}</h2>
          <button type="button" className="close" onClick={() => close()} aria-label="Close">
            <svg viewBox="0 0 24 24" width="22" height="22" aria-hidden="true">
              <path d="M5 5l14 14M19 5L5 19" stroke="currentColor" strokeWidth="2.6" strokeLinecap="round" />
            </svg>
          </button>
        </header>
        {children(close)}
      </div>
    </dialog>
  )
}
