import { describe, expect, it } from 'vitest'
import {
  clampToRange,
  currentWeek,
  daysOfWeek,
  lastDay,
  monthsInRange,
  suggestDayForWeek,
  weekOf,
  weekRange,
} from './dates'

const START = '2026-12-01'
const WEEKS = 20

describe('semanas', () => {
  it('el reto va del 1 de diciembre al 19 de abril', () => {
    expect(lastDay(START, WEEKS)).toBe('2027-04-19')
  })

  it('la semana 1 es del 1 al 7 de diciembre', () => {
    expect(weekRange(1, START)).toEqual({ start: '2026-12-01', end: '2026-12-07' })
    expect(weekOf('2026-12-07', START, WEEKS)).toBe(1)
    expect(weekOf('2026-12-08', START, WEEKS)).toBe(2)
  })

  it('la semana 20 termina el 19 de abril', () => {
    expect(weekRange(20, START)).toEqual({ start: '2027-04-13', end: '2027-04-19' })
    expect(weekOf('2027-04-19', START, WEEKS)).toBe(20)
    expect(weekOf('2027-04-20', START, WEEKS)).toBeNull()
    expect(weekOf('2026-11-30', START, WEEKS)).toBeNull()
  })

  it('cruza el cambio de hora sin desfases', () => {
    expect(weekOf('2027-03-28', START, WEEKS)).toBe(17)
    expect(daysOfWeek(17, START)).toHaveLength(7)
  })

  it('semana actual con hoy dentro y fuera del rango', () => {
    expect(currentWeek(START, WEEKS, '2026-12-01')).toBe(1)
    expect(currentWeek(START, WEEKS, '2027-01-13')).toBe(7)
    expect(currentWeek(START, WEEKS, '2026-06-01')).toBe(1)
    expect(currentWeek(START, WEEKS, '2028-01-01')).toBe(20)
    expect(clampToRange('2030-01-01', START, WEEKS)).toBe('2027-04-19')
  })
})

describe('coherencia semana/dia', () => {
  it('mantiene el dia si ya pertenece a la semana', () => {
    expect(suggestDayForWeek(1, '2026-12-03', START, WEEKS, '2026-12-01')).toBe('2026-12-03')
  })

  it('usa hoy si cae en la semana elegida', () => {
    expect(suggestDayForWeek(2, '2026-12-03', START, WEEKS, '2026-12-10')).toBe('2026-12-10')
  })

  it('si no, conserva el mismo dia de la semana', () => {
    // 3 dic es el 3er dia de la semana 1 -> 3er dia de la semana 5 = 31 dic
    expect(suggestDayForWeek(5, '2026-12-03', START, WEEKS, '2026-12-01')).toBe('2026-12-31')
  })
})

describe('meses', () => {
  it('cubre de diciembre a abril', () => {
    const months = monthsInRange(START, WEEKS)
    expect(months.map((m) => m.label)).toEqual(['Diciembre', 'Enero', 'Febrero', 'Marzo', 'Abril'])
    expect(months[0].days).toHaveLength(31)
    expect(months[4].days).toHaveLength(19)
    expect(months.reduce((n, m) => n + m.days.length, 0)).toBe(140)
  })
})
