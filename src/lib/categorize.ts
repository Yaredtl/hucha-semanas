import type { Category, ConceptMemory, EntryType, MemoryType } from './types'

/**
 * Autodeteccion de categoria a partir del concepto.
 * Orden de prioridad:
 *   1. Memoria: la ultima categoria usada con ese concepto exacto en ese mismo tipo de
 *      movimiento (keywordOverrides), si la categoria sigue existiendo.
 *   2. Palabra clave del diccionario (gana la coincidencia mas larga).
 *   3. Nombre de una categoria (sirve tambien para las categorias propias); a igual
 *      longitud que la palabra clave, gana el nombre.
 *   4. Categoria de reserva: "otros" (gasto) o "extra" (ingreso).
 */

export const FALLBACK_CATEGORY: Record<EntryType, string> = {
  gasto: 'otros',
  ingreso: 'extra',
  // Los aportes a la hucha no se autodetectan: siempre van a su categoria integrada.
  ahorro: 'hucha',
}

/**
 * Palabras clave ya normalizadas (minusculas, sin tildes).
 * Por defecto exigen palabra completa ("tren" no captura "trenza").
 * Las que terminan en "*" son prefijos, para cubrir plurales y derivados ("libro*" -> "libros").
 */
export const KEYWORDS: Record<EntryType, Record<string, string[]>> = {
  gasto: {
    comida: [
      'mercadona', 'carrefour', 'lidl', 'aldi', 'alcampo', 'eroski', 'consum', 'hipercor',
      'ahorramas', 'bonpreu', 'bonarea', 'froiz', 'gadis', 'masymas', 'spar', 'coviran',
      'supercor', 'dia market', 'super', 'supermercado', 'hiper', 'fruteria', 'fruta',
      'panaderia', 'pan', 'carniceria', 'pescaderia', 'mercado', 'compra semanal',
      'comida', 'glovo', 'just eat', 'uber eats', 'verdura*', 'leche', 'huevo*', 'aguacate*',
      'frutas',
    ],
    ocio: [
      'cine', 'netflix', 'hbo', 'max', 'spotify', 'disney', 'prime video', 'filmin',
      'twitch', 'youtube', 'steam', 'playstation', 'psn', 'xbox', 'nintendo', 'videojuego*',
      'juego*', 'concierto*', 'entradas', 'entrada', 'teatro*', 'museo*', 'libro*', 'libreria*',
      'futbol', 'padel', 'bolera', 'escape room', 'festival*', 'ocio',
    ],
    salidas: [
      'cena', 'cenar', 'bar', 'bares', 'cerveza', 'cervezas', 'canas', 'copas', 'copa',
      'discoteca*', 'restaurante*', 'tapas', 'vermut', 'brunch', 'cafeteria*', 'cafe', 'cafes',
      'kebab', 'pizzeria', 'burger', 'burger king', 'mcdonalds', 'mc donalds', 'telepizza',
      'starbucks', 'chupitos', 'fiesta', 'terraza', 'salida',
    ],
    compras: [
      'zara', 'amazon', 'primark', 'shein', 'mango', 'pull bear', 'pull and bear', 'bershka',
      'stradivarius', 'decathlon', 'corte ingles', 'mediamarkt', 'media markt', 'fnac',
      'aliexpress', 'temu', 'ropa', 'zapatilla*', 'zapato*', 'camiseta*', 'pantalon*',
      'h m', 'lefties', 'sprinter', 'wallapop', 'vinted', 'sephora', 'druni', 'primor',
      'superdry', 'regalo*', 'tienda*', 'compras',
    ],
    transporte: [
      'gasolina', 'gasolinera', 'gasoil', 'diesel', 'combustible', 'repsol', 'cepsa', 'galp', 'bus',
      'autobus', 'metro', 'tren', 'renfe', 'cercanias', 'taxi', 'uber', 'cabify', 'bolt',
      'bicing', 'parking', 'aparcamiento', 'peaje', 'abono transporte', 'abono', 'avion',
      'vuelo*', 'ryanair', 'vueling', 'iberia', 'blablacar', 'itv', 'taller', 'transporte',
    ],
    hogar: [
      'alquiler', 'luz', 'agua', 'gas', 'internet', 'fibra', 'movil', 'telefono',
      'iberdrola', 'endesa', 'naturgy', 'movistar', 'vodafone', 'orange', 'digi', 'ikea',
      'leroy', 'comunidad', 'limpieza', 'detergente', 'bricolaje', 'hogar', 'casa',
    ],
    salud: [
      'farmacia', 'medico', 'dentista', 'fisio', 'fisioterapeuta', 'optica', 'gafas',
      'lentillas', 'hospital', 'seguro medico', 'psicologo', 'gimnasio', 'gym', 'crossfit',
      'medicamento*', 'medicina*', 'ibuprofeno', 'paracetamol', 'salud',
    ],
  },
  ingreso: {
    sueldo: ['nomina*', 'sueldo*', 'salario*', 'pension*', 'beca*', 'paro'],
    extra: [
      'bizum', 'devolucion*', 'reembolso*', 'venta', 'ventas', 'vendido*', 'wallapop', 'vinted',
      'freelance', 'factura*', 'intereses', 'cashback', 'transferencia*', 'propina*',
      'horas extra', 'paga extra', 'extra',
    ],
    regalo: [
      'regalo*', 'cumple', 'cumpleanos', 'navidad', 'reyes', 'aguinaldo', 'herencia',
      'loteria', 'abuela', 'abuelo', 'santo',
    ],
  },
  ahorro: {},
}

