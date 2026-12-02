import { createContext, useCallback, useContext, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import { Sheet } from '../components/Sheet'

/* ---------------------------------------------------------------- avisos */

interface ToastOptions {
  tone?: 'ok' | 'error'
  action?: { label: string; onClick: () => void }
  /** Milisegundos visible. Infinity: se queda hasta pulsar la accion o que llegue otro aviso. */
  duration?: number
}

interface Toast extends ToastOptions {
  id: number
  message: string
}

type ShowToast = (message: string, options?: ToastOptions) => void

/* ---------------------------------------------------------------- confirmaciones */

interface ConfirmOptions {
  title: string
  message: ReactNode
  confirmLabel: string
  danger?: boolean
}

type Confirm = (options: ConfirmOptions) => Promise<boolean>

interface UIContextValue {
  toast: ShowToast
  confirm: Confirm
}

const UIContext = createContext<UIContextValue | null>(null)

export function useUI(): UIContextValue {
  const ctx = useContext(UIContext)
  if (!ctx) throw new Error('useUI debe usarse dentro de <UIProvider>')
  return ctx
}

export function UIProvider({ children }: { children: ReactNode }) {
  const [toastState, setToastState] = useState<Toast | null>(null)
  const [pending, setPending] = useState<ConfirmOptions | null>(null)
  const resolver = useRef<((value: boolean) => void) | null>(null)

  const toast = useCallback<ShowToast>((message, options) => {
    setToastState({ id: Date.now(), message, ...options })
  }, [])

  useEffect(() => {
    if (!toastState) return
    const ms = toastState.duration ?? (toastState.action ? 5000 : toastState.tone === 'error' ? 5000 : 2600)
    if (!Number.isFinite(ms)) return
    const t = window.setTimeout(() => setToastState(null), ms)
    return () => window.clearTimeout(t)
  }, [toastState])

  const confirm = useCallback<Confirm>((options) => {
    resolver.current?.(false)
    setPending(options)
    return new Promise<boolean>((resolve) => {
      resolver.current = resolve
    })
  }, [])

  const settle = (value: boolean) => {
    resolver.current?.(value)
    resolver.current = null
    setPending(null)
  }

  const value = useMemo(() => ({ toast, confirm }), [toast, confirm])

  return (
    <UIContext.Provider value={value}>
      {children}

      <div className="toast-region" role="status" aria-live="polite">
        {toastState && (
          <div key={toastState.id} className={`toast toast--${toastState.tone ?? 'ok'}`}>
            <span>{toastState.message}</span>
            {toastState.action && (
              <button
                type="button"
                className="toast__action"
                onClick={() => {
                  toastState.action?.onClick()
                  setToastState(null)
                }}
              >
                {toastState.action.label}
              </button>
            )}
          </div>
        )}
      </div>

      <Sheet open={pending !== null} onClose={() => settle(false)} title={pending?.title ?? ''} variant="dialog">
        {pending && (
          <div className="confirm">
            <div className="confirm__message">{pending.message}</div>
            <div className="confirm__actions">
              <button type="button" className="btn btn--ghost" onClick={() => settle(false)}>
                Cancelar
              </button>
              <button
                type="button"
                className={`btn ${pending.danger ? 'btn--danger' : 'btn--primary'}`}
                onClick={() => settle(true)}
              >
                {pending.confirmLabel}
              </button>
            </div>
          </div>
        )}
      </Sheet>
    </UIContext.Provider>
  )
}
