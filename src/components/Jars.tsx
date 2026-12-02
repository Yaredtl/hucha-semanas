import { formatEURSigned } from '../lib/money'
import { rangeLabel, weekRange } from '../lib/dates'
import type { Jar } from '../lib/totals'

interface JarsProps {
  jars: Jar[]
  startDate: string
  /** Solo se llenan cuando la vista esta visible, para que se vea la animacion al entrar. */
  active: boolean
}

const TONE_TEXT: Record<Jar['tone'], string> = {
  lleno: 'objetivo cumplido',
  parcial: 'en camino',
  corto: 'por debajo del objetivo',
  negativo: 'en negativo',
  vacio: 'sin movimientos',
}

export function Jars({ jars, startDate, active }: JarsProps) {
  return (
    <ol className="jars">
      {jars.map((j, i) => {
        const r = weekRange(j.week, startDate)
        return (
          <li
            key={j.week}
            className="jar"
            data-tone={j.tone}
            data-current={j.isCurrent || undefined}
            aria-label={`Semana ${j.week}, ${rangeLabel(r.start, r.end)}: ${
              j.tone === 'vacio' ? '' : `${formatEURSigned(j.ahorro)}, `
            }${TONE_TEXT[j.tone]}${j.isCurrent ? ', semana actual' : ''}`}
          >
            <span
              className="jar__fill"
              style={{
                transform: `scaleY(${active ? j.ratio : 0})`,
                transitionDelay: active ? `${i * 22}ms` : '0ms',
              }}
            />
            <span className="jar__week" aria-hidden="true">
              S{j.week}
            </span>
            {j.tone !== 'vacio' && (
              <b className="jar__value num" aria-hidden="true">
                {Math.round(j.ahorro / 100).toLocaleString('es-ES').replace('-', '−')}
              </b>
            )}
          </li>
        )
      })}
    </ol>
  )
}
