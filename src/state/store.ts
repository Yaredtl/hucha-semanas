import { useSyncExternalStore } from 'react'
import seed from '../data/default-data.json'
import { resolveStorage } from '../lib/memory-storage'
import {
  backupCorrupt,
  createSeed,
  load,
  save,
  STORAGE_KEY,
  type LoadResult,
} from '../lib/storage'
import type { AppData } from '../lib/types'

/**
 * Store externo minimo. Su estado ES el documento JSON persistido:
 * cada cambio se valida y se escribe en localStorage ANTES de publicarse,
 * asi la UI nunca muestra algo que no este guardado.
 */

type Snapshot = LoadResult

/**
 * Almacen real o, si localStorage no esta disponible, uno en memoria.
 * En ese caso `storageVolatile` es true y la UI avisa de que nada se conservara.
 */
const resolved = resolveStorage()
export const appStorage: Storage = resolved.storage
export const storageVolatile: boolean = resolved.volatile

let snapshot: Snapshot = load(appStorage, seed)
const listeners = new Set<() => void>()

// Primera visita: se persiste la semilla para que el documento exista desde el inicio.
if (snapshot.status === 'ok' && snapshot.seeded) save(appStorage, snapshot.data)

function emit() {
  for (const l of listeners) l()
}

function subscribe(listener: () => void) {
  listeners.add(listener)
  return () => listeners.delete(listener)
}

// Si la app esta abierta en otra pestana y cambia los datos, se recargan aqui.
window.addEventListener('storage', (event) => {
  if (storageVolatile) return
  if (event.key !== STORAGE_KEY && event.key !== null) return
  const next = load(appStorage, seed)
  // Otra pestana ya tiene una version mas nueva de la app y guardo con su formato: esta pestana
  // es la antigua. No esta danado: se recarga para coger la version nueva.
  if (next.status === 'corrupt' && next.kind === 'newer-version') {
    location.reload()
    return
  }
  snapshot = next
  emit()
})

export function useSnapshot(): Snapshot {
  return useSyncExternalStore(subscribe, () => snapshot)
}

export type CommitResult = { ok: true } | { ok: false; error: string }

/** Aplica una transformacion pura al documento, la guarda y la publica. */
export function commit(update: (data: AppData) => AppData): CommitResult {
  if (snapshot.status !== 'ok') return { ok: false, error: 'Los datos están dañados; recupéralos primero.' }
  const next = update(snapshot.data)
  if (next === snapshot.data) return { ok: true }
  const result = save(appStorage, next)
  if (!result.ok) return result
  snapshot = { status: 'ok', data: next, seeded: false }
  emit()
  return { ok: true }
}

/** Sustituye todo el documento (importar JSON o recuperar). Ya viene validado. */
export function replaceAll(data: AppData): CommitResult {
  const result = save(appStorage, data)
  if (!result.ok) return result
  snapshot = { status: 'ok', data, seeded: false }
  emit()
  return { ok: true }
}

/** Aparta el contenido dañado en otra clave. Si no cabe, se sigue igualmente (devuelve null). */
export function backupCurrentCorrupt(raw: string): string | null {
  return backupCorrupt(appStorage, raw)
}

/** Recuperacion explicita tras datos corruptos: aparta la copia (si se puede) y empieza de cero. */
export function resetAfterCorruption(): CommitResult {
  // Datos de una version mas nueva: no estan danados, nunca se pisan.
  if (snapshot.status === 'corrupt' && snapshot.kind === 'newer-version') {
    return { ok: false, error: 'Recarga la página para usar la versión nueva de la app.' }
  }
  if (snapshot.status === 'corrupt') backupCurrentCorrupt(snapshot.raw)
  return replaceAll(createSeed(seed))
}

/** Documento actual. Solo se usa dentro de vistas que se montan con datos validos. */
export function useAppData(): AppData {
  const s = useSnapshot()
  if (s.status !== 'ok') throw new Error('Datos no disponibles')
  return s.data
}
