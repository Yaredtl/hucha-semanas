import { CaretDown } from '@phosphor-icons/react'
import type { ReactNode, SelectHTMLAttributes } from 'react'

interface SelectFieldProps extends Omit<SelectHTMLAttributes<HTMLSelectElement>, 'children'> {
  label: string
  /** Texto corto que se ve en el campo; el selector nativo muestra las opciones completas. */
  display: ReactNode
  children: ReactNode
}

/**
 * Selector con aspecto propio pero <select> nativo por encima (invisible):
 * en el movil abre la rueda o lista del sistema y mantiene la accesibilidad.
 */
export function SelectField({ label, display, children, className, ...rest }: SelectFieldProps) {
  return (
    <label className={`sel ${className ?? ''}`}>
      <span className="sel__label">{label}</span>
      <span className="sel__value" aria-hidden="true">
        <span className="sel__text">{display}</span>
        <CaretDown size={14} weight="bold" />
      </span>
      <select className="sel__native" {...rest}>
        {children}
      </select>
    </label>
  )
}
