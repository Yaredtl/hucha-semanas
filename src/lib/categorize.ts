import type { Category, EntryType } from './types'

/**
 * Autodeteccion de categoria a partir del concepto.
 * Orden de prioridad:
 *   1. Correccion aprendida para ese concepto exacto (keywordOverrides).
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
  overrides: Record<string, string>
}

export interface Detection {
  categoryId: string
  source: 'override' | 'keyword' | 'name' | 'fallback'
}

export function detectCategory(concept: string, type: EntryType, ctx: DetectContext): Detection {
  const valid = new Map(ctx.categories.filter((c) => c.kind === type).map((c) => [c.id, c]))
  const fallback = valid.has(FALLBACK_CATEGORY[type])
    ? FALLBACK_CATEGORY[type]
    : (ctx.categories.find((c) => c.kind === type)?.id ?? FALLBACK_CATEGORY[type])

  const normalized = normalizeConcept(concept)
  if (!normalized) return { categoryId: fallback, source: 'fallback' }

  // hasOwn: un concepto como "constructor" no debe leer propiedades heredadas del objeto.
  const learned = Object.hasOwn(ctx.overrides, normalized) ? ctx.overrides[normalized] : undefined
  if (learned && valid.has(learned)) return { categoryId: learned, source: 'override' }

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

/**
 * Devuelve las correcciones aprendidas tras guardar: para cada linea corregida a mano
 * se asocia el concepto normalizado a la categoria elegida. Si la eleccion coincide
 * con lo que el diccionario ya detecta, se elimina la correccion para no acumular ruido.
 */
export function learnOverrides(
  overrides: Record<string, string>,
  corrections: { concept: string; categoryId: string }[],
  type: EntryType,
  categories: Category[],
): Record<string, string> {
  const next = { ...overrides }
  for (const { concept, categoryId } of corrections) {
    const key = normalizeConcept(concept)
    if (!key) continue
    delete next[key]
    const natural = detectCategory(concept, type, { categories, overrides: {} })
    if (natural.categoryId !== categoryId) next[key] = categoryId
  }
  return next
}
