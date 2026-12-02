import { MAX_OVERRIDES, MemoryBuilder, normalizeConcept } from './categorize'
import { isISODate, isInRange, todayISO } from './dates'
import { MAX_CENTS } from './money'
import type { AppData, Category, ConceptMemory, Entry, EntryType, Line, MemoryType } from './types'

/**
 * Modulo de almacenamiento: el UNICO sitio que lee y escribe el documento JSON.
 *
 * - load(): lee localStorage, migra y valida. Si no hay nada, siembra con default-data.json.
 *   Si el contenido esta corrupto devuelve status "corrupt" y NO lo sobrescribe. Si es de una
 *   version mas nueva que la app (otra pestana ya actualizada), lo indica con kind "newer-version".
 * - save(): serializa y escribe. Devuelve un resultado en vez de lanzar.
 * - parseImport(): mismo camino (parse -> migrate -> validate) para un archivo subido.
 *
 * Las funciones reciben un Storage para poder testearlas sin navegador.
 */

export const CURRENT_VERSION = 3
export const STORAGE_KEY = 'hucha-semanas:data'
export const BACKUP_PREFIX = 'hucha-semanas:corrupt-backup:'

/**
 * Por que no se pudo leer un documento:
 * - "invalid": esta danado o no tiene la forma esperada.
 * - "newer-version": lo escribio una version mas nueva de la app. No esta danado: esta
 *   pestana es la antigua y debe recargarse (nunca ofrecer borrarlo).
 */
export type ErrorKind = 'invalid' | 'newer-version'

export type LoadResult =
  | { status: 'ok'; data: AppData; seeded: boolean }
  | { status: 'corrupt'; raw: string; errors: string[]; kind: ErrorKind }

export type SaveResult = { ok: true } | { ok: false; error: string }

export type ParseResult = { ok: true; data: AppData } | { ok: false; errors: string[]; kind: ErrorKind }

export type MigrateResult = { ok: true; doc: unknown } | { ok: false; errors: string[]; kind: ErrorKind }

/* ---------------------------------------------------------------- migraciones */

type Migration = (doc: Record<string, unknown>) => Record<string, unknown>

/** Categoria integrada de los aportes directos a la hucha (tipo "ahorro"). */
export const HUCHA_CATEGORY: Category = {
  id: 'hucha',
  name: 'Hucha',
  color: '#F2C14E',
  kind: 'ahorro',
  builtin: true,
}

/**
 * migrations[n] convierte un documento de la version n a la n + 1.
 * Son defensivas: si el documento no tiene la forma esperada lo dejan como esta
 * y la validacion posterior informa del problema.
 */
export const migrations: Record<number, Migration> = {
  // v1 -> v2: nace el tipo "ahorro" (aporte a la hucha) con su categoria integrada.
  1: (doc) => {
    const categories = doc.categories
    if (!Array.isArray(categories)) return { ...doc, version: 2 }
    const hasHucha = categories.some((c) => isObject(c) && c.kind === 'ahorro')
    if (hasHucha) return { ...doc, version: 2 }
    // El id "hucha" esta reservado; si un archivo editado a mano ya lo usa, se busca otro libre.
    const ids = new Set(categories.map((c) => (isObject(c) ? c.id : undefined)))
    let id = HUCHA_CATEGORY.id
    for (let n = 2; ids.has(id); n++) id = `${HUCHA_CATEGORY.id}-${n}`
    return { ...doc, version: 2, categories: [...categories, { ...HUCHA_CATEGORY, id }] }
  },
  // v2 -> v3: las lineas de la hucha pueden ser negativas (retiradas) y keywordOverrides pasa a
  // ser la memoria de categoria: una lista ordenada [{ type, concept, categoryId }]. Se siembra
  // con las correcciones y el historial para que funcione desde ya.
  2: (doc) => ({ ...doc, version: 3, keywordOverrides: seedMemory(doc) }),
}

