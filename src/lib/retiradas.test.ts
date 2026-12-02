import { describe, expect, it } from 'vitest'
import seed from '../data/default-data.json'
import {
  addEntry,
  addHuchaMovement,
  ADJUST_CONCEPT,
  adjustBalance,
  adjustmentFor,
  deleteCategory,
  addCategory,
  updateLine,
} from './actions'
import { detectCategory, MAX_OVERRIDES, rememberConcepts, rememberedCategory } from './categorize'
import { buildCSV, buildSheets, lineRows } from './export'
import { formatCompact, MAX_CENTS, parseSignedAmount } from './money'
import { createSeed, load, migrate, parseDocument, serialize, STORAGE_KEY, validate } from './storage'
import { computeJars, computeProgress, entrySigned, summarize, totalsByMonth, totalsByWeek } from './totals'
import type { AppData, ConceptMemory, EntryType } from './types'

const NOW = new Date('2026-12-05T12:00:00.000Z')

function add(d: AppData, date: string, type: EntryType, lines: [string, number, string][]): AppData {
  return addEntry(d, {
    date,
    type,
    lines: lines.map(([concept, amountCents, categoryId]) => ({ concept, amountCents, categoryId })),
  })
}

const total = (d: AppData) => summarize(d.entries).ahorro
const concepts = (memory: ConceptMemory[]) => memory.map((m) => m.concept)

/* ---------------------------------------------------------------- importes con signo */

describe('parseSignedAmount', () => {
  it('admite un menos delante (guion o signo tipografico)', () => {
    expect(parseSignedAmount('-12,50')).toBe(-1250)
    expect(parseSignedAmount('−12,50')).toBe(-1250)
    expect(parseSignedAmount(' 8 ')).toBe(800)
    expect(parseSignedAmount('--3')).toBeNull()
    expect(parseSignedAmount('abc')).toBeNull()
  })
})

describe('formatCompact', () => {
  it('euros redondeados sin simbolo, con signo menos tipografico', () => {
    expect(formatCompact(123456)).toBe('1235')
    expect(formatCompact(-3049)).toBe('−30')
    expect(formatCompact(0)).toBe('0')
    // Nunca "−0" al redondear un importe negativo pequeno.
    expect(formatCompact(-40)).toBe('0')
  })

  it('redondea igual los negativos que los positivos (mitades lejos de cero)', () => {
    expect(formatCompact(250)).toBe('3')
    expect(formatCompact(-250)).toBe('−3')
    expect(formatCompact(-50)).toBe('−1')
    expect(formatCompact(-49)).toBe('0')
  })
})

/* ---------------------------------------------------------------- validacion */

describe('validacion de importes negativos', () => {
  const entry = (type: EntryType, amountCents: number, categoryId: string) => ({
    ...createSeed(seed),
    entries: [
      {
        id: 'x1',
        date: '2026-12-02',
        type,
        lines: [{ id: 'xl1', concept: 'x', amountCents, categoryId }],
        createdAt: '2026-12-02T10:00:00.000Z',
        updatedAt: '2026-12-02T10:00:00.000Z',
      },
    ],
  })

  it('la hucha admite retiradas (importe negativo)', () => {
    expect(validate(entry('ahorro', -2000, 'hucha')).ok).toBe(true)
  })

  it('gastos e ingresos siguen exigiendo importes positivos', () => {
    const g = validate(entry('gasto', -2000, 'comida'))
    expect(g.ok).toBe(false)
    expect(!g.ok && g.errors.join(' ')).toContain('solo los movimientos de hucha')
    expect(validate(entry('ingreso', -2000, 'sueldo')).ok).toBe(false)
  })

  it('el 0 no vale en ningun tipo', () => {
    expect(validate(entry('ahorro', 0, 'hucha')).ok).toBe(false)
    expect(validate(entry('gasto', 0, 'comida')).ok).toBe(false)
  })

  it('el maximo se aplica al valor absoluto', () => {
    expect(validate(entry('ahorro', -MAX_CENTS, 'hucha')).ok).toBe(true)
    expect(validate(entry('ahorro', -MAX_CENTS - 1, 'hucha')).ok).toBe(false)
    expect(validate(entry('ahorro', 10.5, 'hucha')).ok).toBe(false)
  })
})

