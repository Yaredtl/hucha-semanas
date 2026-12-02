import { diffDays, isISODate } from './dates'

/**
 * Preferencias y metadatos de la app que NO forman parte del documento de datos
 * (no se exportan ni se validan con el JSON). Claves propias en el mismo Storage.
 * Todo es "mejor esfuerzo": si el almacenamiento falla, se ignora.
 */

export const PREF_KEYS = {
  lastExport: 'hucha-semanas:last-export',
  exportSnoozed: 'hucha-semanas:export-snoozed',
  firstSeen: 'hucha-semanas:first-seen',
  installDismissed: 'hucha-semanas:install-dismissed',
} as const

/** Dias sin exportar a partir de los cuales se recuerda hacer copia. */
export const EXPORT_REMINDER_DAYS = 14

function read(storage: Storage, key: string): string | null {
  try {
    return storage.getItem(key)
  } catch {
    return null
  }
}

function write(storage: Storage, key: string, value: string): void {
  try {
    storage.setItem(key, value)
  } catch {
    /* sin espacio o sin acceso: no es critico */
  }
}

function readDate(storage: Storage, key: string): string | null {
  const v = read(storage, key)
  return isISODate(v) ? v : null
}

export function markExported(storage: Storage, today: string): void {
  write(storage, PREF_KEYS.lastExport, today)
}

export function snoozeExportReminder(storage: Storage, today: string): void {
  write(storage, PREF_KEYS.exportSnoozed, today)
}

/**
 * true si conviene recordar exportar: hay movimientos y han pasado mas de 14 dias
 * desde la ultima exportacion (o desde el aviso pospuesto, o desde el primer uso).
 */
export function exportReminderDue(storage: Storage, today: string, hasEntries: boolean): boolean {
  const dates = [PREF_KEYS.lastExport, PREF_KEYS.exportSnoozed, PREF_KEYS.firstSeen]
    .map((k) => readDate(storage, k))
    .filter((d): d is string => d !== null)
  if (dates.length === 0) {
    write(storage, PREF_KEYS.firstSeen, today)
    return false
  }
  if (!hasEntries) return false
  const latest = dates.reduce((a, b) => (a > b ? a : b))
  return diffDays(latest, today) > EXPORT_REMINDER_DAYS
}

export function isInstallDismissed(storage: Storage): boolean {
  return read(storage, PREF_KEYS.installDismissed) === '1'
}

export function dismissInstall(storage: Storage): void {
  write(storage, PREF_KEYS.installDismissed, '1')
}
