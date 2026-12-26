import { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react'
import { money } from '../lib/money'
import { clamp, useRolling } from '../lib/motion'
import type { Message, Status } from '../lib/month'
import { StatusIcon } from './icons'

export const wholeDollars = (cents: number) => money((cents < 0 ? -1 : 1) * Math.floor(Math.abs(cents) / 100) * 100)

type Props = { tank: number; left: number; line?: number; status: Status; words?: Message; when?: [string, string] }

/** Room above the block for the words, so its edge never cuts through them. Matches --head in the styles. */
export const HEAD = 84
const from = (share: number) => `calc(${HEAD}px + ${(1 - share).toFixed(4)} * (100% - ${HEAD}px))`

/**
 * The money block as it looks inside its tile. The words are drawn twice, once light for the
 * empty part and once dark for the filled part, each cut off exactly at the surface.
 */
export function Block({ tank, left, line, status, words, when }: Props) {
  const level = tank ? clamp(left / tank) : 0
  const rolling = useRolling(left)
  const box = useRef<HTMLSpanElement>(null)

  // When the dashed line is at the same height as the number, start it after the number instead of through it.
  useLayoutEffect(() => {
    const el = box.current!
    const place = () => {
      const number = el.querySelector<HTMLElement>('.block-number')!
      const y = HEAD + (1 - (line ?? 0) / (tank || 1)) * (el.clientHeight - HEAD)
      const hit = y > number.offsetTop - 6 && y < number.offsetTop + number.offsetHeight + 4
      el.style.setProperty('--line-from', hit ? `${number.offsetLeft + number.offsetWidth + 10}px` : '0px')
    }
    place()
    const size = new ResizeObserver(place)
    size.observe(el)
    size.observe(el.querySelector('.block-number')!)
    return () => size.disconnect()
  }, [line, tank])
  const before = useRef(level)
  const [spent, setSpent] = useState<{ top: number; size: number; key: number } | null>(null)

  // The slab that was just spent slides off, so even a small purchase is easy to see.
  useEffect(() => {
    if (level < before.current) setSpent({ top: 1 - before.current, size: before.current - level, key: Date.now() })
    before.current = level
  }, [level])

  const face = (
    <>
      {line !== undefined && tank > 0 && <span className="block-line" style={{ top: from(line / tank) }} />}
      <span className="block-number" data-number>{wholeDollars(Math.max(0, rolling))}<small>left</small></span>
    </>
  )

  return (
    <span ref={box} className={`block is-${status}`} style={{ '--level': level } as CSSProperties} aria-hidden="true">
      <span className="block-top">
        {words && (
          <span className="block-words" data-words>
            <strong><StatusIcon status={status} />{words.word}</strong>
            <span>{words.detail}</span>
          </span>
        )}
        {when && <span className="block-when"><b>{when[0]}</b>{when[1]}</span>}
      </span>
      <span className="block-fill" />
      {spent && <span key={spent.key} className="block-slab" style={{ top: from(1 - spent.top), height: `max(7px, ${spent.size.toFixed(4)} * (100% - ${HEAD}px))` }} onAnimationEnd={() => setSpent(null)} />}
      <span className="block-face">{face}</span>
      <span className="block-face on-fill">{face}</span>
      {line !== undefined && tank > 0 && <span className="block-tag" style={{ top: from(line / tank) }}>Today</span>}
    </span>
  )
}