/* ---------------------------------------------------------------- totales y tarros */

describe('retiradas en los totales', () => {
  function sample(): AppData {
    let d = createSeed(seed)
    d = add(d, '2026-12-01', 'ingreso', [['Nómina', 10000, 'sueldo']])
    d = add(d, '2026-12-02', 'gasto', [['Mercadona', 2000, 'comida']])
    d = add(d, '2026-12-03', 'ahorro', [['Cuenta', 3000, 'hucha']])
    d = add(d, '2026-12-04', 'ahorro', [['Saco', -1000, 'hucha']])
    return d
  }

  it('restan de la hucha y del ahorro total, sin tocar el balance', () => {
    expect(summarize(sample().entries)).toEqual({
      ingresos: 10000,
      gastos: 2000,
      balance: 8000,
      aportes: 2000,
      retiradas: 1000,
      ahorro: 10000,
    })
  })

  it('un movimiento de retirada tiene signo negativo', () => {
    const out = sample().entries.find((e) => e.lines[0].amountCents < 0)!
    expect(entrySigned(out)).toBe(-1000)
  })

  it('un movimiento mixto suma neto', () => {
    const d = add(createSeed(seed), '2026-12-02', 'ahorro', [['Meto', 500, 'hucha'], ['Saco', -200, 'hucha']])
    expect(summarize(d.entries)).toMatchObject({ aportes: 300, retiradas: 200, ahorro: 300 })
  })

  it('semanas, meses y progreso usan la hucha neta', () => {
    const d = sample()
    expect(totalsByWeek(d.entries, d.startDate, d.weeks)[0]).toMatchObject({ aportes: 2000, retiradas: 1000, ahorro: 10000 })
    expect(totalsByMonth(d.entries, d.startDate, d.weeks)[0]).toMatchObject({ aportes: 2000, ahorro: 10000 })
    expect(computeProgress(d)).toMatchObject({ savedCents: 10000, aportesCents: 2000 })
  })

  it('una retirada vacia el tarro como mucho hasta 0, nunca en negativo', () => {
    let d = createSeed(seed)
    d = add(d, '2026-12-02', 'ahorro', [['Meto', 1000, 'hucha']])
    d = add(d, '2026-12-03', 'ahorro', [['Saco', -5000, 'hucha']])
    // Semana 2: solo una retirada.
    d = add(d, '2026-12-09', 'ahorro', [['Saco', -700, 'hucha']])
    const weeks = totalsByWeek(d.entries, d.startDate, d.weeks)
    expect(weeks[0].ahorro).toBe(-4000)
    const jars = computeJars(weeks, d.goalCents, 3)
    expect(jars[0]).toMatchObject({ ahorro: 0, ratio: 0, tone: 'corto' })
    expect(jars[1]).toMatchObject({ ahorro: 0, ratio: 0, tone: 'corto' })
    expect(jars.every((j) => j.ratio >= 0 && j.tone !== 'negativo')).toBe(true)
  })

  it('una retirada parcial baja el relleno', () => {
    let d = createSeed(seed)
    d = add(d, '2026-12-02', 'ahorro', [['Meto', 1500, 'hucha']])
    d = add(d, '2026-12-03', 'ahorro', [['Saco', -500, 'hucha']])
    const jar = computeJars(totalsByWeek(d.entries, d.startDate, d.weeks), 30000, 1)[0]
    // 300 € / 20 semanas = 15 €; quedan 10 €.
    expect(jar).toMatchObject({ ahorro: 1000, tone: 'parcial' })
    expect(jar.ratio).toBeCloseTo(1000 / 1500)
  })

  it('un tarro en negativo por gastar mas de lo que entra sigue igual; la retirada no lo hunde mas', () => {
    let d = createSeed(seed)
    d = add(d, '2026-12-02', 'gasto', [['Cena', 3000, 'salidas']])
    d = add(d, '2026-12-03', 'ahorro', [['Saco', -2000, 'hucha']])
    const jar = computeJars(totalsByWeek(d.entries, d.startDate, d.weeks), 30000, 1)[0]
    expect(jar).toMatchObject({ ahorro: -3000, tone: 'negativo' })
  })
})