/**
 * Memoria inicial: primero las correcciones que ya habia (objeto concepto -> categoria, sin tipo:
 * el tipo sale de la categoria) y, encima, el uso de cada concepto en los movimientos, del mas
 * antiguo al mas reciente por updatedAt (a igual updatedAt, manda el orden del array).
 *
 * Defensiva: si keywordOverrides no es un objeto devuelve null para que la validacion avise.
 * Una correccion que apunte a una categoria inexistente se conserva tal cual (ya era invalida
 * en la v2 y la validacion lo dira); una que apunte a la Hucha se descarta (no sirve de nada).
 */
function seedMemory(doc: Record<string, unknown>): unknown {
  const current = doc.keywordOverrides
  if (!isObject(current)) return null
  const kinds = new Map<unknown, unknown>()
  if (Array.isArray(doc.categories)) for (const c of doc.categories) if (isObject(c)) kinds.set(c.id, c.kind)

  const invalid: unknown[] = []
  const memory = new MemoryBuilder()
  for (const [concept, categoryId] of Object.entries(current)) {
    const kind = kinds.get(categoryId)
    if (kind === 'ahorro') continue
    if (kind === 'gasto' || kind === 'ingreso') memory.remember({ type: kind, concept, categoryId: categoryId as string })
    else invalid.push({ type: null, concept, categoryId })
  }

  const entries = Array.isArray(doc.entries) ? doc.entries.filter(isObject) : []
  const stamp = (e: Record<string, unknown>) => {
    const t = typeof e.updatedAt === 'string' ? Date.parse(e.updatedAt) : Number.NaN
    return Number.isNaN(t) ? 0 : t
  }
  // sort es estable: con el mismo updatedAt se respeta el orden del array.
  for (const e of [...entries].sort((a, b) => stamp(a) - stamp(b))) {
    if ((e.type !== 'gasto' && e.type !== 'ingreso') || !Array.isArray(e.lines)) continue
    for (const l of e.lines) {
      if (!isObject(l) || typeof l.concept !== 'string' || typeof l.categoryId !== 'string') continue
      if (kinds.get(l.categoryId) !== e.type) continue
      const key = normalizeConcept(l.concept)
      if (!key || key.length > LIMITS.text) continue
      memory.remember({ type: e.type, concept: key, categoryId: l.categoryId })
    }
  }
  return [...invalid, ...memory.toArray()]
}

export function migrate(input: unknown): MigrateResult {
  if (!isObject(input)) return { ok: false, kind: 'invalid', errors: ['El contenido no es un objeto JSON.'] }
  let doc = input
  const initial = doc.version
  if (typeof initial !== 'number' || !Number.isInteger(initial) || initial < 1) {
    return { ok: false, kind: 'invalid', errors: ['Falta el campo "version" o no es válido.'] }
  }
  let version: number = initial
  if (version > CURRENT_VERSION) {
    return {
      ok: false,
      kind: 'newer-version',
      errors: [`El archivo es de una versión más nueva (${version}) que la de la app (${CURRENT_VERSION}).`],
    }
  }
  while (version < CURRENT_VERSION) {
    const step = migrations[version]
    if (!step) return { ok: false, kind: 'invalid', errors: [`No hay migración desde la versión ${version}.`] }
    doc = step(doc)
    version = doc.version as number
  }
  return { ok: true, doc }
}

/* ---------------------------------------------------------------- validacion */

/** Limites defensivos para documentos importados (y para lo guardado). */
export const MAX_IMPORT_BYTES = 5 * 1024 * 1024
export const LIMITS = {
  entries: 50_000,
  categories: 200,
  linesPerEntry: 50,
  text: 200,
  /** Conceptos recordados. Si un archivo trae mas, se conservan los mas recientes. */
  overrides: MAX_OVERRIDES,
} as const

function isObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v)
}

const HEX_RE = /^#[0-9a-fA-F]{6}$/
export const ENTRY_TYPES: readonly EntryType[] = ['gasto', 'ingreso', 'ahorro']
const isType = (v: unknown): v is EntryType => ENTRY_TYPES.includes(v as EntryType)
const isMemoryType = (v: unknown): v is MemoryType => v === 'gasto' || v === 'ingreso'
const isNonEmptyString = (v: unknown): v is string => typeof v === 'string' && v.trim().length > 0
const isCents = (v: unknown): v is number =>
  typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= MAX_CENTS
