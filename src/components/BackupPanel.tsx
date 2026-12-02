import { DownloadSimple, FileCsv, FileXls, UploadSimple } from '@phosphor-icons/react'
import { useRef, useState } from 'react'
import { exportCSV, exportJSON, exportXLSX } from '../lib/export'
import { todayISO } from '../lib/dates'
import { markExported } from '../lib/prefs'
import { MAX_IMPORT_BYTES, parseImport } from '../lib/storage'
import { appStorage, replaceAll, useAppData } from '../state/store'
import { useUI } from '../state/ui'

/** Exportar a Excel/CSV y copia de seguridad completa en JSON. */
export function BackupPanel() {
  const data = useAppData()
  const { toast, confirm } = useUI()
  const fileRef = useRef<HTMLInputElement>(null)
  const [busy, setBusy] = useState(false)
  const [importErrors, setImportErrors] = useState<string[] | null>(null)

  const xlsx = async () => {
    setBusy(true)
    try {
      await exportXLSX(data)
    } catch {
      toast('No se pudo crear el Excel.', { tone: 'error' })
    } finally {
      setBusy(false)
    }
  }

  const csv = async () => {
    try {
      await exportCSV(data)
    } catch {
      toast('No se pudo crear el CSV.', { tone: 'error' })
    }
  }

  const json = async () => {
    try {
      // Solo cuenta como copia si no se cancelo la hoja de compartir.
      if (await exportJSON(data)) markExported(appStorage, todayISO())
    } catch {
      toast('No se pudo exportar el JSON.', { tone: 'error' })
    }
  }

  const onFile = async (file: File | undefined) => {
    if (!file) return
    setImportErrors(null)
    if (file.size > MAX_IMPORT_BYTES) {
      setImportErrors(['El archivo pesa más de 5 MB; no parece una copia de esta app.'])
      return
    }
    let text: string
    try {
      text = await file.text()
    } catch {
      toast('No se pudo leer el archivo.', { tone: 'error' })
      return
    }
    const result = parseImport(text)
    if (!result.ok) {
      setImportErrors(result.errors)
      return
    }
    const incoming = result.data
    const ok = await confirm({
      title: 'Reemplazar tus datos',
      message: (
        <>
          <p>
            El archivo <b>{file.name}</b> tiene {incoming.entries.length} movimientos y{' '}
            {incoming.categories.length} categorías.
          </p>
          <p>
            Sustituirá todo lo que hay ahora ({data.entries.length} movimientos). Si no tienes copia, exporta el JSON
            antes.
          </p>
        </>
      ),
      confirmLabel: 'Reemplazar',
      danger: true,
    })
    if (!ok) return
    try {
      const r = replaceAll(incoming)
      if (!r.ok) toast(r.error, { tone: 'error' })
      else toast('Datos importados')
    } catch {
      toast('No se pudieron importar los datos.', { tone: 'error' })
    }
  }

  return (
    <div className="stack-sm">
      <div className="export-grid">
        <button type="button" className="tile-btn" onClick={xlsx} disabled={busy} aria-busy={busy || undefined}>
          <FileXls size={24} weight="duotone" aria-hidden="true" />
          <span>Excel</span>
          <small>3 hojas</small>
        </button>
        <button type="button" className="tile-btn" onClick={csv}>
          <FileCsv size={24} weight="duotone" aria-hidden="true" />
          <span>CSV</span>
          <small>Una línea por fila</small>
        </button>
        <button type="button" className="tile-btn" onClick={json}>
          <DownloadSimple size={24} weight="duotone" aria-hidden="true" />
          <span>Exportar JSON</span>
          <small>Copia completa</small>
        </button>
        <button type="button" className="tile-btn" onClick={() => fileRef.current?.click()}>
          <UploadSimple size={24} weight="duotone" aria-hidden="true" />
          <span>Importar JSON</span>
          <small>Sustituye los datos</small>
        </button>
      </div>
      <input
        ref={fileRef}
        type="file"
        accept="application/json,.json"
        className="sr-only"
        tabIndex={-1}
        aria-hidden="true"
        onChange={(e) => {
          void onFile(e.target.files?.[0])
          e.target.value = ''
        }}
      />
      {importErrors && (
        <div className="notice notice--error" role="alert">
          <p>
            <b>No se ha importado nada.</b> El archivo no es válido:
          </p>
          <ul>
            {importErrors.slice(0, 5).map((err) => (
              <li key={err}>{err}</li>
            ))}
            {importErrors.length > 5 && <li>y {importErrors.length - 5} errores más.</li>}
          </ul>
        </div>
      )}
    </div>
  )
}
