import { monthKey, monthsInRange, weekOf, weekRange } from './dates'
import type { AppData, Category, Entry, EntryType, Totals } from './types'

/** Suma de las lineas. En la hucha es neta: las retiradas (negativas) restan. */
export function entryTotal(entry: Entry): number {
  return entry.lines.reduce((sum, l) => sum + l.amountCents, 0)
}

/**
 * Total con signo segun lo que aporta al ahorro: negativo si es gasto o retirada
 * de la hucha, positivo si es ingreso o aporte.
 */
export function entrySigned(entry: Entry): number {
  const t = entryTotal(entry)
  return entry.type === 'gasto' ? -t : t
}

/** Acumula un movimiento en unos totales (muta `acc`). */
function accumulate(acc: Totals, e: Entry): void {
  if (e.type === 'ingreso') acc.ingresos += entryTotal(e)
  else if (e.type === 'gasto') acc.gastos += entryTotal(e)
  else {
    // Hucha: cada linea con su signo; las retiradas se apuntan tambien aparte.
    for (const l of e.lines) {
      acc.aportes += l.amountCents
      if (l.amountCents < 0) acc.retiradas -= l.amountCents
    }
  }
  acc.balance = acc.ingresos - acc.gastos
  acc.ahorro = acc.balance + acc.aportes
}

const zeroTotals = (): Totals => ({ ingresos: 0, gastos: 0, balance: 0, aportes: 0, retiradas: 0, ahorro: 0 })

/**
 * Ingresos, gastos y balance (ingresos - gastos). La hucha (neta: metido - sacado)
 * se suma aparte y solo entra en el ahorro total (balance + hucha).
 */
export function summarize(entries: Entry[]): Totals {
  const acc = zeroTotals()
  for (const e of entries) accumulate(acc, e)
  return acc
}

export interface EntryFilter {
  week: number | null
  month: string | null
  day: string | null
  type: EntryType | null
}

export const NO_FILTER: EntryFilter = { week: null, month: null, day: null, type: null }

export function filterEntries(
  entries: Entry[],
  filter: EntryFilter,
  startDate: string,
  weeks: number,
): Entry[] {
  return entries.filter((e) => {
    if (filter.type && e.type !== filter.type) return false
    if (filter.day && e.date !== filter.day) return false
    if (filter.month && monthKey(e.date) !== filter.month) return false
    if (filter.week && weekOf(e.date, startDate, weeks) !== filter.week) return false
    return true
  })
}

/** Mas recientes primero; a igual fecha, el ultimo creado arriba. */
export function sortEntries(entries: Entry[]): Entry[] {
  return [...entries].sort((a, b) =>
    a.date === b.date ? b.createdAt.localeCompare(a.createdAt) : b.date.localeCompare(a.date),
  )
}

export function groupByDay(entries: Entry[]): { day: string; entries: Entry[] }[] {
  const groups: { day: string; entries: Entry[] }[] = []
  for (const e of sortEntries(entries)) {
    const last = groups[groups.length - 1]
    if (last && last.day === e.date) last.entries.push(e)
    else groups.push({ day: e.date, entries: [e] })
  }
  return groups
}

export interface CategoryTotal {
  category: Category
  totalCents: number
  lines: number
}

/** Suma las lineas que comparten categoria. Ordenado de mayor a menor. */
export function totalsByCategory(
  entries: Entry[],
  categories: Category[],
  type: EntryType,
): CategoryTotal[] {
  const byId = new Map(categories.map((c) => [c.id, c]))
  const acc = new Map<string, CategoryTotal>()
  for (const e of entries) {
    if (e.type !== type) continue
    for (const line of e.lines) {
      const category = byId.get(line.categoryId)
      if (!category) continue
      const row = acc.get(category.id) ?? { category, totalCents: 0, lines: 0 }
      row.totalCents += line.amountCents
      row.lines += 1
      acc.set(category.id, row)
    }
  }
  return [...acc.values()].sort((a, b) => b.totalCents - a.totalCents)
}

export interface WeekTotal extends Totals {
  week: number
  start: string
  end: string
}