/** Importe de una linea: entero, distinto de 0 y, salvo en la hucha, positivo. */
const isLineAmount = (v: unknown, type: unknown): v is number =>
  typeof v === 'number' &&
  Number.isInteger(v) &&
  v !== 0 &&
  Math.abs(v) <= MAX_CENTS &&
  (v > 0 || type === 'ahorro')
const isTimestamp = (v: unknown): v is string => typeof v === 'string' && !Number.isNaN(Date.parse(v))

/**
 * Valida la forma y la coherencia interna. Devuelve todos los errores encontrados.
 * Si es valido, el documento se RECONSTRUYE solo con los campos conocidos:
 * cualquier propiedad extra del archivo se descarta.
 */
export function validate(doc: unknown): ParseResult {
  const errors: string[] = []
  if (!isObject(doc)) return { ok: false, kind: 'invalid', errors: ['El contenido no es un objeto JSON.'] }

  if (doc.version !== CURRENT_VERSION) errors.push('Versión no soportada.')
  if (!isISODate(doc.startDate)) errors.push('"startDate" debe ser una fecha AAAA-MM-DD.')
  if (typeof doc.weeks !== 'number' || !Number.isInteger(doc.weeks) || doc.weeks < 1 || doc.weeks > 104) {
    errors.push('"weeks" debe ser un entero entre 1 y 104.')
  }
  if (!isCents(doc.goalCents)) errors.push('"goalCents" debe ser un entero positivo (céntimos).')

  const categories: Category[] = []
  if (!Array.isArray(doc.categories)) {
    errors.push('"categories" debe ser una lista.')
  } else if (doc.categories.length > LIMITS.categories) {
    errors.push(`Hay demasiadas categorías (máximo ${LIMITS.categories}).`)
  } else {
    const ids = new Set<string>()
    doc.categories.forEach((c: unknown, i: number) => {
      const where = `Categoría ${i + 1}`
      if (!isObject(c)) return errors.push(`${where}: no es un objeto.`)
      const before = errors.length
      if (!isNonEmptyString(c.id)) errors.push(`${where}: falta "id".`)
      else if (ids.has(c.id)) errors.push(`${where}: id repetido "${c.id}".`)
      if (!isNonEmptyString(c.name)) errors.push(`${where}: falta "name".`)
      else if (c.name.length > LIMITS.text) errors.push(`${where}: el nombre supera ${LIMITS.text} caracteres.`)
      if (typeof c.color !== 'string' || !HEX_RE.test(c.color)) errors.push(`${where}: color no válido.`)
      if (!isType(c.kind)) errors.push(`${where}: "kind" debe ser gasto, ingreso o ahorro.`)
      if (typeof c.builtin !== 'boolean') errors.push(`${where}: "builtin" debe ser true o false.`)
      if (isNonEmptyString(c.id)) ids.add(c.id)
      if (errors.length === before) {
        categories.push({
          id: c.id as string,
          name: c.name as string,
          color: c.color as string,
          kind: c.kind as EntryType,
          builtin: c.builtin as boolean,
        })
      }
    })
    for (const kind of ENTRY_TYPES) {
      if (kind === 'ahorro') continue
      if (!categories.some((c) => c.kind === kind)) errors.push(`Debe existir al menos una categoría de ${kind}.`)
    }
    // La Hucha es unica: los aportes siempre van a ella.
    const ahorro = categories.filter((c) => c.kind === 'ahorro').length
    if (ahorro !== 1) errors.push(`Debe existir exactamente una categoría de ahorro (hay ${ahorro}).`)
  }
  const catById = new Map(categories.map((c) => [c.id, c]))

  // Memoria de categoria: lista ordenada (la mas reciente al final) de { type, concept, categoryId }.
  const remembered = new MemoryBuilder()
  if (!Array.isArray(doc.keywordOverrides)) {
    errors.push('"keywordOverrides" debe ser una lista.')
  } else {
    doc.keywordOverrides.forEach((m: unknown, i: number) => {
      const where = `Concepto recordado ${i + 1}`
      if (!isObject(m)) return errors.push(`${where}: no es un objeto.`)
      const before = errors.length
      if (!isMemoryType(m.type)) errors.push(`${where}: "type" debe ser gasto o ingreso.`)
      if (!isNonEmptyString(m.concept)) errors.push(`${where}: falta "concept".`)
      else if (m.concept.length > LIMITS.text) errors.push(`${where}: supera ${LIMITS.text} caracteres.`)
      const cat = typeof m.categoryId === 'string' ? catById.get(m.categoryId) : undefined
      if (!cat) errors.push(`${where}: categoría inexistente.`)
      else if (isMemoryType(m.type) && cat.kind !== m.type) errors.push(`${where}: la categoría no es de ${m.type}.`)
      // Un repetido (mismo tipo + concepto) cuenta como uso mas reciente: se queda el ultimo.
      if (errors.length === before) {
        remembered.remember({
          type: m.type as MemoryType,
          concept: m.concept as string,
          categoryId: m.categoryId as string,
        })
      }
    })
  }
  // Tope de conceptos recordados: se conservan los ultimos (los usados mas recientemente).
  const memory: ConceptMemory[] = remembered.toArray(LIMITS.overrides)

  const entries: Entry[] = []
  if (!Array.isArray(doc.entries)) {
    errors.push('"entries" debe ser una lista.')
  } else if (doc.entries.length > LIMITS.entries) {
    errors.push(`Hay demasiados movimientos (máximo ${LIMITS.entries}).`)
  } else {
    const ids = new Set<string>()
    const lineIds = new Set<string>()
    const inRange = isISODate(doc.startDate) && typeof doc.weeks === 'number'
    doc.entries.forEach((e: unknown, i: number) => {
      const where = `Movimiento ${i + 1}`
      if (!isObject(e)) return errors.push(`${where}: no es un objeto.`)
      const before = errors.length
      if (!isNonEmptyString(e.id)) errors.push(`${where}: falta "id".`)
      else if (ids.has(e.id)) errors.push(`${where}: id repetido.`)
      else ids.add(e.id)
      if (!isISODate(e.date)) errors.push(`${where}: fecha no válida.`)
      else if (inRange && !isInRange(e.date, doc.startDate as string, doc.weeks as number)) {
        errors.push(`${where}: la fecha ${e.date} esta fuera de las semanas del reto.`)
      }
      if (!isType(e.type)) errors.push(`${where}: tipo no válido.`)
      if (!isTimestamp(e.createdAt) || !isTimestamp(e.updatedAt)) {
        errors.push(`${where}: "createdAt"/"updatedAt" faltan o no son fechas válidas.`)
      }
      if (!Array.isArray(e.lines) || e.lines.length === 0) {
        errors.push(`${where}: debe tener al menos una línea.`)
        return
      }
      if (e.lines.length > LIMITS.linesPerEntry) {
        errors.push(`${where}: demasiadas líneas (máximo ${LIMITS.linesPerEntry}).`)
        return
      }
      const lines: Line[] = []
      e.lines.forEach((l: unknown, j: number) => {
        const lw = `${where}, línea ${j + 1}`
        if (!isObject(l)) return errors.push(`${lw}: no es un objeto.`)
        if (!isNonEmptyString(l.id)) errors.push(`${lw}: falta "id".`)
        else if (lineIds.has(l.id)) errors.push(`${lw}: id repetido.`)
        else lineIds.add(l.id)
        if (typeof l.concept !== 'string') errors.push(`${lw}: "concept" debe ser texto.`)
        else if (l.concept.length > LIMITS.text) errors.push(`${lw}: el concepto supera ${LIMITS.text} caracteres.`)
        if (!isLineAmount(l.amountCents, e.type)) {
          errors.push(
            typeof l.amountCents === 'number' && l.amountCents < 0 && e.type !== 'ahorro'
              ? `${lw}: solo los movimientos de hucha admiten importes negativos.`
              : `${lw}: importe no válido.`,
          )
        }
        const cat = typeof l.categoryId === 'string' ? catById.get(l.categoryId) : undefined
        if (!cat) errors.push(`${lw}: categoría inexistente.`)
        else if (isType(e.type) && cat.kind !== e.type) errors.push(`${lw}: la categoría no es de ${e.type}.`)
        lines.push({
          id: l.id as string,
          concept: l.concept as string,
          amountCents: l.amountCents as number,
          categoryId: l.categoryId as string,
        })
      })
      if (errors.length === before) {
        entries.push({
          id: e.id as string,
          date: e.date as string,
          type: e.type as EntryType,
          lines,
          createdAt: e.createdAt as string,
          updatedAt: e.updatedAt as string,
        })
      }
    })
  }

  if (errors.length) return { ok: false, kind: 'invalid', errors }
  return {
    ok: true,
    data: {
      version: CURRENT_VERSION,
      startDate: doc.startDate as string,
      weeks: doc.weeks as number,
      goalCents: doc.goalCents as number,
      categories,
      keywordOverrides: memory,
      entries,
    },
  }
}

