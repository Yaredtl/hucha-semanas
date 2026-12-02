import { useState } from 'react'
import { rangeLabel } from '../lib/dates'
import { formatEUR, formatEURSigned } from '../lib/money'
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

export function PeriodTotals({ weeks, months, currentWeek }: PeriodTotalsProps) {
  const [view, setView] = useState<'semana' | 'mes'>('semana')
  const rows =
    view === 'semana'
      ? weeks.map((w) => ({
          key: String(w.week),
          label: `S${w.week}`,
          sub: rangeLabel(w.start, w.end),
          current: w.week === currentWeek,
          ...w,
        }))
      : months.map((m) => ({ ...m, sub: '', current: false }))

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
      <div className="table-wrap">
        <table className="table">
          <caption className="sr-only">Totales por {view === 'semana' ? 'semana' : 'mes'}</caption>
          <thead>
            <tr>
              <th scope="col">{view === 'semana' ? 'Semana' : 'Mes'}</th>
              <th scope="col">Ingresos</th>
              <th scope="col">Gastos</th>
              <th scope="col">Hucha</th>
              <th scope="col">
                <abbr title="Ahorro total: balance + aportes a la hucha">Ahorro</abbr>
              </th>
            </tr>
          </thead>
          <tbody>
            {rows.map((r) => (
              <tr
                key={r.key}
                data-current={r.current || undefined}
                data-empty={(!r.ingresos && !r.gastos && !r.aportes) || undefined}
              >
                <th scope="row">
                  {r.label}
                  {r.sub && <small>{r.sub}</small>}
                </th>
                <td className="num tone-ingreso">{formatEUR(r.ingresos)}</td>
                <td className="num tone-gasto">{formatEUR(r.gastos)}</td>
                <td className="num tone-ahorro">{formatEUR(r.aportes)}</td>
                <td className="num">
                  <b>{formatEURSigned(r.ahorro)}</b>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <p className="hint">Ahorro = ingresos − gastos + lo que metes en la hucha.</p>
    </div>
  )
}
