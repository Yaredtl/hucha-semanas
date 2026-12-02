import { CaretRight } from '@phosphor-icons/react'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { dayNumber, monthName, monthKey } from '../lib/dates'
import { formatCompact, formatEUR } from '../lib/money'
import type { CategoryTotal, MonthTotal, WeekTotal } from '../lib/totals'
import type { EntryType } from '../lib/types'

/* ---------------------------------------------------------------- por categoria */

interface CategoryTotalsProps {
  gastos: CategoryTotal[]
  ingresos: CategoryTotal[]
}

export function CategoryTotals({ gastos, ingresos }: CategoryTotalsProps) {
  const [type, setType] = useState<EntryType>('gasto')
  const rows = type === 'gasto' ? gastos : ingresos
  const max = Math.max(1, ...rows.map((r) => r.totalCents))
  const sum = rows.reduce((s, r) => s + r.totalCents, 0)

  return (
    <div className="stack-sm">
      <div className="seg seg--sm" role="group" aria-label="Ver totales de">
        <button type="button" aria-pressed={type === 'gasto'} data-kind="gasto" onClick={() => setType('gasto')}>
          Gastos
        </button>
        <button type="button" aria-pressed={type === 'ingreso'} data-kind="ingreso" onClick={() => setType('ingreso')}>
          Ingresos
        </button>
      </div>
      {rows.length === 0 ? (
        <p className="muted">Aún no hay {type === 'gasto' ? 'gastos' : 'ingresos'} registrados.</p>
      ) : (
        <ul className="cat-totals">
          {rows.map((r) => (
            <li key={r.category.id} className="cat-total">
              <i className="swatch swatch--md" style={{ background: r.category.color }} aria-hidden="true" />
              <div className="cat-total__body">
                <div className="cat-total__row">
                  <span className="cat-total__name">{r.category.name}</span>
                  <b className="num">{formatEUR(r.totalCents)}</b>
                </div>
                <div className="cat-total__row">
                  <span
                    className="cat-total__bar"
                    style={{ width: `${(r.totalCents / max) * 100}%`, background: r.category.color }}
                    aria-hidden="true"
                  />
                  <small className="num">
                    {Math.round((r.totalCents / sum) * 100)}% · {r.lines} {r.lines === 1 ? 'línea' : 'líneas'}
                  </small>
                </div>
              </div>
            </li>
          ))}
        </ul>
      )}
    </div>
  )
}

/* ---------------------------------------------------------------- por semana y mes */

interface PeriodTotalsProps {
  weeks: WeekTotal[]
  months: MonthTotal[]
  currentWeek: number
}

/** Inicio de semana compacto para la tabla: "1 dic". */
function shortStart(iso: string): string {
  return `${dayNumber(iso)} ${monthName(monthKey(iso)).slice(0, 3).toLowerCase()}`
}

export function PeriodTotals({ weeks, months, currentWeek }: PeriodTotalsProps) {
  const [view, setView] = useState<'semana' | 'mes'>('semana')
  const rows =
    view === 'semana'
      ? weeks.map((w) => ({
          key: String(w.week),
          label: `S${w.week}`,
          full: `Semana ${w.week}`,
          sub: shortStart(w.start),
          current: w.week === currentWeek,
          ...w,
        }))
      : // En la columna fija, el mes abreviado ("Dic"); el lector de pantalla lee el nombre entero.
        months.map((m) => ({ ...m, label: m.label.slice(0, 3), full: m.label, sub: '', current: false }))

  return (
    <div className="stack-sm">
      <div className="seg seg--sm" role="group" aria-label="Agrupar por">
        <button type="button" aria-pressed={view === 'semana'} onClick={() => setView('semana')}>
          Semanas
        </button>
        <button type="button" aria-pressed={view === 'mes'} onClick={() => setView('mes')}>
          Meses
        </button>
      </div>
      <ScrollX label={`Totales por ${view === 'semana' ? 'semana' : 'mes'}`}>
        <table className="table">
          <caption className="sr-only">
            Totales por {view === 'semana' ? 'semana' : 'mes'}, en euros redondeados
          </caption>
          <thead>
            <tr>
              <th scope="col">{view === 'semana' ? 'Semana' : 'Mes'}</th>
              <th scope="col">Ingresos</th>
              <th scope="col">Gastos</th>
              <th scope="col">
                <abbr title="Balance: ingresos − gastos">Balance</abbr>
              </th>
              <th scope="col">
                <abbr title="Hucha: lo metido menos lo sacado">Hucha</abbr>
              </th>
              <th scope="col">
                <abbr title="Ahorro total: balance + hucha">Ahorro</abbr>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr
                key={r.key}
                data-current={r.current || undefined}
                data-empty={(!r.ingresos && !r.gastos && !r.aportes && !r.retiradas) || undefined}
              >
                <th scope="row">
                  <span aria-hidden="true">{r.label}</span>
                  <span className="sr-only">{r.full}</span>
                  {r.sub && <small>{r.sub}</small>}
                </th>
                <td className="num tone-ingreso">{formatCompact(r.ingresos)}</td>
                <td className="num tone-gasto">{formatCompact(r.gastos)}</td>
                <td className="num">{formatCompact(r.balance)}</td>
                <td className={`num ${r.aportes < 0 ? 'tone-retirada' : 'tone-ahorro'}`}>{formatCompact(r.aportes)}</td>
                <td className="num" data-negative={r.ahorro < 0 || undefined}>
                  <b>{formatCompact(r.ahorro)}</b>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </ScrollX>
      <p className="hint">
        Importes en euros, redondeados. Balance = ingresos − gastos. Ahorro = balance + hucha (lo que metes menos lo que
        sacas).
      </p>
    </div>
  )
}

/* ---------------------------------------------------------------- scroll horizontal */

/**
 * Contenedor con scroll horizontal que avisa de que hay mas a la derecha (o a la izquierda):
 * un degradado y una flecha en el borde. Si todo cabe, no se ve nada.
 * El contenedor es enfocable para poder desplazarlo con el teclado.
 */
function ScrollX({ label, children }: { label: string; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null)
  const [more, setMore] = useState({ left: false, right: false })

  useEffect(() => {
    const el = ref.current
    if (!el) return
    const update = () => {
      const left = el.scrollLeft > 1
      const right = el.scrollLeft + el.clientWidth < el.scrollWidth - 1
      setMore((m) => (m.left === left && m.right === right ? m : { left, right }))
    }
    update()
    el.addEventListener('scroll', update, { passive: true })
    const ro = new ResizeObserver(update)
    ro.observe(el)
    if (el.firstElementChild) ro.observe(el.firstElementChild)
    return () => {
      el.removeEventListener('scroll', update)
      ro.disconnect()
    }
  }, [])

  const scrollable = more.left || more.right
  return (
    <div className="scroll-x" data-more-left={more.left || undefined} data-more-right={more.right || undefined}>
      <div
        ref={ref}
        className="table-wrap"
        // Solo es una region enfocable si de verdad hay que desplazarse.
        tabIndex={scrollable ? 0 : undefined}
        role={scrollable ? 'region' : undefined}
        aria-label={scrollable ? `${label} (desliza para ver más columnas)` : undefined}
      >
        {children}
      </div>
      <span className="scroll-x__hint" aria-hidden="true">
        <CaretRight size={14} weight="bold" />
      </span>
    </div>
  )
}
