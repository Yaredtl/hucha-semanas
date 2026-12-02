import { describe, expect, it } from 'vitest'
import seed from '../data/default-data.json'
import { addEntry, canDeleteCategory, deleteCategory, restoreEntry, deleteEntry } from './actions'
import { detectCategory } from './categorize'
import { buildCSV, buildSheets, lineRows } from './export'
import {
  createSeed,
  CURRENT_VERSION,
  HUCHA_CATEGORY,
  load,
  migrate,
  parseDocument,
  serialize,
  STORAGE_KEY,
  validate,
} from './storage'
import { computeJars, computeProgress, entrySigned, filterEntries, NO_FILTER, summarize, totalsByMonth, totalsByWeek } from './totals'
import type { AppData, EntryType } from './types'

/** Documento tal y como lo guardaba la version 1 (sin tipo "ahorro" ni categoria Hucha). */
function v1Doc() {
  const data = createSeed(seed)
  return {
    ...data,
    version: 1,
    categories: data.categories.filter((c) => c.kind !== 'ahorro'),
    keywordOverrides: { mercadona: 'hogar' },
    entries: [
      {
        id: 'e1',
        date: '2026-12-02',
        type: 'gasto',
        lines: [
          { id: 'l1', concept: 'Mercadona', amountCents: 2350, categoryId: 'hogar' },
          { id: 'l2', concept: 'Pan', amountCents: 150, categoryId: 'comida' },
        ],
        createdAt: '2026-12-02T10:00:00.000Z',
        updatedAt: '2026-12-02T10:00:00.000Z',
      },
      {
        id: 'e2',
        date: '2026-12-03',
        type: 'ingreso',
        lines: [{ id: 'l3', concept: 'Nómina', amountCents: 50000, categoryId: 'sueldo' }],
        createdAt: '2026-12-03T10:00:00.000Z',
        updatedAt: '2026-12-03T10:00:00.000Z',
      },
    ],
  }
}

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

function add(d: AppData, date: string, type: EntryType, lines: [string, number, string][]): AppData {
  return addEntry(d, {
    date,
    type,
    lines: lines.map(([concept, amountCents, categoryId]) => ({ concept, amountCents, categoryId })),
  })
}

/* ---------------------------------------------------------------- migracion */

describe('migracion v1 -> v2', () => {
  it('la version actual es la 3', () => {
    expect(CURRENT_VERSION).toBe(3)
    expect(seed.version).toBe(3)
  })

  it('añade la categoria Hucha y conserva todo lo demas', () => {
    const old = v1Doc()
    const r = parseDocument(JSON.stringify(old))
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.data.version).toBe(3)
    expect(r.data.categories).toHaveLength(old.categories.length + 1)
    expect(r.data.categories.find((c) => c.kind === 'ahorro')).toEqual(HUCHA_CATEGORY)
    // Movimientos, lineas, correcciones, meta y fechas intactos.
    expect(r.data.entries).toEqual(old.entries)
    // Las correcciones se conservan (con el tipo de su categoria); la v3 anade a la memoria lo
    // usado en los movimientos, del mas antiguo al mas reciente.
    expect(r.data.keywordOverrides).toEqual([
      { type: 'gasto', concept: 'mercadona', categoryId: 'hogar' },
      { type: 'gasto', concept: 'pan', categoryId: 'comida' },
      { type: 'ingreso', concept: 'nomina', categoryId: 'sueldo' },
    ])
    expect(r.data.goalCents).toBe(old.goalCents)
    expect(r.data.startDate).toBe(old.startDate)
  })

  it('un JSON exportado con la v1 se puede importar', () => {
    const exported = JSON.stringify(v1Doc(), null, 2)
    const r = parseDocument(exported)
    expect(r.ok && r.data.entries.length).toBe(2)
  })

  it('los datos v1 guardados en localStorage se cargan sin perder nada', () => {
    const s = new MemoryStorage()
    s.setItem(STORAGE_KEY, JSON.stringify(v1Doc()))
    const r = load(s, seed)
    expect(r.status).toBe('ok')
    if (r.status === 'ok') {
      expect(r.seeded).toBe(false)
      expect(r.data.entries).toHaveLength(2)
      expect(r.data.categories.some((c) => c.id === 'hucha')).toBe(true)
    }
  })

  it('si el id "hucha" ya esta ocupado, usa otro libre', () => {
    const old = v1Doc()
    old.categories.push({ id: 'hucha', name: 'Hucha vieja', color: '#123456', kind: 'gasto', builtin: false })
    const m = migrate(old)
    expect(m.ok).toBe(true)
    const r = validate(m.ok ? m.doc : null)
    expect(r.ok).toBe(true)
    if (!r.ok) return
    const hucha = r.data.categories.filter((c) => c.kind === 'ahorro')
    expect(hucha).toHaveLength(1)
    expect(hucha[0].id).toBe('hucha-2')
    // Aun asi, los aportes caen en la categoria de ahorro existente.
    expect(detectCategory('lo que sobre', 'ahorro', { categories: r.data.categories, overrides: [] }).categoryId).toBe(
      'hucha-2',
    )
  })

  it('no duplica la categoria si el documento v1 ya la traia', () => {
    const old = { ...v1Doc(), categories: [...v1Doc().categories, { ...HUCHA_CATEGORY }] }
    const m = migrate(old)
    expect(m.ok && (m.doc as { categories: unknown[] }).categories).toHaveLength(old.categories.length)
  })

  it('exportar e importar un documento v2 con aportes es idempotente', () => {
    const d = add(createSeed(seed), '2026-12-04', 'ahorro', [['Cuenta ahorro', 2000, 'hucha']])
    const r = parseDocument(serialize(d, true))
    expect(r.ok && r.data).toEqual(d)
  })
})