/** Texto JSON -> documento valido. */
export function parseDocument(text: string): ParseResult {
  let parsed: unknown
  try {
    parsed = JSON.parse(text)
  } catch {
    return { ok: false, kind: 'invalid', errors: ['El archivo no es JSON válido.'] }
  }
  const migrated = migrate(parsed)
  if (!migrated.ok) return migrated
  return validate(migrated.doc)
}

export const parseImport = parseDocument

/* ---------------------------------------------------------------- lectura y escritura */

export function createSeed(seed: unknown): AppData {
  const result = validate(structuredClone(seed))
  if (!result.ok) throw new Error(`La semilla default-data.json no es válida: ${result.errors.join(' ')}`)
  return result.data
}

export function load(storage: Storage, seed: unknown): LoadResult {
  let raw: string | null
  try {
    raw = storage.getItem(STORAGE_KEY)
  } catch {
    raw = null
  }
  if (raw === null) return { status: 'ok', data: createSeed(seed), seeded: true }
  const parsed = parseDocument(raw)
  if (!parsed.ok) return { status: 'corrupt', raw, errors: parsed.errors, kind: parsed.kind }
  return { status: 'ok', data: parsed.data, seeded: false }
}

export function serialize(data: AppData, pretty = false): string {
  return JSON.stringify(data, null, pretty ? 2 : undefined)
}

