/**
 * Tipo de movimiento. Una categoria pertenece siempre a uno de ellos.
 * - gasto / ingreso: forman el balance.
 * - ahorro: aporte directo a la hucha (dinero que va a la cuenta de ahorro). No es ingreso
 *   ni gasto: no toca el balance, pero suma al ahorro de su semana.
 */
export type EntryType = 'gasto' | 'ingreso' | 'ahorro'

export interface Category {
  id: string
  name: string
  /** Color en formato #RRGGBB */
  color: string
  kind: EntryType
  /**
   * Las categorias de serie no se pueden borrar si son la categoria de reserva.
   * La de kind "ahorro" (Hucha) es unica e interna: no sale en la cuadricula ni en la gestion.
   */
  builtin: boolean
}

export interface Line {
  id: string
  concept: string
  /** Importe en centimos, siempre positivo. El signo lo da el tipo del movimiento. */
  amountCents: number
  categoryId: string
}

export interface Entry {
  id: string
  /** Fecha ISO (YYYY-MM-DD). La semana se deriva de la fecha, no se guarda. */
  date: string
  type: EntryType
  lines: Line[]
  createdAt: string
  updatedAt: string
}

/** Documento JSON unico: la unica fuente de verdad de la app. */
export interface AppData {
  version: number
  startDate: string
  weeks: number
  goalCents: number
  categories: Category[]
  /** concepto normalizado -> id de categoria (correcciones aprendidas) */
  keywordOverrides: Record<string, string>
  entries: Entry[]
}

export interface Totals {
  ingresos: number
  gastos: number
  /** ingresos - gastos. Los aportes a la hucha NO cuentan aqui. */
  balance: number
  /** Aportes directos a la hucha (movimientos de tipo "ahorro"). */
  aportes: number
  /** Ahorro total: balance + aportes. Es lo que llena los tarros y la meta. */
  ahorro: number
}
