import { FALLBACK_CATEGORY, normalizeConcept, rememberConcepts } from './categorize'
import { MAX_CENTS } from './money'
import { newId } from './storage'
import { summarize } from './totals'
import type { AppData, Category, ConceptMemory, Entry, EntryType, Line } from './types'

/**
 * Transformaciones puras del documento: reciben el documento y devuelven uno nuevo.
 * La capa de estado solo aplica estas funciones y guarda el resultado.
 */

export interface EntryDraft {
  date: string
  type: EntryType
  /** En la hucha el importe lleva signo (negativo = retirada); en gasto e ingreso es positivo. */
  lines: Omit<Line, 'id'>[]
}

/** Al guardar se recuerda la categoria de cada concepto (memoria de categoria). */
function withLearned(data: AppData, draft: EntryDraft): ConceptMemory[] {
  return rememberConcepts(data.keywordOverrides, draft.lines, draft.type, data.categories)
}

export function addEntry(data: AppData, draft: EntryDraft, now: Date = new Date()): AppData {
  const stamp = now.toISOString()
  const entry: Entry = {
    id: newId(),
    date: draft.date,
    type: draft.type,
    lines: draft.lines.map((l) => ({ ...l, id: newId() })),
    createdAt: stamp,
    updatedAt: stamp,
  }
  return { ...data, entries: [...data.entries, entry], keywordOverrides: withLearned(data, draft) }
}

export function updateEntry(data: AppData, id: string, draft: EntryDraft, now: Date = new Date()): AppData {
  return {
    ...data,
    keywordOverrides: withLearned(data, draft),
    entries: data.entries.map((e) =>
      e.id === id
        ? {
            ...e,
            date: draft.date,
            type: draft.type,
            lines: draft.lines.map((l) => ({ ...l, id: newId() })),
            updatedAt: now.toISOString(),
          }
        : e,
    ),
  }
}

export function deleteEntry(data: AppData, id: string): AppData {
  return { ...data, entries: data.entries.filter((e) => e.id !== id) }
}

/** Categoria de reserva de un tipo: la de FALLBACK_CATEGORY si existe con ese kind; si no, la primera de ese kind. */
function fallbackCategoryId(data: AppData, type: EntryType): string | undefined {
  const preferred = data.categories.find((c) => c.id === FALLBACK_CATEGORY[type] && c.kind === type)
  return (preferred ?? data.categories.find((c) => c.kind === type))?.id
}

/** Lineas del movimiento con categorias que sigan existiendo (las borradas pasan a la de reserva). */
function withLiveCategories(data: AppData, entry: Entry): Entry | null {
  const valid = new Set(data.categories.filter((c) => c.kind === entry.type).map((c) => c.id))
  const fallback = fallbackCategoryId(data, entry.type)
  if (!fallback) return null
  const lines = entry.lines.map((l) => (valid.has(l.categoryId) ? l : { ...l, categoryId: fallback }))
  return { ...entry, lines }
}

/**
 * Deshacer un borrado: vuelve a meter el movimiento. Si mientras tanto se borro alguna
 * de sus categorias, esas lineas pasan a la de reserva (o a otra existente del mismo tipo).
 */
export function restoreEntry(data: AppData, entry: Entry): AppData {
  if (data.entries.some((e) => e.id === entry.id)) return data
  const fixed = withLiveCategories(data, entry)
  if (!fixed) return data
  return { ...data, entries: [...data.entries, fixed] }
}

/**
 * Deshacer un cambio en un movimiento (p. ej. borrar una linea): lo deja como estaba.
 * Si el movimiento ya no existe, se vuelve a meter, igual que restoreEntry.
 */
export function revertEntry(data: AppData, previous: Entry): AppData {
  if (!data.entries.some((e) => e.id === previous.id)) return restoreEntry(data, previous)
  const fixed = withLiveCategories(data, previous)
  if (!fixed) return data
  return { ...data, entries: data.entries.map((e) => (e.id === previous.id ? fixed : e)) }
}

/* ---------------------------------------------------------------- lineas sueltas */

