import { useSyncExternalStore } from 'react'
import { todayISO } from '../lib/dates'

/**
 * "Hoy" (fecha local) como estado externo. Una PWA puede quedarse dias suspendida en
 * segundo plano: al volver a primer plano (visibilitychange / pageshow) se vuelve a leer
 * la fecha y, si cambio, se re-renderizan quienes la usan (pastilla "Sem X", tarros, formulario).
 */
function subscribe(onChange: () => void) {
  const onVisible = () => {
    if (document.visibilityState === 'visible') onChange()
  }
  document.addEventListener('visibilitychange', onVisible)
  window.addEventListener('pageshow', onChange)
  window.addEventListener('focus', onChange)
  return () => {
    document.removeEventListener('visibilitychange', onVisible)
    window.removeEventListener('pageshow', onChange)
    window.removeEventListener('focus', onChange)
  }
}

/** Fecha ISO local de hoy; cambia al reanudar la app si ha pasado el dia. */
export function useToday(): string {
  // Devuelve una cadena: React solo re-renderiza si el valor cambia de verdad.
  return useSyncExternalStore(subscribe, () => todayISO())
}
