import { useEffect } from 'react'
import { registerSW } from 'virtual:pwa-register'
import { useUI } from './ui'

let registered = false

/**
 * Registra el service worker en modo "prompt": la version nueva no se activa sola
 * (no recarga en mitad de un registro); se ofrece con un aviso "Actualizar".
 */
export function useServiceWorkerUpdate(): void {
  const { toast } = useUI()
  useEffect(() => {
    // StrictMode monta dos veces en desarrollo: se registra una sola vez.
    if (registered) return
    registered = true
    const updateSW = registerSW({
      onNeedRefresh() {
        toast('Nueva versión disponible', {
          duration: Infinity,
          action: { label: 'Actualizar', onClick: () => void updateSW(true) },
        })
      },
    })
  }, [toast])
}

/** Pide al navegador que no borre el almacenamiento por presion de espacio (iOS/Safari lo hace). */
export function requestPersistentStorage(): void {
  try {
    void navigator.storage?.persist?.().catch(() => undefined)
  } catch {
    /* API no disponible */
  }
}

/** true si la app se abrio desde la pantalla de inicio (modo app instalada). */
export function isStandalone(): boolean {
  try {
    if (window.matchMedia?.('(display-mode: standalone)').matches) return true
  } catch {
    /* matchMedia no disponible */
  }
  return (navigator as Navigator & { standalone?: boolean }).standalone === true
}
