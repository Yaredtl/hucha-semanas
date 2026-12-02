import { X } from '@phosphor-icons/react'
import { useState } from 'react'
import { exportJSON } from '../lib/export'
import {
  dismissInstall,
  exportReminderDue,
  isInstallDismissed,
  markExported,
  snoozeExportReminder,
} from '../lib/prefs'
import type { AppData } from '../lib/types'
import { isStandalone } from '../state/pwa'
import { appStorage, storageVolatile } from '../state/store'
import { useUI } from '../state/ui'

interface AppNoticesProps {
  data: AppData
  today: string
}

/**
 * Avisos discretos sobre la conservacion de los datos:
 * - almacenamiento no disponible (todo va en memoria),
 * - app sin instalar (iOS borra los datos de las webs no instaladas tras dias sin uso),
 * - recordatorio de exportar el JSON si hace mas de 14 dias.
 */
export function AppNotices({ data, today }: AppNoticesProps) {
  const { toast } = useUI()
  const [showInstall, setShowInstall] = useState(() => !isStandalone() && !isInstallDismissed(appStorage))
  const [exportHidden, setExportHidden] = useState(false)
  const exportDue = !exportHidden && exportReminderDue(appStorage, today, data.entries.length > 0)

  const exportNow = async () => {
    try {
      const done = await exportJSON(data)
      if (done) {
        markExported(appStorage, today)
        setExportHidden(true)
      }
    } catch {
      toast('No se pudo exportar el JSON.', { tone: 'error' })
    }
  }

  if (!storageVolatile && !showInstall && !exportDue) return null

  return (
    <div className="app-notices">
      {storageVolatile && (
        <p className="notice notice--error app-notice" role="alert">
          <span>
            El navegador no deja guardar datos: lo que registres se perderá al cerrar. Exporta el JSON antes de salir.
          </span>
        </p>
      )}
      {showInstall && (
        <div className="notice notice--info app-notice">
          <span>Instala la app en tu pantalla de inicio para no perder datos.</span>
          <button
            type="button"
            className="icon-btn icon-btn--sm"
            aria-label="Descartar aviso de instalación"
            onClick={() => {
              dismissInstall(appStorage)
              setShowInstall(false)
            }}
          >
            <X size={16} weight="bold" aria-hidden="true" />
          </button>
        </div>
      )}
      {exportDue && (
        <div className="notice notice--info app-notice">
          <span>Hace tiempo que no guardas una copia. Exporta el JSON por si acaso.</span>
          <span className="app-notice__actions">
            <button type="button" className="link-btn" onClick={exportNow}>
              Exportar
            </button>
            <button
              type="button"
              className="icon-btn icon-btn--sm"
              aria-label="Recordármelo más tarde"
              onClick={() => {
                snoozeExportReminder(appStorage, today)
                setExportHidden(true)
              }}
            >
              <X size={16} weight="bold" aria-hidden="true" />
            </button>
          </span>
        </div>
      )}
    </div>
  )
}
