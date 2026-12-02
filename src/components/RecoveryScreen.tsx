import { Warning } from '@phosphor-icons/react'
import { useRef, useState } from 'react'
import { deliverFile } from '../lib/export'
import { MAX_IMPORT_BYTES, parseImport } from '../lib/storage'
import { backupCurrentCorrupt, replaceAll, resetAfterCorruption } from '../state/store'
import { useUI } from '../state/ui'

interface RecoveryScreenProps {
  raw: string
  errors: string[]
}

/**
 * Se muestra si el JSON guardado no supera la validacion. No se toca nada
 * hasta que la persona elige: descargar lo que hay, importar una copia o empezar de cero.
 */
export function RecoveryScreen({ raw, errors }: RecoveryScreenProps) {
  const { confirm, toast } = useUI()
  const fileRef = useRef<HTMLInputElement>(null)
  const [importErrors, setImportErrors] = useState<string[] | null>(null)

  const download = async () => {
    try {
      await deliverFile(new Blob([raw], { type: 'application/json' }), `hucha-semanas-danado-${Date.now()}.json`)
    } catch {
      toast('No se pudo descargar el contenido.', { tone: 'error' })
    }
  }

  const importFile = async (file: File | undefined) => {
    if (!file) return
    setImportErrors(null)
    if (file.size > MAX_IMPORT_BYTES) {
      setImportErrors(['El archivo pesa más de 5 MB; no parece una copia de esta app.'])
      return
    }
    try {
      const result = parseImport(await file.text())
      if (!result.ok) return setImportErrors(result.errors)
      // Mejor esfuerzo: si no cabe la copia del contenido dañado, se importa igualmente.
      backupCurrentCorrupt(raw)
      const r = replaceAll(result.data)
      if (!r.ok) toast(r.error, { tone: 'error' })
    } catch {
      toast('No se pudo leer el archivo.', { tone: 'error' })
    }
  }

  const reset = async () => {
    const ok = await confirm({
      title: 'Empezar de cero',
      message: (
        <p>
          Se crearán datos nuevos. El contenido dañado se aparta en otra clave del navegador, pero descárgalo antes si
          quieres conservarlo.
        </p>
      ),
      confirmLabel: 'Empezar de cero',
      danger: true,
    })
    if (!ok) return
    const r = resetAfterCorruption()
    if (!r.ok) toast(r.error, { tone: 'error' })
  }

  return (
    <main className="recovery">
      <Warning size={40} weight="duotone" aria-hidden="true" />
      <h1>No se han podido leer tus datos</h1>
      <p>
        Lo guardado en este navegador está dañado o tiene un formato que la app no entiende. No se ha borrado ni
        sobrescrito nada.
      </p>
      <details className="recovery__details">
        <summary>Ver detalles ({errors.length})</summary>
        <ul>
          {errors.slice(0, 8).map((e) => (
            <li key={e}>{e}</li>
          ))}
        </ul>
      </details>
      <div className="recovery__actions">
        <button type="button" className="btn btn--primary btn--block" onClick={download}>
          Descargar el contenido actual
        </button>
        <button type="button" className="btn btn--ghost btn--block" onClick={() => fileRef.current?.click()}>
          Importar una copia JSON
        </button>
        <button type="button" className="btn btn--danger-ghost btn--block" onClick={reset}>
          Empezar de cero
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
          void importFile(e.target.files?.[0])
          e.target.value = ''
        }}
      />
      {importErrors && (
        <div className="notice notice--error" role="alert">
          <p>
            <b>Esa copia tampoco es válida:</b>
          </p>
          <ul>
            {importErrors.slice(0, 5).map((err) => (
              <li key={err}>{err}</li>
            ))}
          </ul>
        </div>
      )}
    </main>
  )
}
