import { describe, expect, it } from 'vitest'
import seed from '../data/default-data.json'
import { detectCategory, learnOverrides, normalizeConcept } from './categorize'
import type { Category } from './types'

const categories = seed.categories as Category[]
const ctx = { categories, overrides: {} }
const gasto = (c: string) => detectCategory(c, 'gasto', ctx).categoryId
const ingreso = (c: string) => detectCategory(c, 'ingreso', ctx).categoryId

describe('normalizeConcept', () => {
  it('quita tildes, mayusculas y signos', () => {
    expect(normalizeConcept('  Nómina  Diciembre!! ')).toBe('nomina diciembre')
    expect(normalizeConcept('Cañas')).toBe('canas')
  })
})

describe('detectCategory', () => {
  it('detecta los ejemplos del enunciado', () => {
    expect(gasto('Mercadona')).toBe('comida')
    expect(gasto('super del barrio')).toBe('comida')
    expect(gasto('supermercado')).toBe('comida')
    expect(gasto('Cine')).toBe('ocio')
    expect(gasto('Netflix')).toBe('ocio')
    expect(gasto('Cena con Lucía')).toBe('salidas')
    expect(gasto('bar')).toBe('salidas')
    expect(gasto('ZARA')).toBe('compras')
    expect(gasto('pedido amazon')).toBe('compras')
    expect(gasto('Gasolina')).toBe('transporte')
    expect(gasto('bus')).toBe('transporte')
    expect(ingreso('Nómina')).toBe('sueldo')
    expect(ingreso('Bizum de Marta')).toBe('extra')
  })

  it('las claves cortas exigen palabra completa', () => {
    expect(gasto('barato')).toBe('otros')
    expect(gasto('gas natural')).toBe('hogar')
    expect(gasto('gasolinera')).toBe('transporte')
  })

  it('gana la coincidencia mas larga', () => {
    expect(gasto('burger king')).toBe('salidas')
  })

  it('usa la reserva si no reconoce nada', () => {
    expect(gasto('xyz')).toBe('otros')
    expect(ingreso('xyz')).toBe('extra')
    expect(gasto('')).toBe('otros')
  })

  it('detecta categorias propias por su nombre', () => {
    const own: Category = { id: 'masc', name: 'Mascotas', color: '#ffffff', kind: 'gasto', builtin: false }
    expect(detectCategory('pienso mascotas', 'gasto', { categories: [...categories, own], overrides: {} }).categoryId).toBe('masc')
  })

  it('las correcciones aprendidas tienen prioridad', () => {
    const overrides = learnOverrides({}, [{ concept: 'Mercadona', categoryId: 'hogar' }], 'gasto', categories)
    expect(overrides).toEqual({ mercadona: 'hogar' })
    expect(detectCategory('mercadona', 'gasto', { categories, overrides }).categoryId).toBe('hogar')
    // Una correccion de gasto no se aplica a un ingreso
    expect(detectCategory('mercadona', 'ingreso', { categories, overrides }).categoryId).toBe('extra')
  })

  it('no guarda correcciones que coinciden con lo detectado', () => {
    const overrides = learnOverrides({ cine: 'hogar' }, [{ concept: 'cine', categoryId: 'ocio' }], 'gasto', categories)
    expect(overrides).toEqual({})
  })
})

describe('normalizeConcept: apostrofos', () => {
  it('quita apostrofos sin dejar hueco', () => {
    expect(normalizeConcept("McDonald's")).toBe('mcdonalds')
    expect(normalizeConcept('McDonald’s')).toBe('mcdonalds')
    expect(normalizeConcept('McDonald`s')).toBe('mcdonalds')
    expect(normalizeConcept('McDonald´s')).toBe('mcdonalds')
    expect(gasto("McDonald's")).toBe('salidas')
  })
})

describe('detectCategory: palabra completa por defecto', () => {
  it('no captura palabras que solo empiezan igual', () => {
    expect(gasto('aguacate')).toBe('comida')
    expect(gasto('aguacates')).toBe('comida')
    expect(gasto('Superdry')).toBe('compras')
    expect(gasto('trenza')).toBe('otros')
    expect(gasto('cafetera')).toBe('otros')
  })

  it('las claves marcadas como prefijo cubren plurales y derivados', () => {
    expect(gasto('libros')).toBe('ocio')
    expect(gasto('camisetas')).toBe('compras')
    expect(gasto('vuelos a Roma')).toBe('transporte')
    expect(ingreso('Nóminas atrasadas')).toBe('sueldo')
    expect(ingreso('devoluciones hacienda')).toBe('extra')
  })

  it('las claves de varias palabras siguen funcionando', () => {
    expect(gasto('pull and bear')).toBe('compras')
    expect(gasto('abono transporte')).toBe('transporte')
  })
})

describe('detectCategory: empates', () => {
  it('a igual longitud gana el nombre de una categoria propia', () => {
    // "cafe" (4 letras) es palabra clave de salidas; la categoria propia "Café" debe ganar.
    const own: Category = { id: 'mi-cafe', name: 'Café', color: '#ffffff', kind: 'gasto', builtin: false }
    const r = detectCategory('cafe', 'gasto', { categories: [...categories, own], overrides: {} })
    expect(r).toEqual({ categoryId: 'mi-cafe', source: 'name' })
  })

  it('una palabra clave mas larga sigue ganando al nombre', () => {
    const own: Category = { id: 'mi-bar', name: 'Bar', color: '#ffffff', kind: 'gasto', builtin: false }
    expect(detectCategory('burger king', 'gasto', { categories: [...categories, own], overrides: {} }).categoryId).toBe(
      'salidas',
    )
  })
})

describe('detectCategory: correcciones', () => {
  it('solo usa propiedades propias de keywordOverrides', () => {
    // "constructor" existe en Object.prototype: no debe leerse como correccion.
    expect(detectCategory('constructor', 'gasto', ctx)).toEqual({ categoryId: 'otros', source: 'fallback' })
    // Pero si es una correccion propia, si se aplica.
    const overrides = JSON.parse('{"constructor": "hogar"}') as Record<string, string>
    expect(detectCategory('Constructor', 'gasto', { categories, overrides }).categoryId).toBe('hogar')
  })
})