/**
 * Deshacer el borrado de UNA linea: la vuelve a meter en su posicion sin tocar el resto
 * del movimiento (los cambios hechos despues en otras lineas se conservan).
 * Si su categoria ya no vale para el tipo actual del movimiento, pasa a la de reserva.
 * Si el movimiento ya no existe devuelve `data`: quien llama decide si usar restoreEntry.
 */
export function restoreLine(
  data: AppData,
  entryId: string,
  line: Line,
  index: number,
  now: Date = new Date(),
): AppData {
  const entry = data.entries.find((e) => e.id === entryId)
  if (!entry || entry.lines.some((l) => l.id === line.id)) return data
  const valid = data.categories.some((c) => c.id === line.categoryId && c.kind === entry.type)
  const categoryId = valid ? line.categoryId : fallbackCategoryId(data, entry.type)
  if (!categoryId) return data
  const at = Math.max(0, Math.min(index, entry.lines.length))
  const lines = [...entry.lines.slice(0, at), { ...line, categoryId }, ...entry.lines.slice(at)]
  return {
    ...data,
    entries: data.entries.map((e) => (e.id === entryId ? { ...e, lines, updatedAt: now.toISOString() } : e)),
  }
}

export interface LineEdit {
  concept: string
  /** Con signo en la hucha (negativo = retirada). */
  amountCents: number
  categoryId: string
}

/**
 * Edita una linea dentro de su movimiento. La linea conserva su id.
 * En los aportes a la hucha la categoria es siempre la integrada (se ignora la recibida).
 * Al guardar se recuerda concepto -> categoria (memoria de categoria).
 * Si la edicion no cambia nada devuelve el mismo `data` (sin tocar updatedAt).
 */
export function updateLine(
  data: AppData,
  entryId: string,
  lineId: string,
  edit: LineEdit,
  now: Date = new Date(),
): AppData {
  const entry = data.entries.find((e) => e.id === entryId)
  const line = entry?.lines.find((l) => l.id === lineId)
  if (!entry || !line) return data
  const categoryId =
    entry.type === 'ahorro' ? (fallbackCategoryId(data, 'ahorro') ?? line.categoryId) : edit.categoryId
  const concept = edit.concept.trim()
  if (concept === line.concept && edit.amountCents === line.amountCents && categoryId === line.categoryId) return data
  const keywordOverrides = rememberConcepts(data.keywordOverrides, [{ concept, categoryId }], entry.type, data.categories)
  return {
    ...data,
    keywordOverrides,
    entries: data.entries.map((e) =>
      e.id === entryId
        ? {
            ...e,
            lines: e.lines.map((l) => (l.id === lineId ? { ...l, concept, amountCents: edit.amountCents, categoryId } : l)),
            updatedAt: now.toISOString(),
          }
        : e,
    ),
  }
}

/** Borra una linea. Si era la ultima, se borra el movimiento entero (no hay movimientos vacios). */
export function deleteLine(data: AppData, entryId: string, lineId: string, now: Date = new Date()): AppData {
  const entry = data.entries.find((e) => e.id === entryId)
  if (!entry || !entry.lines.some((l) => l.id === lineId)) return data
  if (entry.lines.length === 1) return deleteEntry(data, entryId)
  return {
    ...data,
    entries: data.entries.map((e) =>
      e.id === entryId ? { ...e, lines: e.lines.filter((l) => l.id !== lineId), updatedAt: now.toISOString() } : e,
    ),
  }
}

/* ---------------------------------------------------------------- hucha */

export const HUCHA_CONCEPT_IN = 'Aporte a la hucha'
export const HUCHA_CONCEPT_OUT = 'Retirada de la hucha'
export const ADJUST_CONCEPT = 'Ajuste de saldo'

export interface HuchaMovement {
  date: string
  concept: string
  /** Con signo: positivo mete dinero en la hucha, negativo lo saca. Distinto de 0. */
  amountCents: number
}

/**
 * Mete o saca dinero de la hucha: crea un movimiento "ahorro" de una linea.
 * Devuelve `data` sin cambios si el importe es 0, no es entero o supera el maximo.
 */