/* ---------------------------------------------------------------- validacion */

describe('validacion del tipo ahorro', () => {
  const base = () => createSeed(seed)
  const entryWith = (type: string, categoryId: string) => ({
    id: 'x1',
    date: '2026-12-02',
    type,
    lines: [{ id: 'xl1', concept: 'Ahorro', amountCents: 1000, categoryId }],
    createdAt: '2026-12-02T10:00:00.000Z',
    updatedAt: '2026-12-02T10:00:00.000Z',
  })

  it('acepta un aporte con la categoria Hucha', () => {
    expect(validate({ ...base(), entries: [entryWith('ahorro', 'hucha')] }).ok).toBe(true)
  })

  it('rechaza un aporte con una categoria de gasto', () => {
    expect(validate({ ...base(), entries: [entryWith('ahorro', 'comida')] }).ok).toBe(false)
  })

  it('rechaza un gasto con la categoria Hucha', () => {
    expect(validate({ ...base(), entries: [entryWith('gasto', 'hucha')] }).ok).toBe(false)
  })

  it('rechaza tipos desconocidos', () => {
    expect(validate({ ...base(), entries: [entryWith('transferencia', 'hucha')] }).ok).toBe(false)
  })

  it('exige que exista una categoria de ahorro en un documento v2', () => {
    const d = base()
    const r = validate({ ...d, categories: d.categories.filter((c) => c.kind !== 'ahorro') })
    expect(r.ok).toBe(false)
  })

  it('rechaza dos categorias de ahorro', () => {
    const d = base()
    const extra = { id: 'hucha-2', name: 'Otra hucha', color: '#123456', kind: 'ahorro', builtin: false }
    const r = validate({ ...d, categories: [...d.categories, extra] })
    expect(r.ok).toBe(false)
    expect(!r.ok && r.errors.join(' ')).toContain('exactamente una categoría de ahorro')
  })

  it('la categoria Hucha no se puede borrar', () => {
    const d = base()
    const hucha = d.categories.find((c) => c.id === 'hucha')!
    expect(canDeleteCategory(d, hucha)).toBe(false)
    expect(deleteCategory(d, 'hucha')).toBe(d)
  })

  it('deshacer el borrado de un aporte lo devuelve a la Hucha', () => {
    const d = add(base(), '2026-12-04', 'ahorro', [['Cuenta', 1000, 'hucha']])
    const e = d.entries[0]
    const back = restoreEntry(deleteEntry(d, e.id), e)
    expect(back.entries[0]).toEqual(e)
  })
})

/* ---------------------------------------------------------------- totales */