/* ---------------------------------------------------------------- exportacion */

describe('exportar retiradas', () => {
  const d = add(
    add(createSeed(seed), '2026-12-03', 'ahorro', [['Cuenta ahorro', 3000, 'hucha']]),
    '2026-12-04',
    'ahorro',
    [['Imprevisto', -2000, 'hucha']],
  )

  it('CSV: la retirada sale con importe negativo', () => {
    expect(buildCSV(d)).toContain('2026-12-04;1;Diciembre;Hucha;Imprevisto;Hucha;-20,00')
    expect(lineRows(d).map((r) => r.importeCents)).toEqual([3000, -2000])
  })

  it('Excel: Resumen con lo metido, lo sacado y la hucha neta', () => {
    const [registro, , resumen] = buildSheets(d)
    const value = (label: string) => {
      const row = resumen.data.find((r) => r[0] && typeof r[0] === 'object' && 'value' in r[0] && r[0].value === label)
      return row && row[1] && typeof row[1] === 'object' && 'value' in row[1] ? row[1].value : undefined
    }
    expect(value('Metido en la hucha')).toBe(30)
    expect(value('Sacado de la hucha')).toBe(-20)
    expect(value('Hucha (neto)')).toBe(10)
    expect(value('Ahorro total (balance + hucha)')).toBe(10)
    // Registro: el total del movimiento de retirada es negativo.
    expect(JSON.stringify(registro.data)).toContain('"value":-20')
    // Las tablas por semana y mes llevan Balance entre Gastos y Hucha.
    const header = resumen.data.find((r) => JSON.stringify(r).includes('"Semana"'))!
    expect(header.slice(0, 6).map((c) => (c && typeof c === 'object' && 'value' in c ? c.value : null))).toEqual([
      'Semana',
      'Ingresos',
      'Gastos',
      'Balance',
      'Hucha',
      'Ahorro',
    ])
  })

  it('exportar e importar el JSON con retiradas es idempotente', () => {
    const r = parseDocument(serialize(d, true))
    expect(r.ok && r.data).toEqual(d)
  })
})

/* ---------------------------------------------------------------- meter / sacar y ajustar saldo */

describe('movimientos rapidos de hucha', () => {
  it('meter y sacar crean un movimiento "ahorro" con signo', () => {
    let d = createSeed(seed)
    d = addHuchaMovement(d, { date: '2026-12-10', concept: ' Aporte a la hucha ', amountCents: 2500 }, NOW)
    d = addHuchaMovement(d, { date: '2026-12-11', concept: 'Retirada de la hucha', amountCents: -1000 }, NOW)
    expect(d.entries.map((e) => [e.type, e.date, e.lines[0].concept, e.lines[0].amountCents, e.lines[0].categoryId])).toEqual([
      ['ahorro', '2026-12-10', 'Aporte a la hucha', 2500, 'hucha'],
      ['ahorro', '2026-12-11', 'Retirada de la hucha', -1000, 'hucha'],
    ])
    expect(total(d)).toBe(1500)
    expect(validate(d).ok).toBe(true)
  })

  it('un importe 0, decimal o fuera de rango no crea nada', () => {
    const d = createSeed(seed)
    expect(addHuchaMovement(d, { date: '2026-12-10', concept: 'x', amountCents: 0 })).toBe(d)
    expect(addHuchaMovement(d, { date: '2026-12-10', concept: 'x', amountCents: 1.5 })).toBe(d)
    expect(addHuchaMovement(d, { date: '2026-12-10', concept: 'x', amountCents: MAX_CENTS + 1 })).toBe(d)
  })
})