export function totalsByWeek(entries: Entry[], startDate: string, weeks: number): WeekTotal[] {
  const rows: WeekTotal[] = Array.from({ length: weeks }, (_, i) => ({
    week: i + 1,
    ...weekRange(i + 1, startDate),
    ...zeroTotals(),
  }))
  for (const e of entries) {
    const w = weekOf(e.date, startDate, weeks)
    if (w) accumulate(rows[w - 1], e)
  }
  return rows
}

export interface MonthTotal extends Totals {
  key: string
  label: string
}

export function totalsByMonth(entries: Entry[], startDate: string, weeks: number): MonthTotal[] {
  return monthsInRange(startDate, weeks).map((m) => ({
    key: m.key,
    label: m.label,
    ...summarize(entries.filter((e) => monthKey(e.date) === m.key)),
  }))
}

export type JarTone = 'lleno' | 'parcial' | 'corto' | 'negativo' | 'vacio'

export interface Jar {
  week: number
  /**
   * Lo que hay en el tarro. Es el ahorro de la semana (balance + hucha), salvo que las
   * retiradas lo dejarian por debajo de 0: entonces se queda en 0 (un tarro se vacia,
   * no se llena "en negativo" por sacar dinero). Solo queda negativo si se gasto mas
   * de lo que entro.
   */
  ahorro: number
  /** 0..1 altura del relleno */
  ratio: number
  tone: JarTone
  isCurrent: boolean
}

/**
 * Tarros: cada semana tiene como objetivo la meta repartida entre las semanas.
 * Se llenan con el ahorro total de la semana (balance + aportes a la hucha).
 * - lleno: alcanza el objetivo semanal
 * - parcial: en camino (semana actual o futura)
 * - corto: semana pasada que no llego al objetivo (incluida la ultima, cuando el reto ya termino)
 * - negativo: se gasto mas de lo que entro
 *
 * `today` (ISO local) permite saber si una semana ya termino aunque la semana "actual"
 * este recortada al final del reto.
 */
export function computeJars(
  weekTotals: WeekTotal[],
  goalCents: number,
  currentWeek: number,
  today?: string,
): Jar[] {
  const target = goalCents > 0 ? goalCents / weekTotals.length : 0
  return weekTotals.map((w) => {
    const isCurrent = w.week === currentWeek
    const hasData = w.ingresos !== 0 || w.gastos !== 0 || w.aportes !== 0 || w.retiradas !== 0
    if (!hasData) return { week: w.week, ahorro: 0, ratio: 0, tone: 'vacio', isCurrent }
    const value = jarValue(w)
    if (value < 0) {
      const ratio = target > 0 ? Math.min(1, -value / target) : 1
      return { week: w.week, ahorro: value, ratio, tone: 'negativo', isCurrent }
    }
    const ratio = target > 0 ? Math.min(1, value / target) : 1
    let tone: JarTone = 'parcial'
    if (ratio >= 1) tone = 'lleno'
    else if (w.week < currentWeek || (today !== undefined && today > w.end)) tone = 'corto'
    return { week: w.week, ahorro: value, ratio, tone, isCurrent }
  })
}

/**
 * Contenido del tarro de una semana.
 * - Lo que entra: balance + lo metido en la hucha.
 * - Si eso ya es negativo (se gasto mas de lo que entro), el tarro queda en negativo como siempre;
 *   las retiradas no lo hunden mas.
 * - Si es positivo, las retiradas lo vacian como mucho hasta 0.
 */
function jarValue(w: Totals): number {
  const inflow = w.balance + w.aportes + w.retiradas
  if (inflow < 0) return inflow
  return Math.max(0, inflow - w.retiradas)
}

export interface Progress {
  /** Ahorro total: balance + aportes. */
  savedCents: number
  /** Desglose: ingresos - gastos. */
  balanceCents: number
  /** Desglose: aportes directos a la hucha. */
  aportesCents: number
  goalCents: number
  /** 0..1, recortado */
  ratio: number
  /** porcentaje sin recortar, para mostrar si se supera la meta */
  percent: number
}

export function computeProgress(data: AppData): Progress {
  const { balance, aportes, ahorro } = summarize(data.entries)
  const ratio = data.goalCents > 0 ? ahorro / data.goalCents : 0
  return {
    savedCents: ahorro,
    balanceCents: balance,
    aportesCents: aportes,
    goalCents: data.goalCents,
    ratio: Math.max(0, Math.min(1, ratio)),
    percent: Math.round(ratio * 100),
  }
}