export function save(storage: Storage, data: AppData): SaveResult {
  // Nunca se escribe algo que no supere la validacion.
  const check = validate(data)
  if (!check.ok) return { ok: false, error: `Datos no válidos: ${check.errors[0]}` }
  try {
    storage.setItem(STORAGE_KEY, serialize(data))
    return { ok: true }
  } catch (err) {
    const quota = err instanceof DOMException && err.name === 'QuotaExceededError'
    return {
      ok: false,
      error: quota
        ? 'No queda espacio en el almacenamiento del navegador.'
        : 'No se pudo guardar en el almacenamiento del navegador.',
    }
  }
}

/**
 * Antes de descartar datos corruptos se apartan en otra clave, por si acaso.
 * Es un "mejor esfuerzo": si no cabe (cuota llena) devuelve null y quien llama sigue adelante.
 */
export function backupCorrupt(storage: Storage, raw: string, now: Date = new Date()): string | null {
  const key = `${BACKUP_PREFIX}${now.toISOString()}`
  try {
    storage.setItem(key, raw)
    return key
  } catch {
    return null
  }
}

/* ---------------------------------------------------------------- utilidades */

export function newId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    try {
      return crypto.randomUUID()
    } catch {
      /* contexto no seguro (http en la red local): seguimos con el plan B */
    }
  }
  return `id-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10)}`
}

export function backupFileName(now: Date = new Date()): string {
  return `hucha-semanas-${todayISO(now)}.json`
}

export type { AppData, Entry, Line }