describe('ajustar saldo', () => {
  function sample(): AppData {
    let d = createSeed(seed)
    d = add(d, '2026-12-01', 'ingreso', [['Nómina', 10000, 'sueldo']])
    d = add(d, '2026-12-02', 'gasto', [['Cena', 2500, 'salidas']])
    return d // ahorro total: 75 €
  }

  it('si tengo mas de lo que dice la app, crea un ajuste positivo', () => {
    const d = sample()
    expect(adjustmentFor(d, 12000)).toBe(4500)
    const next = adjustBalance(d, 12000, '2026-12-05', NOW)
    const adj = next.entries.at(-1)!
    expect(adj).toMatchObject({ type: 'ahorro', date: '2026-12-05' })
    expect(adj.lines).toEqual([expect.objectContaining({ concept: ADJUST_CONCEPT, amountCents: 4500, categoryId: 'hucha' })])
    expect(total(next)).toBe(12000)
    // El balance no cambia: el ajuste va a la hucha.
    expect(summarize(next.entries).balance).toBe(7500)
  })

  it('si tengo menos, crea un ajuste negativo (retirada)', () => {
    const next = adjustBalance(sample(), 5000, '2026-12-05', NOW)
    expect(next.entries.at(-1)!.lines[0].amountCents).toBe(-2500)
    expect(total(next)).toBe(5000)
    expect(validate(next).ok).toBe(true)
  })

  it('si ya cuadra, no crea nada', () => {
    const d = sample()
    expect(adjustBalance(d, 7500, '2026-12-05', NOW)).toBe(d)
  })

  it('cuadra aunque el ahorro de la app sea negativo', () => {
    const d = add(createSeed(seed), '2026-12-02', 'gasto', [['Cena', 2500, 'salidas']])
    const next = adjustBalance(d, 0, '2026-12-05', NOW)
    expect(next.entries.at(-1)!.lines[0].amountCents).toBe(2500)
    expect(total(next)).toBe(0)
  })
})

/* ---------------------------------------------------------------- memoria de categoria */

