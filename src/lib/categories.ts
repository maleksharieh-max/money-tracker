/**
 * Discretionary spending is a choice, so it drains the tank.
 * Essentials have no limit. They are added up on their own and never touch the tank.
 */
export type Kind = 'discretionary' | 'essential'

export const CATEGORIES = [
  { id: 'eating', name: 'Eating out', kind: 'discretionary' },
  { id: 'shopping', name: 'Shopping', kind: 'discretionary' },
  { id: 'fun', name: 'Fun', kind: 'discretionary' },
  { id: 'other', name: 'Other', kind: 'discretionary' },
  { id: 'subs', name: 'Subs and tech', kind: 'essential' },
  { id: 'transit', name: 'Transit', kind: 'essential' },
  { id: 'groceries', name: 'Groceries', kind: 'essential' },
  { id: 'health', name: 'Health', kind: 'essential' },
  { id: 'fitness', name: 'Fitness', kind: 'essential' },
  { id: 'fees', name: 'Fees', kind: 'essential' },
] as const satisfies readonly { id: string; name: string; kind: Kind }[]

export type CategoryId = (typeof CATEGORIES)[number]['id']
export type Kinds = Record<CategoryId, Kind>

export const categoryName = (id: CategoryId): string => CATEGORIES.find((c) => c.id === id)!.name

/** Only the starting split. Any category can be moved across in Budgets. */
export const defaultKinds = (): Kinds => Object.fromEntries(CATEGORIES.map((c) => [c.id, c.kind])) as Kinds
