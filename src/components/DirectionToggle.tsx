import { ArrowDown, ArrowUp } from '@phosphor-icons/react'

/** Meter o sacar dinero de la hucha. */
export type HuchaDirection = 'in' | 'out'

interface DirectionToggleProps {
  value: HuchaDirection
  onChange: (value: HuchaDirection) => void
}

/** Selector Meter / Sacar de la hucha. Sacar usa el color de las retiradas (mandarina). */
export function DirectionToggle({ value, onChange }: DirectionToggleProps) {
  return (
    <div className="seg seg--sm seg--dir" role="group" aria-label="Meter o sacar dinero de la hucha">
      <button type="button" data-kind="ahorro" aria-pressed={value === 'in'} onClick={() => onChange('in')}>
        <ArrowDown size={16} weight="bold" aria-hidden="true" /> Meter
      </button>
      <button type="button" data-kind="gasto" aria-pressed={value === 'out'} onClick={() => onChange('out')}>
        <ArrowUp size={16} weight="bold" aria-hidden="true" /> Sacar
      </button>
    </div>
  )
}