describe('memoria de categoria por concepto', () => {
  const ctx = (d: AppData) => ({ categories: d.categories, overrides: d.keywordOverrides })

  it('registra siempre lo usado al guardar, aunque coincida con la autodeteccion', () => {
    const d = add(createSeed(seed), '2026-12-02', 'gasto', [['Mercadona', 2000, 'comida']])
    expect(d.keywordOverrides).toEqual([{ type: 'gasto', concept: 'mercadona', categoryId: 'comida' }])
    expect(detectCategory('MERCADONÁ', 'gasto', ctx(d))).toEqual({ categoryId: 'comida', source: 'override' })
  })

  it('la ultima eleccion gana y tiene prioridad sobre las palabras clave', () => {
    let d = createSeed(seed)
    d = add(d, '2026-12-02', 'gasto', [['Mercadona', 2000, 'hogar']])
    d = add(d, '2026-12-03', 'gasto', [['Mercadona', 2000, 'salud']])
    expect(detectCategory('mercadona', 'gasto', ctx(d)).categoryId).toBe('salud')
    // "Cine" seria ocio por palabra clave, pero lo recordado manda.
    d = add(d, '2026-12-04', 'gasto', [['Cine', 900, 'salidas']])
    expect(detectCategory('cine', 'gasto', ctx(d)).categoryId).toBe('salidas')
  })

  it('respeta el tipo: lo usado como gasto no fuerza una categoria de ingreso', () => {
    const d = add(createSeed(seed), '2026-12-02', 'gasto', [['Bizum Marta', 1500, 'salidas']])
    expect(detectCategory('bizum marta', 'ingreso', ctx(d)).categoryId).toBe('extra')
    expect(rememberedCategory('bizum marta', 'ingreso', ctx(d))).toBeUndefined()
    expect(rememberedCategory('bizum marta', 'gasto', ctx(d))).toBe('salidas')
  })

  it('no recuerda categorias de otro tipo ni conceptos de la hucha', () => {
    const d = createSeed(seed)
    expect(rememberConcepts([], [{ concept: 'Nómina', categoryId: 'comida' }], 'ingreso', d.categories)).toEqual([])
    const withHucha = add(d, '2026-12-02', 'ahorro', [['Cuenta ahorro', 1000, 'hucha']])
    expect(withHucha.keywordOverrides).toEqual([])
  })

  it('ignora la categoria recordada si se borra', () => {
    const created = addCategory(createSeed(seed), { name: 'Mascotas', color: '#123456', kind: 'gasto' })
    let d = add(created.data, '2026-12-02', 'gasto', [['Pienso', 1200, created.id]])
    expect(detectCategory('pienso', 'gasto', ctx(d)).categoryId).toBe(created.id)
    d = deleteCategory(d, created.id)
    expect(d.keywordOverrides).toEqual([])
    expect(detectCategory('pienso', 'gasto', ctx(d)).categoryId).toBe('otros')
    // Y si aun quedara una referencia huerfana en memoria, tampoco se usa.
    expect(detectCategory('pienso', 'gasto', { categories: d.categories, overrides: [{ type: 'gasto', concept: 'pienso', categoryId: created.id }] }).categoryId).toBe(
      'otros',
    )
  })

  it('al editar una linea en Base de datos tambien se recuerda', () => {
    let d = add(createSeed(seed), '2026-12-02', 'gasto', [['Cena', 2000, 'salidas'], ['Pan', 200, 'comida']])
    const e = d.entries[0]
    d = updateLine(d, e.id, e.lines[1].id, { concept: 'Pan del bueno', amountCents: 300, categoryId: 'compras' })
    expect(d.keywordOverrides.at(-1)).toEqual({ type: 'gasto', concept: 'pan del bueno', categoryId: 'compras' })
    expect(detectCategory('Pan del bueno', 'gasto', ctx(d)).categoryId).toBe('compras')
  })

  it('poda los conceptos mas antiguos al superar el tope', () => {
    const categories = createSeed(seed).categories
    let overrides: ConceptMemory[] = []
    for (let i = 0; i < MAX_OVERRIDES; i++) {
      overrides = rememberConcepts(overrides, [{ concept: `concepto ${i}`, categoryId: 'ocio' }], 'gasto', categories)
    }
    // Volver a usar el primero lo convierte en el mas reciente.
    overrides = rememberConcepts(overrides, [{ concept: 'concepto 0', categoryId: 'hogar' }], 'gasto', categories)
    overrides = rememberConcepts(overrides, [{ concept: 'nuevo', categoryId: 'salud' }], 'gasto', categories)
    expect(overrides).toHaveLength(MAX_OVERRIDES)
    expect(overrides.at(-1)).toEqual({ type: 'gasto', concept: 'nuevo', categoryId: 'salud' })
    expect(overrides.at(-2)).toEqual({ type: 'gasto', concept: 'concepto 0', categoryId: 'hogar' })
    expect(concepts(overrides)).not.toContain('concepto 1')
  })

  it('rememberConcepts con 500 + 1 conceptos: sale el mas antiguo', () => {
    const categories = createSeed(seed).categories
    // Mezcla tipos y conceptos numericos: la poda solo mira el orden de uso.
    const full: ConceptMemory[] = Array.from({ length: MAX_OVERRIDES }, (_, i) => ({
      type: i % 2 ? 'ingreso' : 'gasto',
      concept: String(1000 + i),
      categoryId: i % 2 ? 'extra' : 'ocio',
    }))
    const next = rememberConcepts(full, [{ concept: 'Uno mas', categoryId: 'regalo' }], 'ingreso', categories)
    expect(next).toHaveLength(MAX_OVERRIDES)
    expect(next[0]).toEqual(full[1])
    expect(concepts(next)).not.toContain('1000')
    expect(next.at(-1)).toEqual({ type: 'ingreso', concept: 'uno mas', categoryId: 'regalo' })
    // No muta la lista de entrada.
    expect(full).toHaveLength(MAX_OVERRIDES)
  })

  it('al importar un archivo con demasiados conceptos se quedan los ultimos', () => {
    const overrides = Array.from({ length: MAX_OVERRIDES + 5 }, (_, i) => ({
      type: 'gasto',
      concept: `c ${i}`,
      categoryId: 'ocio',
    }))
    const r = validate({ ...createSeed(seed), keywordOverrides: overrides })
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.data.keywordOverrides).toHaveLength(MAX_OVERRIDES)
    expect(r.data.keywordOverrides[0].concept).toBe('c 5')
    expect(r.data.keywordOverrides.at(-1)!.concept).toBe(`c ${MAX_OVERRIDES + 4}`)
  })
})

