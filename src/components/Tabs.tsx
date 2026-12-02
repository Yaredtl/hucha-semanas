import { useRef, type CSSProperties, type KeyboardEvent } from 'react'

export const TABS = [
  { id: 'registro', label: 'Registro' },
  { id: 'datos', label: 'Datos' },
  { id: 'resumen', label: 'Resumen' },
] as const

export type TabId = (typeof TABS)[number]['id']

interface TabsProps {
  active: TabId
  onChange: (tab: TabId) => void
}

/** Control segmentado con indicador que se desliza. Flechas, Inicio y Fin para moverse. */
export function Tabs({ active, onChange }: TabsProps) {
  const refs = useRef<(HTMLButtonElement | null)[]>([])
  const index = TABS.findIndex((t) => t.id === active)

  const onKeyDown = (e: KeyboardEvent<HTMLDivElement>) => {
    const keys: Record<string, number> = {
      ArrowRight: (index + 1) % TABS.length,
      ArrowLeft: (index - 1 + TABS.length) % TABS.length,
      Home: 0,
      End: TABS.length - 1,
    }
    const next = keys[e.key]
    if (next === undefined) return
    e.preventDefault()
    onChange(TABS[next].id)
    refs.current[next]?.focus()
  }

  return (
    <div
      className="tabs"
      role="tablist"
      aria-label="Secciones"
      style={{ '--i': index } as CSSProperties}
      onKeyDown={onKeyDown}
    >
      <span className="tabs__ind" aria-hidden="true" />
      {TABS.map((t, i) => (
        <button
          key={t.id}
          ref={(el) => {
            refs.current[i] = el
          }}
          type="button"
          role="tab"
          id={`tab-${t.id}`}
          aria-controls={`panel-${t.id}`}
          aria-selected={t.id === active}
          tabIndex={t.id === active ? 0 : -1}
          onClick={() => onChange(t.id)}
        >
          {t.label}
        </button>
      ))}
    </div>
  )
}
