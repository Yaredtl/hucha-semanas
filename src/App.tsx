import { useRef, useState } from 'react'
import { AppNotices } from './components/AppNotices'
import { RecoveryScreen } from './components/RecoveryScreen'
import { TABS, Tabs, type TabId } from './components/Tabs'
import { currentWeek } from './lib/dates'
import { formatEURRounded } from './lib/money'
import { summarize } from './lib/totals'
import { useServiceWorkerUpdate } from './state/pwa'
import { useSnapshot } from './state/store'
import { useToday } from './state/today'
import { DatosView } from './views/DatosView'
import { RegistroView } from './views/RegistroView'
import { ResumenView } from './views/ResumenView'

const TITLES: Record<TabId, string> = {
  registro: 'Hucha',
  datos: 'Movimientos',
  resumen: 'Resumen',
}

export default function App() {
  const snapshot = useSnapshot()
  const [tab, setTab] = useState<TabId>('registro')
  const pillRef = useRef<HTMLSpanElement>(null)
  // Al reanudar la PWA otro dia, cambia `today` y se recalculan la semana y los tarros.
  const today = useToday()
  useServiceWorkerUpdate()

  if (snapshot.status === 'corrupt') {
    return <RecoveryScreen raw={snapshot.raw} errors={snapshot.errors} kind={snapshot.kind} />
  }

  const { data } = snapshot
  const week = currentWeek(data.startDate, data.weeks, today)
  // Ahorro total: balance (ingresos - gastos) + hucha (lo metido menos lo sacado).
  const saved = summarize(data.entries).ahorro

  const changeTab = (next: TabId) => {
    if (next === tab) return
    setTab(next)
    window.scrollTo({ top: 0 })
  }

  return (
    <div className="app">
      <header className="topbar">
        <div className="topbar__row">
          <h1 className="topbar__title">{TITLES[tab]}</h1>
          <span
            ref={pillRef}
            className="pill num"
            aria-label={`Semana ${week} de ${data.weeks}. Ahorro total ${formatEURRounded(saved)}`}
          >
            Sem {week} · {formatEURRounded(saved)}
          </span>
        </div>
        <Tabs active={tab} onChange={changeTab} />
      </header>

      <AppNotices data={data} today={today} />

      <main className="content">
        {TABS.map((t) => (
          // Las tres vistas quedan montadas: el borrador del registro no se pierde al cambiar de pestana.
          <section
            key={t.id}
            id={`panel-${t.id}`}
            role="tabpanel"
            aria-labelledby={`tab-${t.id}`}
            className="panel"
            hidden={t.id !== tab}
          >
            {t.id === 'registro' && <RegistroView pillRef={pillRef} today={today} />}
            {t.id === 'datos' && (
              <DatosView onGoToRegistro={() => changeTab('registro')} today={today} pillRef={pillRef} />
            )}
            {t.id === 'resumen' && <ResumenView active={tab === 'resumen'} today={today} pillRef={pillRef} />}
          </section>
        ))}
      </main>
    </div>
  )
}