/* ---------------------------------------------------------------- migracion v2 -> v3 */

class MemoryStorage implements Storage {
  private map = new Map<string, string>()
  get length() {
    return this.map.size
  }
  clear() {
    this.map.clear()
  }
  getItem(key: string) {
    return this.map.get(key) ?? null
  }
  key(i: number) {
    return [...this.map.keys()][i] ?? null
  }
  removeItem(key: string) {
    this.map.delete(key)
  }
  setItem(key: string, value: string) {
    this.map.set(key, value)
  }
}

/** Documento tal y como lo guardaba la version 2. */
function v2Doc() {
  const data = createSeed(seed)
  const line = (id: string, concept: string, amountCents: number, categoryId: string) => ({ id, concept, amountCents, categoryId })
  const entry = (id: string, date: string, type: EntryType, lines: ReturnType<typeof line>[], updatedAt: string) => ({
    id,
    date,
    type,
    lines,
    createdAt: updatedAt,
    updatedAt,
  })
  return {
    ...data,
    version: 2,
    keywordOverrides: { netflix: 'hogar' } as Record<string, string>,
    entries: [
      // Mas reciente primero en el array: la migracion ordena por updatedAt.
      entry('e3', '2026-12-04', 'gasto', [line('l4', 'Mercadona', 1000, 'hogar')], '2026-12-04T10:00:00.000Z'),
      entry('e1', '2026-12-02', 'gasto', [line('l1', 'Mercadona', 2350, 'comida'), line('l2', '', 150, 'comida')], '2026-12-02T10:00:00.000Z'),
      entry('e2', '2026-12-03', 'ingreso', [line('l3', 'Bizum', 5000, 'regalo')], '2026-12-03T10:00:00.000Z'),
      entry('e4', '2026-12-03', 'ahorro', [line('l5', 'Cuenta', 2000, 'hucha')], '2026-12-03T11:00:00.000Z'),
    ],
  }
}

