import { describe, expect, it } from 'vitest'
import seed from '../data/default-data.json'
import { MAX_CENTS, parseAmount } from './money'
import {
  backupCorrupt,
  backupFileName,
  createSeed,
  CURRENT_VERSION,
  LIMITS,
  load,
  migrate,
  parseDocument,
  save,
  serialize,
  STORAGE_KEY,
  validate,
} from './storage'
import type { AppData, Entry } from './types'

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

describe('almacenamiento', () => {
  it('sin datos siembra con default-data.json', () => {
    const r = load(new MemoryStorage(), seed)
    expect(r.status).toBe('ok')
    if (r.status === 'ok') {
      expect(r.seeded).toBe(true)
      expect(r.data.goalCents).toBe(30000)
      expect(r.data.categories).toHaveLength(12)
      expect(r.data.version).toBe(3)
    }
  })

  it('guarda y vuelve a leer el mismo documento', () => {
    const s = new MemoryStorage()
    const data = createSeed(seed)
    expect(save(s, { ...data, goalCents: 12345 })).toEqual({ ok: true })
    const r = load(s, seed)
    expect(r.status === 'ok' && r.data.goalCents).toBe(12345)
  })

  it('JSON corrupto: lo informa y NO lo sobrescribe', () => {
    const s = new MemoryStorage()
    s.setItem(STORAGE_KEY, '{ esto no es json')
    const r = load(s, seed)
    expect(r.status).toBe('corrupt')
    expect(s.getItem(STORAGE_KEY)).toBe('{ esto no es json')
  })

  it('rechaza documentos con estructura invalida', () => {
    const bad = { ...createSeed(seed), entries: [{ id: 'x', date: '2030-01-01', type: 'gasto', lines: [] }] }
    const r = parseDocument(JSON.stringify(bad))
    expect(r.ok).toBe(false)
  })

  it('rechaza versiones futuras con un error distinguible', () => {
    const r = parseDocument(JSON.stringify({ ...createSeed(seed), version: 99 }))
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.kind).toBe('newer-version')
    expect(migrate({ version: 99 })).toMatchObject({ ok: false, kind: 'newer-version' })
  })

  it('load distingue datos de una version mas nueva de datos danados', () => {
    const s = new MemoryStorage()
    s.setItem(STORAGE_KEY, JSON.stringify({ ...createSeed(seed), version: CURRENT_VERSION + 1 }))
    const r = load(s, seed)
    expect(r).toMatchObject({ status: 'corrupt', kind: 'newer-version' })
    s.setItem(STORAGE_KEY, '{ esto no es json')
    expect(load(s, seed)).toMatchObject({ status: 'corrupt', kind: 'invalid' })
    s.setItem(STORAGE_KEY, JSON.stringify({ ...createSeed(seed), goalCents: -1 }))
    expect(load(s, seed)).toMatchObject({ status: 'corrupt', kind: 'invalid' })
  })

  it('no escribe datos que no validan', () => {
    const s = new MemoryStorage()
    const r = save(s, { ...createSeed(seed), goalCents: -5 })
    expect(r.ok).toBe(false)
    expect(s.getItem(STORAGE_KEY)).toBeNull()
  })

  it('exportar e importar JSON es idempotente', () => {
    const data = createSeed(seed)
    const r = parseDocument(serialize(data, true))
    expect(r.ok && r.data).toEqual(data)
  })
})

describe('parseAmount', () => {
  it('entiende formatos habituales', () => {
    expect(parseAmount('12,5')).toBe(1250)
    expect(parseAmount('12.50')).toBe(1250)
    expect(parseAmount('1.234,56')).toBe(123456)
    expect(parseAmount('1,234.56')).toBe(123456)
    expect(parseAmount('1.000')).toBe(100000)
    expect(parseAmount('7 €')).toBe(700)
    expect(parseAmount('')).toBeNull()
    expect(parseAmount('abc')).toBeNull()
    expect(parseAmount('1,2,3')).toBeNull()
  })
})