describe('totales con aportes a la hucha', () => {
  function sample(): AppData {
    let d = createSeed(seed)
    d = add(d, '2026-12-01', 'ingreso', [['Nómina', 50000, 'sueldo']])
    d = add(d, '2026-12-02', 'gasto', [['Mercadona', 2000, 'comida']])
    d = add(d, '2026-12-03', 'ahorro', [['Cuenta ahorro', 3000, 'hucha'], ['Monedas', 500, 'hucha']])
    // Semana 2: solo un aporte (sin ingresos ni gastos).
    d = add(d, '2026-12-09', 'ahorro', [['Sobrante', 1000, 'hucha']])
    return d
  }

  it('no alteran ingresos, gastos ni balance; si suman al ahorro', () => {
    expect(summarize(sample().entries)).toEqual({
      ingresos: 50000,
      gastos: 2000,
      balance: 48000,
      aportes: 4500,
      retiradas: 0,
      ahorro: 52500,
    })
  })

  it('el signo de un aporte es positivo', () => {
    const aporte = sample().entries.find((e) => e.type === 'ahorro')!
    expect(entrySigned(aporte)).toBe(3500)
  })

  it('el ahorro semanal es balance + aportes y llena el tarro', () => {
    const d = sample()
    const weeks = totalsByWeek(d.entries, d.startDate, d.weeks)
    expect(weeks[0]).toMatchObject({ ingresos: 50000, gastos: 2000, balance: 48000, aportes: 3500, ahorro: 51500 })
    // Una semana con solo aportes tiene balance 0 pero ahorro positivo.
    expect(weeks[1]).toMatchObject({ balance: 0, aportes: 1000, ahorro: 1000 })
    const jars = computeJars(weeks, d.goalCents, 2)
    // Meta 300 € / 20 semanas = 15 € por semana: 10 € de aporte llenan 2/3 del tarro.
    expect(jars[1]).toMatchObject({ tone: 'parcial', ahorro: 1000 })
    expect(jars[1].ratio).toBeCloseTo(1000 / 1500)
    expect(jars[2].tone).toBe('vacio')
  })

  it('un aporte compensa un gasto en el tarro sin tocar el balance', () => {
    let d = createSeed(seed)
    d = add(d, '2026-12-02', 'gasto', [['Cena', 1000, 'salidas']])
    d = add(d, '2026-12-02', 'ahorro', [['Cuenta', 2500, 'hucha']])
    const w = totalsByWeek(d.entries, d.startDate, d.weeks)[0]
    expect(w.balance).toBe(-1000)
    expect(w.ahorro).toBe(1500)
    expect(computeJars([w], 1500, 1)[0]).toMatchObject({ tone: 'lleno', ratio: 1 })
  })

  it('la barra de la meta avanza con el ahorro total', () => {
    const p = computeProgress(sample())
    expect(p).toMatchObject({ savedCents: 52500, balanceCents: 48000, aportesCents: 4500, ratio: 1, percent: 175 })
  })

  it('los totales por mes incluyen los aportes aparte', () => {
    const d = sample()
    const m = totalsByMonth(d.entries, d.startDate, d.weeks)[0]
    expect(m).toMatchObject({ balance: 48000, aportes: 4500, ahorro: 52500 })
  })

  it('se pueden filtrar por tipo', () => {
    const d = sample()
    const only = (type: EntryType | null) => filterEntries(d.entries, { ...NO_FILTER, type }, d.startDate, d.weeks)
    expect(only(null)).toHaveLength(4)
    expect(only('ahorro')).toHaveLength(2)
    expect(only('gasto')).toHaveLength(1)
    expect(summarize(only('ahorro'))).toMatchObject({ balance: 0, aportes: 4500 })
  })
})

/* ---------------------------------------------------------------- exportacion */

describe('exportar aportes', () => {
  const d = add(createSeed(seed), '2026-12-03', 'ahorro', [['Cuenta ahorro', 3000, 'hucha']])

  it('CSV: tipo Hucha con importe positivo', () => {
    expect(buildCSV(d)).toContain('2026-12-03;1;Diciembre;Hucha;Cuenta ahorro;Hucha;30,00')
    expect(lineRows(d)[0]).toMatchObject({ tipo: 'Hucha', importeCents: 3000 })
  })

  it('Excel: las 3 hojas incluyen la Hucha y el Resumen su total', () => {
    const [registro, base, resumen] = buildSheets(d)
    const flat = (rows: unknown[][]) => JSON.stringify(rows)
    expect(flat(registro.data)).toContain('"Hucha"')
    expect(flat(base.data)).toContain('"Hucha"')
    const aportes = resumen.data.find(
      (row) => row[0] && typeof row[0] === 'object' && 'value' in row[0] && row[0].value === 'Hucha (neto)',
    )!
    expect(aportes[1]).toMatchObject({ value: 30 })
    const header = resumen.data.find((row) => JSON.stringify(row).includes('"Semana"'))!
    expect(JSON.stringify(header)).toContain('"Hucha"')
  })
})
