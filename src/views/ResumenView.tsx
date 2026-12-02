import { useMemo, type RefObject } from 'react'
import { BackupPanel } from '../components/BackupPanel'
import { CategoryManager } from '../components/CategoryManager'
import { GoalHero } from '../components/GoalHero'
import { Jars } from '../components/Jars'
import { CategoryTotals, PeriodTotals } from '../components/Totals'
import { currentWeek } from '../lib/dates'
import { computeJars, computeProgress, totalsByCategory, totalsByMonth, totalsByWeek } from '../lib/totals'
import { useAppData } from '../state/store'

interface ResumenViewProps {
  active: boolean
  /** Fecha local de hoy (cambia al reanudar la app otro dia). */
  today: string
  pillRef: RefObject<HTMLElement | null>
}

export function ResumenView({ active, today, pillRef }: ResumenViewProps) {
  const data = useAppData()
  const { entries, categories, startDate, weeks, goalCents } = data
  const week = currentWeek(startDate, weeks, today)

  const progress = useMemo(() => computeProgress(data), [data])
  const weekTotals = useMemo(() => totalsByWeek(entries, startDate, weeks), [entries, startDate, weeks])
  const monthTotals = useMemo(() => totalsByMonth(entries, startDate, weeks), [entries, startDate, weeks])
  const jars = useMemo(
    () => computeJars(weekTotals, goalCents, week, today),
    [weekTotals, goalCents, week, today],
  )
  const gastos = useMemo(() => totalsByCategory(entries, categories, 'gasto'), [entries, categories])
  const ingresos = useMemo(() => totalsByCategory(entries, categories, 'ingreso'), [entries, categories])

  return (
    <div className="stack-lg">
      <GoalHero progress={progress} weeks={weeks} active={active} today={today} pillRef={pillRef} />

      <section className="block" aria-labelledby="h-tarros">
        <div className="block__head">
          <h2 id="h-tarros">Las {weeks} semanas</h2>
          <p className="muted">
            Cada tarro se llena con el balance de la semana más lo que metes en la hucha. Lo que sacas lo vacía, como
            mucho hasta 0.
          </p>
        </div>
        <Jars jars={jars} startDate={startDate} active={active} />
        <ul className="legend" aria-label="Leyenda">
          <li data-tone="lleno">Objetivo</li>
          <li data-tone="parcial">En camino</li>
          <li data-tone="negativo">Por debajo</li>
        </ul>
      </section>

      <section className="block" aria-labelledby="h-cats">
        <h2 id="h-cats">Por categoría</h2>
        <CategoryTotals gastos={gastos} ingresos={ingresos} />
      </section>

      <section className="block" aria-labelledby="h-periodo">
        <h2 id="h-periodo">Por semana y mes</h2>
        <PeriodTotals weeks={weekTotals} months={monthTotals} currentWeek={week} />
      </section>

      <section className="block" aria-labelledby="h-gestion">
        <h2 id="h-gestion">Categorías</h2>
        <CategoryManager />
      </section>

      <section className="block" aria-labelledby="h-copia">
        <h2 id="h-copia">Exportar y copia de seguridad</h2>
        <BackupPanel />
      </section>
    </div>
  )
}