describe('parseAmount: ambiguedades', () => {
  it('rechaza mas de 2 decimales', () => {
    expect(parseAmount('0.500')).toBeNull()
    expect(parseAmount('1,234')).toBeNull()
    expect(parseAmount('12,345')).toBeNull()
    expect(parseAmount('1.234,567')).toBeNull()
  })

  it('solo acepta el punto como miles con el patron inequivoco', () => {
    expect(parseAmount('1.234')).toBe(123400)
    expect(parseAmount('12.345.678')).toBe(1234567800)
    expect(parseAmount('0.50')).toBe(50)
    expect(parseAmount('01.234')).toBeNull()
  })

  it('acepta 1 o 2 decimales con coma o punto', () => {
    expect(parseAmount('12,5')).toBe(1250)
    expect(parseAmount('12,50')).toBe(1250)
    expect(parseAmount('0,05')).toBe(5)
  })

  it('MAX_CENTS es el tope de la validacion', () => {
    const data = createSeed(seed)
    expect(validate({ ...data, goalCents: MAX_CENTS }).ok).toBe(true)
    expect(validate({ ...data, goalCents: MAX_CENTS + 1 }).ok).toBe(false)
  })
})

describe('backupCorrupt', () => {
  it('devuelve null en vez de lanzar si no cabe', () => {
    const full = new MemoryStorage()
    full.setItem = () => {
      throw new DOMException('lleno', 'QuotaExceededError')
    }
    expect(backupCorrupt(full, 'x')).toBeNull()
    expect(backupCorrupt(new MemoryStorage(), 'x')).toMatch(/^hucha-semanas:corrupt-backup:/)
  })

  it('el nombre de archivo usa la fecha local', () => {
    // 1 de enero a las 00:30 hora local: en UTC aun podria ser 31 de diciembre.
    expect(backupFileName(new Date(2027, 0, 1, 0, 30))).toBe('hucha-semanas-2027-01-01.json')
  })
})

function entry(i: number, extra: Partial<Entry> = {}): Entry {
  return {
    id: `e${i}`,
    date: '2026-12-02',
    type: 'gasto',
    lines: [{ id: `l${i}`, concept: 'Pan', amountCents: 100, categoryId: 'comida' }],
    createdAt: '2026-12-02T10:00:00.000Z',
    updatedAt: '2026-12-02T10:00:00.000Z',
    ...extra,
  }
}

function withEntries(entries: unknown[]): AppData {
  return { ...createSeed(seed), entries } as AppData
}