describe('migracion v2 -> v3', () => {
  it('un JSON v2 se importa: datos intactos y memoria sembrada con el ultimo uso', () => {
    const old = v2Doc()
    const r = parseDocument(JSON.stringify(old, null, 2))
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.data.version).toBe(3)
    expect(r.data.entries).toEqual(old.entries)
    expect(r.data.categories).toEqual(old.categories)
    expect(r.data.goalCents).toBe(old.goalCents)
    // Se conserva la correccion previa (primero, la mas antigua); luego el historial por updatedAt.
    // Mercadona recuerda su ultimo uso (hogar) y queda al final; la hucha no entra.
    expect(r.data.keywordOverrides).toEqual([
      { type: 'gasto', concept: 'netflix', categoryId: 'hogar' },
      { type: 'ingreso', concept: 'bizum', categoryId: 'regalo' },
      { type: 'gasto', concept: 'mercadona', categoryId: 'hogar' },
    ])
  })

  it('los datos v2 guardados en localStorage siguen cargando', () => {
    const s = new MemoryStorage()
    s.setItem(STORAGE_KEY, JSON.stringify(v2Doc()))
    const r = load(s, seed)
    expect(r.status).toBe('ok')
    if (r.status === 'ok') {
      expect(r.seeded).toBe(false)
      expect(r.data.entries).toHaveLength(4)
      expect(total(r.data)).toBe(-2350 - 150 - 1000 + 5000 + 2000)
    }
  })

  it('no inventa memoria con categorias de otro tipo o inexistentes', () => {
    const old = v2Doc()
    old.entries[0].lines[0].categoryId = 'sueldo' // categoria de ingreso en un gasto (invalido)
    const m = migrate(old)
    expect(m.ok).toBe(true)
    if (!m.ok) return
    const memory = (m.doc as AppData).keywordOverrides
    expect(memory.some((x) => x.concept === 'mercadona' && x.categoryId === 'sueldo')).toBe(false)
    // Se queda con el uso valido anterior (e1: comida).
    expect(memory.find((x) => x.concept === 'mercadona')).toEqual({ type: 'gasto', concept: 'mercadona', categoryId: 'comida' })
  })

  it('una correccion v2 que apunta a una categoria inexistente sigue siendo invalida', () => {
    expect(parseDocument(JSON.stringify({ ...v2Doc(), keywordOverrides: { netflix: 'nope' } })).ok).toBe(false)
  })

  it('una correccion v2 que apunta a la Hucha se descarta sin romper la carga', () => {
    const r = parseDocument(JSON.stringify({ ...v2Doc(), keywordOverrides: { cuenta: 'hucha' } }))
    expect(r.ok).toBe(true)
    if (r.ok) expect(r.data.keywordOverrides.some((x) => x.concept === 'cuenta')).toBe(false)
  })

  it('el mismo concepto como gasto y como ingreso se siembra dos veces', () => {
    const old = v2Doc()
    old.entries[2].lines[0].concept = 'Mercadona' // e2, ingreso con categoria regalo
    const r = parseDocument(JSON.stringify(old))
    expect(r.ok).toBe(true)
    if (!r.ok) return
    const mercadona = r.data.keywordOverrides.filter((x) => x.concept === 'mercadona')
    expect(mercadona).toEqual([
      { type: 'ingreso', concept: 'mercadona', categoryId: 'regalo' },
      { type: 'gasto', concept: 'mercadona', categoryId: 'hogar' },
    ])
  })

  it('poda a 500 al migrar: se quedan los conceptos con updatedAt mas reciente', () => {
    const old = v2Doc()
    const total = MAX_OVERRIDES + 20
    // En el array van del mas reciente al mas antiguo: el orden del array NO decide aqui.
    old.keywordOverrides = {}
    old.entries = Array.from({ length: total }, (_, i) => {
      const n = total - 1 - i // n mayor = mas reciente
      const stamp = new Date(Date.UTC(2026, 11, 2, 0, 0, n)).toISOString()
      return {
        id: `m${i}`,
        date: '2026-12-02',
        type: 'gasto' as EntryType,
        lines: [{ id: `ml${i}`, concept: `Concepto ${n}`, amountCents: 100, categoryId: 'ocio' }],
        createdAt: stamp,
        updatedAt: stamp,
      }
    })
    const r = parseDocument(JSON.stringify(old))
    expect(r.ok).toBe(true)
    if (!r.ok) return
    const memory = r.data.keywordOverrides
    expect(memory).toHaveLength(MAX_OVERRIDES)
    // Fuera los 20 mas antiguos (0..19); dentro del 20 al ultimo, en orden de uso.
    expect(memory[0].concept).toBe('concepto 20')
    expect(memory.at(-1)!.concept).toBe(`concepto ${total - 1}`)
    expect(concepts(memory)).not.toContain('concepto 19')
  })

  it('a igual updatedAt decide el orden del array (el ultimo es el mas reciente)', () => {
    const old = v2Doc()
    const stamp = '2026-12-05T10:00:00.000Z'
    old.keywordOverrides = {}
    old.entries = [
      { id: 'a', date: '2026-12-02', type: 'gasto', lines: [{ id: 'la', concept: 'Pan', amountCents: 100, categoryId: 'comida' }], createdAt: stamp, updatedAt: stamp },
      { id: 'b', date: '2026-12-02', type: 'gasto', lines: [{ id: 'lb', concept: 'Pan', amountCents: 100, categoryId: 'hogar' }], createdAt: stamp, updatedAt: stamp },
      { id: 'c', date: '2026-12-02', type: 'gasto', lines: [{ id: 'lc', concept: 'Cine', amountCents: 100, categoryId: 'ocio' }], createdAt: stamp, updatedAt: stamp },
    ]
    const m = migrate(old)
    expect(m.ok && (m.doc as AppData).keywordOverrides).toEqual([
      { type: 'gasto', concept: 'pan', categoryId: 'hogar' },
      { type: 'gasto', concept: 'cine', categoryId: 'ocio' },
    ])
    // Con el tope, el empate tambien decide quien sale: el primero del array.
    const crowded = v2Doc()
    crowded.keywordOverrides = {}
    crowded.entries = Array.from({ length: MAX_OVERRIDES + 1 }, (_, i) => ({
      id: `t${i}`,
      date: '2026-12-02',
      type: 'gasto' as EntryType,
      lines: [{ id: `tl${i}`, concept: `Empate ${i}`, amountCents: 100, categoryId: 'ocio' }],
      createdAt: stamp,
      updatedAt: stamp,
    }))
    const r = parseDocument(JSON.stringify(crowded))
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.data.keywordOverrides).toHaveLength(MAX_OVERRIDES)
    expect(r.data.keywordOverrides[0].concept).toBe('empate 1')
    expect(r.data.keywordOverrides.at(-1)!.concept).toBe(`empate ${MAX_OVERRIDES}`)
  })

  it('ordena por fecha real, no por texto: offsets de zona horaria', () => {
    const old = v2Doc()
    old.keywordOverrides = {}
    old.entries = [
      // 10:00+02:00 = 08:00Z (mas antiguo) aunque como texto sea "mayor" que 09:00Z.
      { id: 'a', date: '2026-12-02', type: 'gasto', lines: [{ id: 'la', concept: 'Pan', amountCents: 100, categoryId: 'hogar' }], createdAt: '2026-12-02T10:00:00+02:00', updatedAt: '2026-12-02T10:00:00+02:00' },
      { id: 'b', date: '2026-12-02', type: 'gasto', lines: [{ id: 'lb', concept: 'Pan', amountCents: 100, categoryId: 'comida' }], createdAt: '2026-12-02T09:00:00.000Z', updatedAt: '2026-12-02T09:00:00.000Z' },
    ]
    const m = migrate(old)
    expect(m.ok && (m.doc as AppData).keywordOverrides).toEqual([{ type: 'gasto', concept: 'pan', categoryId: 'comida' }])
  })

  it('es defensiva con documentos mal formados', () => {
    const m = migrate({ ...v2Doc(), keywordOverrides: 'nope', entries: 'nope' })
    expect(m.ok).toBe(true)
    const r = validate(m.ok ? m.doc : null)
    expect(r.ok).toBe(false)
  })

  it('un v2 con un importe negativo en un gasto sigue siendo invalido', () => {
    const old = v2Doc()
    old.entries[0].lines[0].amountCents = -1000
    expect(parseDocument(JSON.stringify(old)).ok).toBe(false)
  })
})
