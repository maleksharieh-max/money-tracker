import type { CategoryId } from '../lib/categories'
import type { Status } from '../lib/month'

// Solid shapes drawn for this app, all on a 24 by 24 grid.
const shapes: Record<CategoryId, string> = {
  // fork and knife
  eating: 'M6 2v6.2a3 3 0 0 0 2 2.8V22h2V11a3 3 0 0 0 2-2.8V2h-1.5v5.5h-1V2h-1v5.5h-1V2zM15 2v20h2v-8h2V7c0-2.9-1.6-5-4-5z',
  // paper bag with handles
  shopping: 'M8 7V6a4 4 0 0 1 8 0v1h3.2l1 13.1a1.8 1.8 0 0 1-1.8 1.9H5.6a1.8 1.8 0 0 1-1.8-1.9L4.8 7zm2 0h4V6a2 2 0 0 0-4 0z',
  // admission ticket
  fun: 'M2 7.5A1.5 1.5 0 0 1 3.5 6h17A1.5 1.5 0 0 1 22 7.5V10a2 2 0 0 0 0 4v2.5a1.5 1.5 0 0 1-1.5 1.5h-17A1.5 1.5 0 0 1 2 16.5V14a2 2 0 0 0 0-4zM14 8v1.8h1.6V8zm0 3.1v1.8h1.6v-1.8zm0 3.1V16h1.6v-1.8z',
  // parcel
  other: 'M11.1 2.3a2 2 0 0 1 1.8 0L20.5 6 12 10.2 3.5 6zM2.6 7.6l8.5 4.2v9.9l-7.4-3.7a2 2 0 0 1-1.1-1.8zM21.4 7.6v8.6a2 2 0 0 1-1.1 1.8l-7.4 3.7v-9.9z',
  // chip
  subs: 'M8 2h1.8v2.5h1.3V2h1.8v2.5h1.3V2H16v2.5h1.5a2 2 0 0 1 2 2V8H22v1.8h-2.5v1.3H22v1.8h-2.5v1.3H22V16h-2.5v1.5a2 2 0 0 1-2 2H16V22h-1.8v-2.5h-1.3V22h-1.8v-2.5H9.8V22H8v-2.5H6.5a2 2 0 0 1-2-2V16H2v-1.8h2.5v-1.3H2v-1.8h2.5V9.8H2V8h2.5V6.5a2 2 0 0 1 2-2H8zm.5 6.5v7h7v-7z',
  // tram front
  transit: 'M7 3h10a3 3 0 0 1 3 3v9.5a3 3 0 0 1-2.4 2.9L19.5 22h-2.3l-1.7-3.5h-7L6.8 22H4.5l1.9-3.6A3 3 0 0 1 4 15.5V6a3 3 0 0 1 3-3zM6.2 6.5V11h11.6V6.5zM8 13.3a1.4 1.4 0 1 0 0 2.8 1.4 1.4 0 0 0 0-2.8zm8 0a1.4 1.4 0 1 0 0 2.8 1.4 1.4 0 0 0 0-2.8z',
  // apple
  groceries: 'M15.8 1.5c.1 2.2-1.4 4-3.5 4.2-.1-2.2 1.5-4 3.5-4.2zM12 7.4c1.2 0 2.3-.9 4-.9 2.9 0 5 2.5 5 6.3 0 4.7-3.2 9.2-5.9 9.2-1.3 0-1.9-.7-3.1-.7s-1.8.7-3.1.7C6.2 22 3 17.5 3 12.8c0-3.8 2.1-6.3 5-6.3 1.7 0 2.8.9 4 .9z',
  // heart
  health: 'M12 21.3C5.5 16.5 2 13 2 8.7A5.2 5.2 0 0 1 7.2 3.5c1.9 0 3.7 1 4.8 2.6a5.8 5.8 0 0 1 4.8-2.6A5.2 5.2 0 0 1 22 8.7c0 4.3-3.5 7.8-10 12.6z',
  // dumbbell
  fitness: 'M5 6h2.5a1 1 0 0 1 1 1v3.8h7V7a1 1 0 0 1 1-1H19a1 1 0 0 1 1 1v1.5h1A1.5 1.5 0 0 1 22.5 10v4a1.5 1.5 0 0 1-1.5 1.5h-1V17a1 1 0 0 1-1 1h-2.5a1 1 0 0 1-1-1v-3.8h-7V17a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1v-1.5H3A1.5 1.5 0 0 1 1.5 14v-4A1.5 1.5 0 0 1 3 8.5h1V7a1 1 0 0 1 1-1z',
  // torn receipt
  fees: 'M4.5 2h15v20l-2.5-1.7-2.5 1.7-2.5-1.7L9.5 22 7 20.3 4.5 22zM8 7v1.8h8V7zm0 4.2V13h8v-1.8z',
}

export function CategoryIcon({ id, size = 24 }: { id: CategoryId; size?: number }) {
  return (
    <svg className="cat-icon" width={size} height={size} viewBox="0 0 24 24" aria-hidden="true">
      <path d={shapes[id]} fill="currentColor" fillRule="evenodd" />
    </svg>
  )
}

/** Three different outlines, so the state reads without color: a drop with a check, a level, a drop falling. */
export function StatusIcon({ status }: { status: Status }) {
  return (
    <svg className="status-icon" viewBox="0 0 40 40" aria-hidden="true">
      {status === 'calm' && (
        <>
          <path className="badge" d="M20 2C27 11 34 17.5 34 25a14 14 0 0 1-28 0C6 17.5 13 11 20 2z" />
          <path className="mark" d="M13.5 25.5l4.7 4.7 8.6-9.2" />
        </>
      )}
      {status === 'near' && (
        <>
          <rect className="badge" x="2" y="7" width="36" height="26" rx="7" />
          <path className="mark" d="M9 20c2.8-4 5.2-4 7.5-.2s4.7 3.9 7.2 0 4.7-3.8 7.3 0" />
        </>
      )}
      {status === 'low' && (
        <>
          <path className="badge" d="M17 3.5h6a4 4 0 0 1 4 4V18h6.5a2 2 0 0 1 1.5 3.3L21.5 36.8a2 2 0 0 1-3 0L5 21.3A2 2 0 0 1 6.5 18H13V7.5a4 4 0 0 1 4-4z" />
          <path className="mark" d="M20 10v11" />
          <path className="mark" d="M20 27.5v.1" />
        </>
      )}
    </svg>
  )
}
