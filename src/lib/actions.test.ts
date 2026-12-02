import { describe, expect, it } from 'vitest'
import seed from '../data/default-data.json'
import { addCategory, addEntry, deleteLine, reassignTarget, restoreLine, revertEntry, updateLine } from './actions'
import { createSeed, validate } from './storage'
import type { AppData, Category } from './types'

const NOW = new Date('2026-12-05T12:00:00.000Z')

function sample(): AppData {
  let d = createSeed(seed)
  d = addEntry(
    d,
    {
      date: '2026-12-02',
      type: 'gasto',
      lines: [
        { concept: 'Mercadona', amountCents: 2350, categoryId: 'comida' },
        { concept: 'Cine', amountCents: 900, categoryId: 'ocio' },
      ],
    },
    new Date('2026-12-02T10:00:00.000Z'),
  )
  d = addEntry(d, {
    date: '2026-12-03',
    type: 'ahorro',
    lines: [{ concept: 'Cuenta', amountCents: 1000, categoryId: 'hucha' }],
  })
  return d
}

describe('editar una linea', () => {
  it('cambia concepto, importe y categoria y conserva el id de la linea', () => {
    const d = sample()
    const e = d.entries[0]
    const lineId = e.lines[1].id
    const next = updateLine(
      d,
      e.id,
      lineId,
      { concept: '  Teatro ', amountCents: 1500, categoryId: 'salidas' },
      NOW,
    )
    const edited = next.entries[0]
    expect(edited.lines[1]).toEqual({ id: lineId, concept: 'Teatro', amountCents: 1500, categoryId: 'salidas' })
    expect(edited.lines[0]).toEqual(e.lines[0])
    expect(edited.updatedAt).toBe(NOW.toISOString())
    expect(validate(next).ok).toBe(true)
  })

  it('al guardar recuerda la categoria usada con el concepto', () => {
    const d = sample()
    // Al registrar ya se recordo lo usado, aunque coincidiera con la autodeteccion.
    expect(d.keywordOverrides).toEqual([
      { type: 'gasto', concept: 'mercadona', categoryId: 'comida' },
      { type: 'gasto', concept: 'cine', categoryId: 'ocio' },
    ])
    const e = d.entries[0]
    const next = updateLine(d, e.id, e.lines[0].id, {
      concept: 'Mercadona',
      amountCents: 2350,
      categoryId: 'hogar',
    })
    // La ultima eleccion sustituye a la anterior y queda al final (la mas reciente).
    expect(next.keywordOverrides).toEqual([
      { type: 'gasto', concept: 'cine', categoryId: 'ocio' },
      { type: 'gasto', concept: 'mercadona', categoryId: 'hogar' },
    ])
  })

  it('en un aporte a la hucha la categoria sigue siendo Hucha', () => {
    const d = sample()
    const e = d.entries[1]
    const next = updateLine(d, e.id, e.lines[0].id, {
      concept: 'Ahorro',
      amountCents: 2000,
      categoryId: 'comida',
    })
    expect(next.entries[1].lines[0]).toMatchObject({ concept: 'Ahorro', amountCents: 2000, categoryId: 'hucha' })
    // Los conceptos de la hucha no entran en la memoria de categoria.
    expect(next.keywordOverrides).toBe(d.keywordOverrides)
    expect(validate(next).ok).toBe(true)
  })

  it('en un aporte mantiene Hucha aunque haya otra categoria de ahorro antes', () => {
    const d = sample()
    // Documento en memoria con otra categoria de ahorro delante (validate no lo admitiria).
    const otra: Category = { id: 'otra', name: 'Otra', color: '#123456', kind: 'ahorro', builtin: false }
    const withOther = { ...d, categories: [otra, ...d.categories] }
    const e = withOther.entries[1]
    const next = updateLine(withOther, e.id, e.lines[0].id, {
      concept: 'Cuenta',
      amountCents: 1500,
      categoryId: 'otra',
    })
    expect(next.entries[1].lines[0].categoryId).toBe('hucha')
  })

  it('sin cambios devuelve el mismo objeto', () => {
    const d = sample()
    const e = d.entries[0]
    const l = e.lines[0]
    const same = { concept: ` ${l.concept} `, amountCents: l.amountCents, categoryId: l.categoryId }
    expect(updateLine(d, e.id, l.id, same, NOW)).toBe(d)
    const h = d.entries[1]
    const aporte = { concept: h.lines[0].concept, amountCents: h.lines[0].amountCents, categoryId: 'comida' }
    expect(updateLine(d, h.id, h.lines[0].id, aporte, NOW)).toBe(d)
  })

  it('ids inexistentes: no cambia nada', () => {
    const d = sample()
    const edit = { concept: 'x', amountCents: 1, categoryId: 'comida' }
    expect(updateLine(d, 'nope', 'nope', edit)).toBe(d)
    expect(updateLine(d, d.entries[0].id, 'nope', edit)).toBe(d)
  })
})

