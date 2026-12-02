import type { SheetData, Cell } from 'write-excel-file/browser'
import { longDayLabel, monthName, monthKey, rangeLabel, todayISO, weekOf } from './dates'
import { csvNumber } from './money'
import { backupFileName, serialize } from './storage'
import {
  computeProgress,
  entrySigned,
  sortEntries,
  summarize,
  totalsByCategory,
  totalsByMonth,
  totalsByWeek,
} from './totals'
import type { AppData, EntryType } from './types'

/* ---------------------------------------------------------------- filas puras */

export const TYPE_LABEL: Record<EntryType, string> = { gasto: 'Gasto', ingreso: 'Ingreso', ahorro: 'Hucha' }

export interface LineRow {
  fecha: string
  semana: number
  mes: string
  tipo: string
  concepto: string
  categoria: string
  importeCents: number
}

/**
 * Una fila por linea de importe, en orden cronologico. Importe con signo:
 * gasto negativo, ingreso positivo, hucha positiva al meter y negativa al sacar.
 */
export function lineRows(data: AppData): LineRow[] {
  const cats = new Map(data.categories.map((c) => [c.id, c.name]))
  return sortEntries(data.entries)
    .reverse()
    .flatMap((e) =>
      e.lines.map((l) => ({
        fecha: e.date,
        semana: weekOf(e.date, data.startDate, data.weeks) ?? 0,
        mes: monthName(monthKey(e.date)),
        tipo: TYPE_LABEL[e.type],
        concepto: l.concept,
        categoria: cats.get(l.categoryId) ?? '',
        importeCents: e.type === 'gasto' ? -l.amountCents : l.amountCents,
      })),
    )
}

