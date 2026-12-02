import { X } from '@phosphor-icons/react'
import { useEffect, useId, useRef, useState, type ReactNode } from 'react'
import { prefersReducedMotion } from '../lib/motion'

interface SheetProps {
  open: boolean
  onClose: () => void
  title: string
  children: ReactNode
  /** "sheet" sube desde abajo (movil); "dialog" aparece centrado (confirmaciones) */
  variant?: 'sheet' | 'dialog'
}

/**
 * Hoja inferior sobre <dialog> nativo: foco atrapado, Escape y capa superior
 * gratis. El contenido solo se monta mientras esta abierta, asi cada apertura
 * empieza con el formulario limpio. Un elemento del contenido con `data-autofocus`
 * recibe el foco al abrir (en lugar del boton de cerrar).
 */
export function Sheet({ open, onClose, title, children, variant = 'sheet' }: SheetProps) {
  const ref = useRef<HTMLDialogElement>(null)
  const titleId = useId()
  const [closing, setClosing] = useState(false)

  useEffect(() => {
    const dialog = ref.current
    if (!dialog) return
    if (open && !dialog.open) {
      setClosing(false)
      dialog.showModal()
      // showModal enfoca el primer control (la X). Si el contenido marca un campo con
      // data-autofocus, el foco va ahi: p. ej. el importe en las hojas de la hucha.
      dialog.querySelector<HTMLElement>('[data-autofocus]')?.focus()
    } else if (!open && dialog.open) {
      dialog.close()
    }
  }, [open])

  const requestClose = () => {
    if (prefersReducedMotion()) onClose()
    else setClosing(true)
  }

  return (
    <dialog
      ref={ref}
      className={`sheet sheet--${variant}`}
      data-closing={closing || undefined}
      aria-labelledby={titleId}
      onCancel={(e) => {
        e.preventDefault()
        requestClose()
      }}
      onClick={(e) => {
        if (e.target === e.currentTarget) requestClose()
      }}
    >
      <div
        className="sheet__panel"
        onAnimationEnd={(e) => {
          if (closing && e.target === e.currentTarget) {
            setClosing(false)
            onClose()
          }
        }}
      >
        {variant === 'sheet' && <span className="sheet__grip" aria-hidden="true" />}
        <header className="sheet__head">
          <h2 id={titleId}>{title}</h2>
          <button type="button" className="icon-btn" onClick={requestClose} aria-label="Cerrar">
            <X size={20} weight="bold" />
          </button>
        </header>
        <div className="sheet__body">{open && children}</div>
      </div>
    </dialog>
  )
}