describe('borrar una linea', () => {
  it('quita solo esa linea si quedan mas', () => {
    const d = sample()
    const e = d.entries[0]
    const next = deleteLine(d, e.id, e.lines[0].id, NOW)
    expect(next.entries).toHaveLength(2)
    expect(next.entries[0].lines).toEqual([e.lines[1]])
    expect(next.entries[0].updatedAt).toBe(NOW.toISOString())
  })

  it('al borrar la ultima linea se borra el movimiento', () => {
    const d = sample()
    const e = d.entries[0]
    const once = deleteLine(d, e.id, e.lines[0].id)
    const twice = deleteLine(once, e.id, e.lines[1].id)
    expect(twice.entries.some((x) => x.id === e.id)).toBe(false)
    expect(twice.entries).toHaveLength(1)
    expect(validate(twice).ok).toBe(true)
  })

  it('deshacer deja el movimiento como estaba (exista o no)', () => {
    const d = sample()
    const e = d.entries[0]
    const partial = deleteLine(d, e.id, e.lines[0].id)
    expect(revertEntry(partial, e).entries.find((x) => x.id === e.id)).toEqual(e)
    const gone = deleteLine(partial, e.id, e.lines[1].id)
    expect(revertEntry(gone, e).entries.find((x) => x.id === e.id)).toEqual(e)
  })

  it('ids inexistentes: no cambia nada', () => {
    const d = sample()
    expect(deleteLine(d, d.entries[0].id, 'nope')).toBe(d)
  })
})

describe('deshacer el borrado de una linea', () => {
  it('reinserta solo esa linea en su posicion y conserva una edicion intermedia', () => {
    let d = createSeed(seed)
    d = addEntry(d, {
      date: '2026-12-02',
      type: 'gasto',
      lines: [
        { concept: 'Pan', amountCents: 150, categoryId: 'comida' },
        { concept: 'Cine', amountCents: 900, categoryId: 'ocio' },
        { concept: 'Leche', amountCents: 120, categoryId: 'comida' },
      ],
    })
    const e = d.entries[0]
    const removed = e.lines[1]
    const deleted = deleteLine(d, e.id, removed.id)
    // Entre borrar y deshacer se edita otra linea del mismo movimiento.
    const edited = updateLine(deleted, e.id, e.lines[2].id, {
      concept: 'Leche entera',
      amountCents: 135,
      categoryId: 'comida',
    })
    const back = restoreLine(edited, e.id, removed, 1, NOW)
    const lines = back.entries[0].lines
    expect(lines.map((l) => l.id)).toEqual(e.lines.map((l) => l.id))
    expect(lines[1]).toEqual(removed)
    expect(lines[2]).toMatchObject({ concept: 'Leche entera', amountCents: 135 })
    expect(back.entries[0].updatedAt).toBe(NOW.toISOString())
    expect(validate(back).ok).toBe(true)
    // Repetirlo no duplica la linea; si el movimiento ya no existe no hace nada.
    expect(restoreLine(back, e.id, removed, 1)).toBe(back)
    expect(restoreLine({ ...edited, entries: [] }, e.id, removed, 1).entries).toEqual([])
  })

  it('si su categoria ya no existe, pasa a la de reserva', () => {
    const d = sample()
    const e = d.entries[0]
    const removed = { ...e.lines[1], categoryId: 'borrada' }
    const deleted = deleteLine(d, e.id, e.lines[1].id)
    const back = restoreLine(deleted, e.id, removed, 5)
    expect(back.entries[0].lines[1]).toMatchObject({ id: removed.id, categoryId: 'otros' })
    expect(validate(back).ok).toBe(true)
  })
})

describe('reassignTarget', () => {
  it('ignora la categoria de reserva si no es del mismo tipo', () => {
    const d = createSeed(seed)
    // Documento en memoria donde el id de reserva de ingresos lo ocupa un gasto.
    const fake = {
      ...d,
      categories: d.categories.map((c): Category => (c.id === 'extra' ? { ...c, kind: 'gasto' } : c)),
    }
    const { data, id } = addCategory(fake, { name: 'Bonus', color: '#123456', kind: 'ingreso' })
    const nueva = data.categories.find((c) => c.id === id)!
    const target = reassignTarget(data, nueva)
    expect(target?.kind).toBe('ingreso')
  })
})
