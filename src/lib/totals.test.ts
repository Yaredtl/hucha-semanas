import { describe, expect, it } from 'vitest'
import seed from '../data/default-data.json'
import { addEntry, deleteCategory, deleteEntry, restoreEntry, setGoal } from './actions'
import { createSeed } from './storage'
import { buildCSV, buildSheets, csvText } from './export'
import {
  computeJars,
  computeProgress,
  filterEntries,
  summarize,
  totalsByCategory,
  totalsByMonth,
  totalsByWeek,
} from './totals'
import type { AppData } from './types'

function sample(): AppData {
  let d = createSeed(seed)
  const add = (date: string, type: 'gasto' | 'ingreso', lines: [string, number, string][]) => {
    d = addEntry(d, {
      date,
      type,
      lines: lines.map(([concept, amountCents, categoryId]) => ({ concept, amountCents, categoryId })),
      corrections: [],
    })
  }
  add('2026-12-01', 'ingreso', [['Nómina', 50000, 'sueldo']])
  add('2026-12-02', 'gasto', [['Mercadona', 2350, 'comida'], ['Pan', 150, 'comida'], ['Cine', 900, 'ocio']])
  add('2026-12-09', 'gasto', [['Cena', 3000, 'salidas']])
  add('2027-01-05', 'gasto', [['Bus', 150, 'transporte']])
  return d
}

describe('totales', () => {
  it('resume ingresos, gastos y balance', () => {
    expect(summarize(sample().entries)).toEqual({ ingresos: 50000, gastos: 6550, balance: 43450, aportes: 0, ahorro: 43450 })
  })

  it('agrupa por categoria sumando lineas', () => {
    const rows = totalsByCategory(sample().entries, sample().categories, 'gasto')
    expect(rows[0]).toMatchObject({ totalCents: 3000, lines: 1 })
    const comida = rows.find((r) => r.category.id === 'comida')!
    expect(comida).toMatchObject({ totalCents: 2500, lines: 2 })
  })

  it('totales por semana y mes', () => {
    const d = sample()
    const weeks = totalsByWeek(d.entries, d.startDate, d.weeks)
    expect(weeks).toHaveLength(20)
    expect(weeks[0]).toMatchObject({ ingresos: 50000, gastos: 3400, balance: 46600 })
    expect(weeks[1].balance).toBe(-3000)
    const months = totalsByMonth(d.entries, d.startDate, d.weeks)
    expect(months[0].balance).toBe(43600)
    expect(months[1].gastos).toBe(150)
  })

  it('filtros combinables', () => {
    const d = sample()
    const f = (week: number | null, month: string | null, day: string | null) =>
      filterEntries(d.entries, { week, month, day, type: null }, d.startDate, d.weeks).length
    expect(f(null, null, null)).toBe(4)
    expect(f(1, null, null)).toBe(2)
    expect(f(null, '2026-12', null)).toBe(3)
    expect(f(1, '2027-01', null)).toBe(0)
    expect(f(null, null, '2026-12-02')).toBe(1)
  })

  it('tarros y progreso se recalculan con la meta', () => {
    let d = sample()
    const weeks = totalsByWeek(d.entries, d.startDate, d.weeks)
    const jars = computeJars(weeks, d.goalCents, 3)
    expect(jars[0]).toMatchObject({ tone: 'lleno', ratio: 1 })
    expect(jars[1]).toMatchObject({ tone: 'negativo' })
    expect(jars[5]).toMatchObject({ tone: 'negativo', ahorro: -150 })
    expect(jars[6]).toMatchObject({ tone: 'vacio', ratio: 0 })
    expect(computeProgress(d).ratio).toBe(1)
    d = setGoal(d, 100000)
    expect(computeProgress(d).percent).toBe(43)
  })
})

describe('categorias', () => {
  it('al borrar una categoria sus lineas pasan a la de reserva', () => {
    const d = deleteCategory(sample(), 'ocio')
    expect(d.categories.some((c) => c.id === 'ocio')).toBe(false)
    const cine = d.entries.flatMap((e) => e.lines).find((l) => l.concept === 'Cine')!
    expect(cine.categoryId).toBe('otros')
  })

  it('no deja borrar la categoria de reserva', () => {
    const d = sample()
    expect(deleteCategory(d, 'otros')).toBe(d)
  })
})

describe('exportar', () => {
  it('CSV con separador ; y coma decimal', () => {
    const csv = buildCSV(sample())
    expect(csv.startsWith('﻿Fecha;Semana;')).toBe(true)
    expect(csv).toContain('2026-12-02;1;Diciembre;Gasto;Mercadona;Comida;-23,50')
  })

  it('Excel con 3 hojas', () => {
    const sheets = buildSheets(sample())
    expect(sheets.map((s) => s.sheet)).toEqual(['Registro', 'Base de datos', 'Resumen'])
    expect(sheets[0].data).toHaveLength(5)
    expect(sheets[1].data).toHaveLength(7)
  })
})

describe('CSV: inyeccion de formulas', () => {
  it('neutraliza concepto y categoria que empiezan por = + - @ tab o CR', () => {
    expect(csvText('=HYPERLINK("x")')).toBe(`'=HYPERLINK("x")`)
    expect(csvText('+34 600')).toBe(`'+34 600`)
    expect(csvText('-gasto')).toBe(`'-gasto`)
    expect(csvText('@SUM(A1)')).toBe(`'@SUM(A1)`)
    expect(csvText('\tx')).toBe(`'\tx`)
    expect(csvText('\rx')).toBe(`'\rx`)
    expect(csvText('Mercadona')).toBe('Mercadona')
  })

  it('no toca la columna de importe', () => {
    let d = createSeed(seed)
    d = addEntry(d, {
      date: '2026-12-03',
      type: 'gasto',
      lines: [{ concept: '=1+1', amountCents: 500, categoryId: 'comida' }],
      corrections: [],
    })
    // Concepto neutralizado; el importe negativo sigue siendo un numero.
    expect(buildCSV(d)).toContain(`;'=1+1;Comida;-5,00`)
  })
})

describe('tarros: reto terminado', () => {
  it('la semana 20 queda "corto" si hoy es posterior al final', () => {
    let d = createSeed(seed)
    d = addEntry(d, {
      date: '2027-04-15',
      type: 'ingreso',
      lines: [{ concept: 'Bizum', amountCents: 100, categoryId: 'extra' }],
      corrections: [],
    })
    const weeks = totalsByWeek(d.entries, d.startDate, d.weeks)
    expect(computeJars(weeks, d.goalCents, 20, '2027-04-19')[19].tone).toBe('parcial')
    expect(computeJars(weeks, d.goalCents, 20, '2027-04-20')[19].tone).toBe('corto')
    expect(computeJars(weeks, d.goalCents, 20)[19].tone).toBe('parcial')
  })
})

describe('deshacer borrado', () => {
  it('reasigna las lineas cuya categoria ya no existe', () => {
    const d = sample()
    const cine = d.entries.find((e) => e.lines.some((l) => l.categoryId === 'ocio'))!
    const without = deleteCategory(deleteEntry(d, cine.id), 'ocio')
    const back = restoreEntry(without, cine).entries.find((e) => e.id === cine.id)!
    expect(back.lines.map((l) => l.categoryId)).toEqual(['comida', 'comida', 'otros'])
  })

  it('no duplica si el movimiento ya esta', () => {
    const d = sample()
    expect(restoreEntry(d, d.entries[0])).toBe(d)
  })
})