describe('validate: limites y reconstruccion', () => {
  it('rechaza mas de 50 000 movimientos', () => {
    const many = Array.from({ length: LIMITS.entries + 1 }, (_, i) => entry(i))
    const r = validate(withEntries(many))
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.errors[0]).toMatch(/demasiados movimientos/)
  })

  it('rechaza mas de 200 categorias', () => {
    const data = createSeed(seed)
    const extra = Array.from({ length: LIMITS.categories }, (_, i) => ({
      id: `c${i}`,
      name: `Cat ${i}`,
      color: '#ffffff',
      kind: 'gasto',
      builtin: false,
    }))
    expect(validate({ ...data, categories: [...data.categories, ...extra] }).ok).toBe(false)
  })

  it('rechaza mas de 50 lineas por movimiento', () => {
    const lines = Array.from({ length: LIMITS.linesPerEntry + 1 }, (_, i) => ({
      id: `x${i}`,
      concept: 'a',
      amountCents: 1,
      categoryId: 'comida',
    }))
    expect(validate(withEntries([entry(1, { lines })])).ok).toBe(false)
    expect(validate(withEntries([entry(1, { lines: lines.slice(0, LIMITS.linesPerEntry) })])).ok).toBe(true)
  })

  it('rechaza conceptos y nombres de mas de 200 caracteres', () => {
    const long = 'a'.repeat(LIMITS.text + 1)
    const lines = [{ id: 'l1', concept: long, amountCents: 100, categoryId: 'comida' }]
    expect(validate(withEntries([entry(1, { lines })])).ok).toBe(false)
    const data = createSeed(seed)
    const categories = data.categories.map((c, i) => (i === 0 ? { ...c, name: long } : c))
    expect(validate({ ...data, categories }).ok).toBe(false)
  })

  it('valida createdAt/updatedAt como fechas', () => {
    expect(validate(withEntries([entry(1, { createdAt: 'ayer' })])).ok).toBe(false)
    expect(validate(withEntries([entry(1, { updatedAt: '' })])).ok).toBe(false)
    expect(validate(withEntries([entry(1)])).ok).toBe(true)
  })

  it('detecta ids repetidos de movimientos, lineas y categorias', () => {
    expect(validate(withEntries([entry(1), entry(1)])).ok).toBe(false)
    const dupLine = entry(2, { lines: entry(1).lines })
    expect(validate(withEntries([entry(1), dupLine])).ok).toBe(false)
    const data = createSeed(seed)
    expect(validate({ ...data, categories: [...data.categories, data.categories[0]] }).ok).toBe(false)
  })

  it('reconstruye el documento solo con campos conocidos', () => {
    const doc = JSON.parse(
      JSON.stringify({
        ...withEntries([{ ...entry(1), extra: 'x', lines: [{ ...entry(1).lines[0], html: '<b>' }] }]),
        hack: true,
        categories: createSeed(seed).categories.map((c) => ({ ...c, evil: 1 })),
      }),
    )
    const r = validate(doc)
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(Object.keys(r.data).sort()).toEqual([
      'categories',
      'entries',
      'goalCents',
      'keywordOverrides',
      'startDate',
      'version',
      'weeks',
    ])
    expect(Object.keys(r.data.entries[0]).sort()).toEqual(['createdAt', 'date', 'id', 'lines', 'type', 'updatedAt'])
    expect(Object.keys(r.data.entries[0].lines[0]).sort()).toEqual(['amountCents', 'categoryId', 'concept', 'id'])
    expect(Object.keys(r.data.categories[0]).sort()).toEqual(['builtin', 'color', 'id', 'kind', 'name'])
  })

  it('una correccion v2 "__proto__" migra como dato sin contaminar prototipos', () => {
    const text = serialize({ ...createSeed(seed), version: 2 }).replace(
      '"keywordOverrides":[]',
      '"keywordOverrides":{"__proto__":"hogar"}',
    )
    const r = parseDocument(text)
    expect(r.ok).toBe(true)
    if (!r.ok) return
    expect(r.data.keywordOverrides).toEqual([{ type: 'gasto', concept: '__proto__', categoryId: 'hogar' }])
    expect(Object.getPrototypeOf(r.data.keywordOverrides[0])).toBe(Object.prototype)
    expect(({} as Record<string, unknown>).hogar).toBeUndefined()
  })

  it('valida la memoria: tipo, concepto y categoria del mismo tipo', () => {
    const data = createSeed(seed)
    const withMemory = (keywordOverrides: unknown) => validate({ ...data, keywordOverrides })
    expect(withMemory([{ type: 'gasto', concept: 'pan', categoryId: 'comida' }]).ok).toBe(true)
    expect(withMemory({ pan: 'comida' }).ok).toBe(false)
    expect(withMemory([{ type: 'ahorro', concept: 'pan', categoryId: 'hucha' }]).ok).toBe(false)
    expect(withMemory([{ type: 'ingreso', concept: 'pan', categoryId: 'comida' }]).ok).toBe(false)
    expect(withMemory([{ type: 'gasto', concept: '', categoryId: 'comida' }]).ok).toBe(false)
    expect(withMemory([{ type: 'gasto', concept: 'pan', categoryId: 'nope' }]).ok).toBe(false)
    expect(withMemory([{ type: 'gasto', concept: 'a'.repeat(LIMITS.text + 1), categoryId: 'comida' }]).ok).toBe(false)
    // Mismo tipo + concepto repetido: cuenta el ultimo uso, sin duplicar.
    const r = withMemory([
      { type: 'gasto', concept: 'pan', categoryId: 'comida' },
      { type: 'ingreso', concept: 'pan', categoryId: 'extra' },
      { type: 'gasto', concept: 'pan', categoryId: 'hogar' },
    ])
    expect(r.ok && r.data.keywordOverrides).toEqual([
      { type: 'ingreso', concept: 'pan', categoryId: 'extra' },
      { type: 'gasto', concept: 'pan', categoryId: 'hogar' },
    ])
  })
})