/** Minusculas, sin tildes ni signos, espacios colapsados. "Mercadoná!!" -> "mercadona" */
export function normalizeConcept(text: string): string {
  return text
    // Los apostrofos se quitan sin dejar hueco: "McDonald's" -> "mcdonalds".
    .replace(/['’`´]/g, '')
    .normalize('NFD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
}

/** Separa la marca de prefijo: "libro*" -> { word: "libro", prefix: true }. */
function parseKeyword(keyword: string): { word: string; prefix: boolean } {
  return keyword.endsWith('*') ? { word: keyword.slice(0, -1), prefix: true } : { word: keyword, prefix: false }
}

/**
 * Por defecto exige palabra(s) completa(s): "bar" no captura "barato", "tren" no captura
 * "trenza" ni "agua" captura "aguacate". Con prefix=true basta con el inicio de una palabra.
 */
function matches(normalized: string, word: string, prefix = false): boolean {
  const text = ` ${normalized} `
  return text.includes(prefix ? ` ${word}` : ` ${word} `)
}

export interface DetectContext {
  categories: Category[]
  /** Memoria de categoria (keywordOverrides), la mas reciente al final. */
  overrides: readonly ConceptMemory[]
}

export interface Detection {
  categoryId: string
  source: 'override' | 'keyword' | 'name' | 'fallback'
}

/** Clave unica de un recuerdo: tipo + concepto normalizado. */
function memoryKey(type: MemoryType, concept: string): string {
  return `${type}:${concept}`
}

/** Categoria guardada en memoria para tipo + concepto normalizado (sin comprobar que exista). */
function findMemory(memory: readonly ConceptMemory[], type: EntryType, key: string): string | undefined {
  // Sin repetidos (validate y rememberConcepts lo garantizan); de atras adelante por si acaso.
  for (let i = memory.length - 1; i >= 0; i--) {
    const m = memory[i]
    if (m.type === type && m.concept === key) return m.categoryId
  }
  return undefined
}

/**
 * Categoria recordada para un concepto, si sigue existiendo y es del tipo pedido.
 * Un concepto usado como gasto no impone su categoria a un ingreso (y viceversa).
 */
export function rememberedCategory(
  concept: string,
  type: EntryType,
  ctx: DetectContext,
): string | undefined {
  const key = normalizeConcept(concept)
  if (!key) return undefined
  const id = findMemory(ctx.overrides, type, key)
  return id !== undefined && ctx.categories.some((c) => c.id === id && c.kind === type) ? id : undefined
}

export function detectCategory(concept: string, type: EntryType, ctx: DetectContext): Detection {
  const valid = new Map(ctx.categories.filter((c) => c.kind === type).map((c) => [c.id, c]))
  const fallback = valid.has(FALLBACK_CATEGORY[type])
    ? FALLBACK_CATEGORY[type]
    : (ctx.categories.find((c) => c.kind === type)?.id ?? FALLBACK_CATEGORY[type])

  const normalized = normalizeConcept(concept)
  if (!normalized) return { categoryId: fallback, source: 'fallback' }

  const learned = findMemory(ctx.overrides, type, normalized)
  if (learned !== undefined && valid.has(learned)) return { categoryId: learned, source: 'override' }

  let best: { id: string; len: number; source: 'keyword' | 'name' } | null = null
  for (const [catId, words] of Object.entries(KEYWORDS[type])) {
    if (!valid.has(catId)) continue
    for (const kw of words) {
      const { word, prefix } = parseKeyword(kw)
      if (word.length > (best?.len ?? 0) && matches(normalized, word, prefix)) {
        best = { id: catId, len: word.length, source: 'keyword' }
      }
    }
  }
  // Las categorias propias se detectan por su nombre. A igual longitud gana el nombre (>=):
  // si la persona crea "Cafe", debe ganar a la palabra clave "cafe" del diccionario.
  for (const cat of valid.values()) {
    const name = normalizeConcept(cat.name)
    if (name && name.length >= (best?.len ?? 0) && matches(normalized, name)) {
      best = { id: cat.id, len: name.length, source: 'name' }
    }
  }
  if (best) return { categoryId: best.id, source: best.source }
  return { categoryId: fallback, source: 'fallback' }
}

/** Tope de conceptos recordados. Al superarlo se olvidan los usados hace mas tiempo. */
export const MAX_OVERRIDES = 500
/** Longitud maxima de un concepto recordado (la misma que la de un concepto). */
export const MAX_OVERRIDE_KEY = 200

/**
 * Deja como mucho `max` conceptos, conservando los ultimos (los usados mas recientemente).
 * El orden es el del array, asi que no depende del texto del concepto.
 */
export function pruneOverrides(memory: ConceptMemory[], max: number = MAX_OVERRIDES): ConceptMemory[] {
  return memory.length <= max ? memory : memory.slice(memory.length - max)
}

/**
 * Lista ordenada de recuerdos sin repetir tipo + concepto. `remember` mueve el recuerdo al
 * final (el mas reciente). Lo usan la memoria al guardar, la migracion y la validacion.
 */
export class MemoryBuilder {
  private map = new Map<string, ConceptMemory>()

  constructor(initial: readonly ConceptMemory[] = []) {
    for (const m of initial) this.remember(m)
  }

  remember(m: ConceptMemory): void {
    const key = memoryKey(m.type, m.concept)
    // delete + set: el Map conserva el orden de insercion, asi queda al final.
    this.map.delete(key)
    this.map.set(key, m)
  }

  /** Recuerdos en orden de uso, ya podados al tope. */
  toArray(max: number = MAX_OVERRIDES): ConceptMemory[] {
    return pruneOverrides([...this.map.values()], max)
  }
}

/**
 * Memoria de categoria por concepto. Tras guardar, cada linea registra
 * tipo + concepto normalizado -> categoria usada, SIEMPRE (aunque coincida con la
 * autodeteccion): la ultima eleccion gana y tiene prioridad sobre las palabras clave.
 *
 * - Solo se recuerdan categorias que existen y son del tipo del movimiento.
 * - El recuerdo se mueve al final (el mas reciente). El mismo concepto con otro tipo no se toca.
 * - Si se supera MAX_OVERRIDES se olvidan los conceptos mas antiguos.
 */
export function rememberConcepts(
  overrides: ConceptMemory[],
  lines: { concept: string; categoryId: string }[],
  type: EntryType,
  categories: Category[],
): ConceptMemory[] {
  if (type === 'ahorro') return overrides
  const valid = new Set(categories.filter((c) => c.kind === type).map((c) => c.id))
  let next: MemoryBuilder | null = null
  for (const { concept, categoryId } of lines) {
    const key = normalizeConcept(concept)
    if (!key || key.length > MAX_OVERRIDE_KEY || !valid.has(categoryId)) continue
    next ??= new MemoryBuilder(overrides)
    next.remember({ type, concept: key, categoryId })
  }
  return next ? next.toArray() : overrides
}
