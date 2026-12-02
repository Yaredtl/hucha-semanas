/**
 * Calculo de semanas y fechas. Todo se trabaja con cadenas ISO (YYYY-MM-DD)
 * y aritmetica en UTC para evitar desfases por horario de verano.
 */

const DAY_MS = 86_400_000
const ISO_RE = /^(\d{4})-(\d{2})-(\d{2})$/

export function isISODate(value: unknown): value is string {
  if (typeof value !== 'string') return false
  const m = ISO_RE.exec(value)
  if (!m) return false
  const ms = Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
  return toISO(ms) === value
}

export function parseISO(iso: string): number {
  const m = ISO_RE.exec(iso)
  if (!m) throw new Error(`Fecha no valida: ${iso}`)
  return Date.UTC(Number(m[1]), Number(m[2]) - 1, Number(m[3]))
}

export function toISO(ms: number): string {
  return new Date(ms).toISOString().slice(0, 10)
}

export function addDays(iso: string, days: number): string {
  return toISO(parseISO(iso) + days * DAY_MS)
}

export function diffDays(from: string, to: string): number {
  return Math.round((parseISO(to) - parseISO(from)) / DAY_MS)
}

/** Fecha local de hoy en ISO (la del telefono, no UTC). */
export function todayISO(now: Date = new Date()): string {
  const y = now.getFullYear()
  const m = String(now.getMonth() + 1).padStart(2, '0')
  const d = String(now.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

export function lastDay(startDate: string, weeks: number): string {
  return addDays(startDate, weeks * 7 - 1)
}

export function isInRange(iso: string, startDate: string, weeks: number): boolean {
  const n = diffDays(startDate, iso)
  return n >= 0 && n < weeks * 7
}

/** Semana (1..weeks) a la que pertenece una fecha, o null si cae fuera del reto. */
export function weekOf(iso: string, startDate: string, weeks: number): number | null {
  const n = diffDays(startDate, iso)
  if (n < 0 || n >= weeks * 7) return null
  return Math.floor(n / 7) + 1
}

export function weekRange(week: number, startDate: string): { start: string; end: string } {
  const start = addDays(startDate, (week - 1) * 7)
  return { start, end: addDays(start, 6) }
}

export function daysOfWeek(week: number, startDate: string): string[] {
  const { start } = weekRange(week, startDate)
  return Array.from({ length: 7 }, (_, i) => addDays(start, i))
}

export function allDays(startDate: string, weeks: number): string[] {
  return Array.from({ length: weeks * 7 }, (_, i) => addDays(startDate, i))
}

/** Lleva una fecha al rango del reto (antes -> primer dia, despues -> ultimo). */
export function clampToRange(iso: string, startDate: string, weeks: number): string {
  if (diffDays(startDate, iso) < 0) return startDate
  const end = lastDay(startDate, weeks)
  if (diffDays(end, iso) > 0) return end
  return iso
}

/** Semana "actual": la de hoy, o la primera/ultima si hoy cae fuera del reto. */
export function currentWeek(startDate: string, weeks: number, today: string = todayISO()): number {
  return weekOf(clampToRange(today, startDate, weeks), startDate, weeks) ?? 1
}

/**
 * Dia sugerido al cambiar de semana: conserva el dia si ya esta en esa semana,
 * usa hoy si cae dentro, y si no el mismo dia de la semana (lunes, martes...)
 * que estaba elegido. Asi semana y dia siempre son coherentes.
 */
export function suggestDayForWeek(
  week: number,
  currentDay: string,
  startDate: string,
  weeks: number,
  today: string = todayISO(),
): string {
  if (weekOf(currentDay, startDate, weeks) === week) return currentDay
  if (weekOf(today, startDate, weeks) === week) return today
  const days = daysOfWeek(week, startDate)
  const offset = isInRange(currentDay, startDate, weeks)
    ? diffDays(startDate, currentDay) % 7
    : 0
  return days[offset]
}

export function monthKey(iso: string): string {
  return iso.slice(0, 7)
}

const MONTH_NAMES = [
  'enero', 'febrero', 'marzo', 'abril', 'mayo', 'junio',
  'julio', 'agosto', 'septiembre', 'octubre', 'noviembre', 'diciembre',
]
const WEEKDAY_LONG = ['domingo', 'lunes', 'martes', 'miércoles', 'jueves', 'viernes', 'sábado']
const WEEKDAY_SHORT_ES = ['dom', 'lun', 'mar', 'mié', 'jue', 'vie', 'sáb']

function capitalize(s: string): string {
  return s.charAt(0).toUpperCase() + s.slice(1)
}

export function monthName(key: string): string {
  return capitalize(MONTH_NAMES[Number(key.slice(5, 7)) - 1])
}

export interface MonthInfo {
  key: string
  label: string
  days: string[]
}

/** Meses que cubre el reto, con sus dias, en orden. */
export function monthsInRange(startDate: string, weeks: number): MonthInfo[] {
  const out: MonthInfo[] = []
  for (const day of allDays(startDate, weeks)) {
    const key = monthKey(day)
    let month = out[out.length - 1]
    if (!month || month.key !== key) {
      month = { key, label: monthName(key), days: [] }
      out.push(month)
    }
    month.days.push(day)
  }
  return out
}

function weekdayIndex(iso: string): number {
  return new Date(parseISO(iso)).getUTCDay()
}

export function dayNumber(iso: string): number {
  return Number(iso.slice(8, 10))
}

/** "mié" */
export function weekdayShort(iso: string): string {
  return WEEKDAY_SHORT_ES[weekdayIndex(iso)]
}

/** "Miércoles 13 de enero" */
export function longDayLabel(iso: string): string {
  const month = MONTH_NAMES[Number(iso.slice(5, 7)) - 1]
  return `${capitalize(WEEKDAY_LONG[weekdayIndex(iso)])} ${dayNumber(iso)} de ${month}`
}

/** "mié 13 ene" */
export function shortDayLabel(iso: string): string {
  const month = MONTH_NAMES[Number(iso.slice(5, 7)) - 1].slice(0, 3)
  return `${weekdayShort(iso)} ${dayNumber(iso)} ${month}`
}

/** "1 dic - 7 dic" con guion normal */
export function rangeLabel(start: string, end: string): string {
  const fmt = (iso: string) => `${dayNumber(iso)} ${MONTH_NAMES[Number(iso.slice(5, 7)) - 1].slice(0, 3)}`
  return `${fmt(start)} - ${fmt(end)}`
}

