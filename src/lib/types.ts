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
  /**
   * Importe en centimos, distinto de 0.
   * - gasto / ingreso: siempre positivo; el signo lo da el tipo del movimiento.
   * - ahorro: positivo si se mete en la hucha, negativo si se saca (retirada).
   */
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

/** Tipos de movimiento con memoria de categoria (la hucha no la tiene). */
export type MemoryType = Exclude<EntryType, 'ahorro'>

/**
 * Un concepto recordado: con este tipo de movimiento y este concepto normalizado se uso
 * esta categoria por ultima vez. La clave es tipo + concepto: "bizum" como gasto y "bizum"
 * como ingreso son recuerdos distintos.
 */
export interface ConceptMemory {
  type: MemoryType
  /** Concepto normalizado (normalizeConcept). */
  concept: string
  categoryId: string
}

/** Documento JSON unico: la unica fuente de verdad de la app. */
export interface AppData {
  version: number
  startDate: string
  weeks: number
  goalCents: number
  categories: Category[]
  /**
   * Memoria de categoria: lista ordenada por uso (la mas reciente al final), sin repetir
   * tipo + concepto, con un tope (MAX_OVERRIDES). Al superarlo se olvidan las primeras.
   */
  keywordOverrides: ConceptMemory[]
  entries: Entry[]
}

export interface Totals {
  ingresos: number
  gastos: number
  /** ingresos - gastos. Los aportes a la hucha NO cuentan aqui. */
  balance: number
  /** Hucha neta: lo metido menos lo sacado (lineas de tipo "ahorro" con su signo). */
  aportes: number
  /** Lo sacado de la hucha, en positivo. Ya esta descontado de `aportes`. */
  retiradas: number
  /** Ahorro total: balance + aportes. Es lo que llena los tarros y la meta. */
  ahorro: number
}
