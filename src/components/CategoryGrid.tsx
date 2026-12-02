import { Plus } from '@phosphor-icons/react'
import type { Category } from '../lib/types'

interface CategoryGridProps {
  categories: Category[]
  selectedId: string
  onSelect: (id: string) => void
  onCreate: () => void
  label: string
}

/** Cuadricula de 4 columnas con el color propio de cada categoria. */
export function CategoryGrid({ categories, selectedId, onSelect, onCreate, label }: CategoryGridProps) {
  return (
    <div className="cats" role="group" aria-label={label}>
      {categories.map((c) => (
        <button
          key={c.id}
          type="button"
          className="cats__tile"
          aria-pressed={c.id === selectedId}
          onClick={() => onSelect(c.id)}
        >
          <i className="swatch" style={{ background: c.color }} aria-hidden="true" />
          <span>{c.name}</span>
        </button>
      ))}
      <button type="button" className="cats__tile cats__tile--new" onClick={onCreate}>
        <Plus size={18} weight="bold" aria-hidden="true" />
        <span>Nueva</span>
      </button>
    </div>
  )
}
