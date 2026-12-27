import { useEffect, useRef } from 'react'
import type { MonthView, Plan } from '../lib/month'
import { drawPile, sceneFor } from '../lib/pile'
import { wholeDollars } from './Home'

/** A still picture of the pile, used while setting up. */
export function PilePicture({ plan, view }: { plan: Plan | null; view: MonthView | null }) {
  const ref = useRef<HTMLCanvasElement>(null)
  useEffect(() => {
    const cv = ref.current!
    const draw = () => {
      const [w, h] = [cv.clientWidth, cv.clientHeight]
      const dpr = Math.min(3, devicePixelRatio || 1)
      cv.width = Math.round(w * dpr)
      cv.height = Math.round(h * dpr)
      const g = cv.getContext('2d')
      if (!g) return
      g.setTransform(dpr, 0, 0, dpr, 0, 0)
      const style = getComputedStyle(cv)
      const color = (name: string) => style.getPropertyValue(name).trim()
      if (!plan || !view) {
        g.fillStyle = color('--ghost')
        for (let i = 0; i < 30; i++) g.fillRect(0, (i * h) / 30, w - 62 - ((i * 7919) % 11) / 3, h / 30 - 1.2)
        return
      }
      drawPile(g, sceneFor(plan, view), {
        w, h, right: w - 62, top: 0, base: h, v: 0, strip: { top: 0, tall: h }, days: { base: h, tall: h },
        colors: { ghost: color('--ghost'), ink: color('--ink'), soft: color('--ink-2'), spent: color('--spent'), tag: color('--ink'), tagInk: color('--ground'), save: color('--save'), saveInk: color('--save-ink') },
        saveLabel: plan.save ? `${wholeDollars(plan.save)} for savings` : '',
      })
    }
    draw()
    void document.fonts.ready.then(draw)
    const size = new ResizeObserver(draw)
    size.observe(cv)
    return () => size.disconnect()
  }, [plan, view])
  return <canvas ref={ref} className="pile-picture" role="img" aria-label={view ? `Preview of your pile with ${wholeDollars(Math.max(0, view.left))} in it` : 'Preview of your pile, empty for now'} />
}
