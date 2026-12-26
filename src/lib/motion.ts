import { useEffect, useRef, useState } from 'react'

export const isStill = () => matchMedia('(prefers-reduced-motion: reduce)').matches
export const clamp = (n: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, n))
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t
export const easeOut = (t: number) => 1 - (1 - t) ** 4
export const easeInOut = (t: number) => (t < 0.5 ? 4 * t * t * t : 1 - (-2 * t + 2) ** 3 / 2)

/** Runs `step` from 0 to 1 over `ms`. Jumps straight to the end when the phone asks for less motion. */
export function animate(ms: number, step: (t: number) => void, done?: () => void): () => void {
  if (isStill() || ms <= 0) {
    step(1)
    done?.()
    return () => {}
  }
  let id = 0
  let start: number | null = null
  const frame = (now: number) => {
    start ??= now
    const t = clamp((now - start) / ms)
    step(t)
    if (t < 1) id = requestAnimationFrame(frame)
    else done?.()
  }
  id = requestAnimationFrame(frame)
  return () => cancelAnimationFrame(id)
}

/** A number that rolls to its new value instead of jumping. */
export function useRolling(target: number): number {
  const [shown, setShown] = useState(target)
  const from = useRef(target)
  useEffect(() => {
    const start = from.current
    if (start === target) return
    return animate(700, (t) => {
      from.current = Math.round(lerp(start, target, easeOut(t)))
      setShown(from.current)
    })
  }, [target])
  return shown
}