function csvCell(value: string): string {
  return /[;"\n\r]/.test(value) ? `"${value.replace(/"/g, '""')}"` : value
}

/**
 * Evita la inyeccion de formulas al abrir el CSV con Excel/LibreOffice/Sheets:
 * un texto que empieza por = + - @ tabulador o retorno se neutraliza con un apostrofo.
 * Solo se aplica a texto libre (concepto, categoria), nunca al importe.
 */
export function csvText(value: string): string {
  return /^[=+\-@\t\r]/.test(value) ? `'${value}` : value
}

/**
 * CSV pensado para abrir con Excel en espanol: separador ";", coma decimal
 * y BOM para que respete las tildes.
 */
export function buildCSV(data: AppData): string {
  const header = ['Fecha', 'Semana', 'Mes', 'Tipo', 'Concepto', 'Categoría', 'Importe (€)']
  const rows = lineRows(data).map((r) =>
    [r.fecha, String(r.semana), r.mes, r.tipo, csvText(r.concepto), csvText(r.categoria), csvNumber(r.importeCents)]
      .map(csvCell)
      .join(';'),
  )
  return '﻿' + [header.join(';'), ...rows].join('\r\n') + '\r\n'
}

/* ---------------------------------------------------------------- Excel */

const EUR_FORMAT = '#,##0.00 "€"'
const PCT_FORMAT = '0%'

const h = (value: string): Cell => ({ value, fontWeight: 'bold', backgroundColor: '#F2C14E' })
const title = (value: string): Cell => ({ value, fontWeight: 'bold', fontSize: 13 })
const eur = (cents: number): Cell => ({ value: cents / 100, type: Number, format: EUR_FORMAT })
const text = (value: string): Cell => ({ value, type: String })
const num = (value: number): Cell => ({ value, type: Number })

export interface SheetSpec {
  sheet: string
  data: SheetData
  columns: { width: number }[]
}

/** Construye las 3 hojas: Registro, Base de datos y Resumen. */
export function buildSheets(data: AppData): SheetSpec[] {
  const cats = new Map(data.categories.map((c) => [c.id, c.name]))
  const chrono = sortEntries(data.entries).reverse()

  // Registro: un movimiento por fila, tal y como se guardo.
  const registro: SheetData = [
    [h('Fecha'), h('Día'), h('Semana'), h('Tipo'), h('Líneas'), h('Conceptos'), h('Categorías'), h('Total')],
    ...chrono.map((e) => [
      text(e.date),
      text(longDayLabel(e.date)),
      num(weekOf(e.date, data.startDate, data.weeks) ?? 0),
      text(TYPE_LABEL[e.type]),
      num(e.lines.length),
      text(e.lines.map((l) => l.concept || '(sin concepto)').join(', ')),
      text([...new Set(e.lines.map((l) => cats.get(l.categoryId) ?? ''))].join(', ')),
      eur(entrySigned(e)),
    ]),
  ]

  // Base de datos: una linea de importe por fila (formato tabla, facil de filtrar).
  const base: SheetData = [
    [h('Fecha'), h('Semana'), h('Mes'), h('Tipo'), h('Concepto'), h('Categoría'), h('Importe')],
    ...lineRows(data).map((r) => [
      text(r.fecha),
      num(r.semana),
      text(r.mes),
      text(r.tipo),
      text(r.concepto),
      text(r.categoria),
      eur(r.importeCents),
    ]),
  ]

  // Resumen
  // Resumen. Las filas se rellenan hasta 6 columnas (las tablas de periodo son las mas anchas).
  const progress = computeProgress(data)
  const all = summarize(data.entries)
  const COLS = 6
  const row = (...cells: Cell[]): Cell[] => [...cells, ...Array<Cell>(COLS - cells.length).fill(null)]
  const blank = row()
  const resumen: SheetData = [
    row(title('Meta de ahorro')),
    row(text('Meta'), eur(data.goalCents)),
    row(text('Ingresos'), eur(all.ingresos)),
    row(text('Gastos'), eur(all.gastos)),
    row(text('Balance (ingresos − gastos)'), eur(all.balance)),
    row(text('Metido en la hucha'), eur(all.aportes + all.retiradas)),
    row(text('Sacado de la hucha'), eur(-all.retiradas)),
    row(text('Hucha (neto)'), eur(all.aportes)),
    row(text('Ahorro total (balance + hucha)'), eur(progress.savedCents)),
    row(text('Progreso'), { value: progress.goalCents > 0 ? progress.savedCents / progress.goalCents : 0, type: Number, format: PCT_FORMAT }),
    blank,
    row(title('Gastos por categoría')),
    row(h('Categoría'), h('Líneas'), h('Total')),
    ...totalsByCategory(data.entries, data.categories, 'gasto').map((t) =>
      row(text(t.category.name), num(t.lines), eur(t.totalCents)),
    ),
    blank,
    row(title('Ingresos por categoría')),
    row(h('Categoría'), h('Líneas'), h('Total')),
    ...totalsByCategory(data.entries, data.categories, 'ingreso').map((t) =>
      row(text(t.category.name), num(t.lines), eur(t.totalCents)),
    ),
    blank,
    row(title('Hucha (neto)')),
    row(h('Categoría'), h('Líneas'), h('Total')),
    ...totalsByCategory(data.entries, data.categories, 'ahorro').map((t) =>
      row(text(t.category.name), num(t.lines), eur(t.totalCents)),
    ),
    blank,
    row(title('Por semana')),
    row(h('Semana'), h('Ingresos'), h('Gastos'), h('Balance'), h('Hucha'), h('Ahorro')),
    ...totalsByWeek(data.entries, data.startDate, data.weeks).map((w) =>
      row(text(`S${w.week} (${rangeLabel(w.start, w.end)})`), eur(w.ingresos), eur(w.gastos), eur(w.balance), eur(w.aportes), eur(w.ahorro)),
    ),
    blank,
    row(title('Por mes')),
    row(h('Mes'), h('Ingresos'), h('Gastos'), h('Balance'), h('Hucha'), h('Ahorro')),
    ...totalsByMonth(data.entries, data.startDate, data.weeks).map((m) =>
      row(text(m.label), eur(m.ingresos), eur(m.gastos), eur(m.balance), eur(m.aportes), eur(m.ahorro)),
    ),
  ]

  return [
    { sheet: 'Registro', data: registro, columns: [12, 26, 9, 10, 8, 40, 26, 14].map((width) => ({ width })) },
    { sheet: 'Base de datos', data: base, columns: [12, 9, 12, 10, 32, 16, 14].map((width) => ({ width })) },
    { sheet: 'Resumen', data: resumen, columns: [30, 14, 14, 14, 14, 14].map((width) => ({ width })) },
  ]
}

/* ---------------------------------------------------------------- descargas (efectos) */

/** Descarga clasica con <a download>. El enlace temporal se libera con margen (iOS tarda en leerlo). */
export function downloadBlob(blob: Blob, fileName: string): void {
  const url = URL.createObjectURL(blob)
  const a = document.createElement('a')
  a.href = url
  a.download = fileName
  document.body.appendChild(a)
  a.click()
  a.remove()
  setTimeout(() => URL.revokeObjectURL(url), 30_000)
}

/**
 * Entrega un archivo: en movil se prefiere la hoja de compartir del sistema
 * (Guardar en Archivos, AirDrop, mail...). Si no se puede compartir, se descarga.
 * Devuelve false solo si la persona cancela la hoja de compartir.
 */
export async function deliverFile(blob: Blob, fileName: string): Promise<boolean> {
  if (typeof navigator !== 'undefined' && typeof navigator.share === 'function' && typeof File === 'function') {
    const file = new File([blob], fileName, { type: blob.type })
    let canShare = false
    try {
      canShare = navigator.canShare?.({ files: [file] }) ?? false
    } catch {
      canShare = false
    }
    if (canShare) {
      try {
        await navigator.share({ files: [file] })
        return true
      } catch (err) {
        if (err instanceof DOMException && err.name === 'AbortError') return false
        // NotAllowedError (sin gesto reciente) u otros: se cae a la descarga.
      }
    }
  }
  downloadBlob(blob, fileName)
  return true
}

/** Fecha local del telefono para los nombres de archivo (no UTC). */
const stamp = () => todayISO()

export async function exportXLSX(data: AppData): Promise<boolean> {
  // Carga diferida: la libreria solo se descarga cuando se exporta.
  const { default: writeXlsxFile } = await import('write-excel-file/browser')
  const sheets = buildSheets(data).map((s) => ({ ...s, stickyRowsCount: s.sheet === 'Resumen' ? 0 : 1 }))
  const blob = await writeXlsxFile(sheets, { fontFamily: 'Calibri', fontSize: 11 }).toBlob()
  return deliverFile(blob, `hucha-semanas-${stamp()}.xlsx`)
}

export function exportCSV(data: AppData): Promise<boolean> {
  return deliverFile(new Blob([buildCSV(data)], { type: 'text/csv;charset=utf-8' }), `hucha-semanas-${stamp()}.csv`)
}

export function exportJSON(data: AppData): Promise<boolean> {
  return deliverFile(new Blob([serialize(data, true)], { type: 'application/json' }), backupFileName())
}