export function addHuchaMovement(data: AppData, move: HuchaMovement, now: Date = new Date()): AppData {
  const { amountCents } = move
  if (!Number.isInteger(amountCents) || amountCents === 0 || Math.abs(amountCents) > MAX_CENTS) return data
  const categoryId = fallbackCategoryId(data, 'ahorro')
  if (!categoryId) return data
  return addEntry(
    data,
    { date: move.date, type: 'ahorro', lines: [{ concept: move.concept.trim(), amountCents, categoryId }] },
    now,
  )
}

/** Diferencia entre lo que la persona tiene ahorrado de verdad y el ahorro total de la app. */
export function adjustmentFor(data: AppData, actualCents: number): number {
  return Math.round(actualCents) - summarize(data.entries).ahorro
}

/**
 * Ajustar saldo: crea un movimiento "ahorro" "Ajuste de saldo" por la diferencia (positiva
 * o negativa), asi el ahorro total cuadra con la cuenta real y el historial queda coherente.
 * Si ya cuadra (diferencia 0) devuelve el mismo `data`.
 */
export function adjustBalance(data: AppData, actualCents: number, date: string, now: Date = new Date()): AppData {
  return addHuchaMovement(data, { date, concept: ADJUST_CONCEPT, amountCents: adjustmentFor(data, actualCents) }, now)
}

export function setGoal(data: AppData, goalCents: number): AppData {
  return { ...data, goalCents: Math.max(0, Math.round(goalCents)) }
}

export type CategoryInput = Pick<Category, 'name' | 'color' | 'kind'>

export function categoryNameError(
  data: AppData,
  input: CategoryInput,
  ignoreId?: string,
): string | null {
  const name = input.name.trim()
  if (!name) return 'Escribe un nombre.'
  if (name.length > 24) return 'Máximo 24 caracteres.'
  const key = normalizeConcept(name)
  const clash = data.categories.some(
    (c) => c.id !== ignoreId && c.kind === input.kind && normalizeConcept(c.name) === key,
  )
  return clash ? 'Ya existe una categoría con ese nombre.' : null
}

export function addCategory(data: AppData, input: CategoryInput): { data: AppData; id: string } {
  const id = newId()
  const category: Category = { id, name: input.name.trim(), color: input.color, kind: input.kind, builtin: false }
  return { data: { ...data, categories: [...data.categories, category] }, id }
}

export function updateCategory(data: AppData, id: string, patch: Pick<Category, 'name' | 'color'>): AppData {
  return {
    ...data,
    categories: data.categories.map((c) =>
      c.id === id ? { ...c, name: patch.name.trim(), color: patch.color } : c,
    ),
  }
}

/** Categoria a la que pasan las lineas de una categoria borrada. */
export function reassignTarget(data: AppData, category: Category): Category | undefined {
  const preferred = data.categories.find((c) => c.id === FALLBACK_CATEGORY[category.kind])
  if (preferred && preferred.id !== category.id && preferred.kind === category.kind) return preferred
  return data.categories.find((c) => c.kind === category.kind && c.id !== category.id)
}

export function canDeleteCategory(data: AppData, category: Category): boolean {
  return category.id !== FALLBACK_CATEGORY[category.kind] && reassignTarget(data, category) !== undefined
}

export function countCategoryUse(data: AppData, id: string): number {
  return data.entries.reduce((n, e) => n + e.lines.filter((l) => l.categoryId === id).length, 0)
}

/** Borra una categoria: sus lineas pasan a la de reserva y se olvidan sus correcciones. */
export function deleteCategory(data: AppData, id: string): AppData {
  const category = data.categories.find((c) => c.id === id)
  if (!category || !canDeleteCategory(data, category)) return data
  const target = reassignTarget(data, category)!
  return {
    ...data,
    categories: data.categories.filter((c) => c.id !== id),
    keywordOverrides: data.keywordOverrides.filter((m) => m.categoryId !== id),
    entries: data.entries.map((e) => ({
      ...e,
      lines: e.lines.map((l) => (l.categoryId === id ? { ...l, categoryId: target.id } : l)),
    })),
  }
}
