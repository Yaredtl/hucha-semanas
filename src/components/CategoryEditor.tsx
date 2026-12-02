import { Check } from '@phosphor-icons/react'
import { useId, useState, type FormEvent } from 'react'
import {
  addCategory,
  canDeleteCategory,
  categoryNameError,
  countCategoryUse,
  deleteCategory,
  reassignTarget,
  updateCategory,
} from '../lib/actions'
import type { Category, EntryType } from '../lib/types'
import { commit, useAppData } from '../state/store'
import { useUI } from '../state/ui'

const PALETTE = [
  '#F26B3A', '#F2C14E', '#9CC5A1', '#8FB8DE', '#E89BB0', '#C9A27E',
  '#B9A6E0', '#6FC2BE', '#B5D98A', '#F2A7C3', '#E8836B', '#8E9C93',
]

interface CategoryEditorProps {
  /** Si viene, se edita; si no, se crea. */
  category?: Category
  /** Tipo fijo al crear desde el registro (gasto o ingreso). */
  kind?: EntryType
  onDone: (createdId?: string) => void
}

export function CategoryEditor({ category, kind: fixedKind, onDone }: CategoryEditorProps) {
  const data = useAppData()
  const { toast, confirm } = useUI()
  const nameId = useId()
  const errorId = useId()
  const [name, setName] = useState(category?.name ?? '')
  const [kind, setKind] = useState<EntryType>(category?.kind ?? fixedKind ?? 'gasto')
  const [color, setColor] = useState(category?.color ?? PALETTE[(data.categories.length + 3) % PALETTE.length])
  const [touched, setTouched] = useState(false)

  const error = categoryNameError(data, { name, color, kind }, category?.id)
  const showError = touched && error

  const submit = (e: FormEvent) => {
    e.preventDefault()
    setTouched(true)
    if (error) return
    if (category) {
      const r = commit((d) => updateCategory(d, category.id, { name, color }))
      if (!r.ok) return toast(r.error, { tone: 'error' })
      toast('Categoría actualizada')
      onDone()
    } else {
      let createdId: string | undefined
      const r = commit((d) => {
        const res = addCategory(d, { name, color, kind })
        createdId = res.id
        return res.data
      })
      if (!r.ok) return toast(r.error, { tone: 'error' })
      toast(`Categoría "${name.trim()}" creada`)
      onDone(createdId)
    }
  }

  const remove = async () => {
    if (!category) return
    const uses = countCategoryUse(data, category.id)
    const target = reassignTarget(data, category)
    const ok = await confirm({
      title: `Borrar "${category.name}"`,
      message:
        uses > 0 ? (
          <p>
            Hay {uses} {uses === 1 ? 'línea' : 'líneas'} con esta categoría. Pasarán a{' '}
            <b>{target?.name}</b>.
          </p>
        ) : (
          <p>No hay movimientos con esta categoría.</p>
        ),
      confirmLabel: 'Borrar',
      danger: true,
    })
    if (!ok) return
    const r = commit((d) => deleteCategory(d, category.id))
    if (!r.ok) return toast(r.error, { tone: 'error' })
    toast('Categoría borrada')
    onDone()
  }

  return (
    <form className="cat-editor" onSubmit={submit} noValidate>
      <div className="cat-editor__preview" aria-hidden="true">
        <i className="swatch swatch--lg" style={{ background: color }} />
        <span>{name.trim() || 'Nueva categoría'}</span>
      </div>

      <div className="field">
        <label className="field__label" htmlFor={nameId}>
          Nombre
        </label>
        <input
          id={nameId}
          className="input"
          value={name}
          maxLength={24}
          autoComplete="off"
          enterKeyHint="done"
          aria-invalid={showError ? true : undefined}
          aria-describedby={showError ? errorId : undefined}
          onChange={(e) => setName(e.target.value)}
          onBlur={() => setTouched(true)}
        />
        {showError && (
          <p className="field-error" id={errorId}>
            {error}
          </p>
        )}
      </div>

      {!category && !fixedKind && (
        <fieldset className="field">
          <legend className="field__label">Tipo</legend>
          <div className="seg seg--sm">
            {(['gasto', 'ingreso'] as const).map((k) => (
              <button key={k} type="button" aria-pressed={kind === k} data-kind={k} onClick={() => setKind(k)}>
                {k === 'gasto' ? 'Gasto' : 'Ingreso'}
              </button>
            ))}
          </div>
        </fieldset>
      )}

      <fieldset className="field">
        <legend className="field__label">Color</legend>
        <div className="palette">
          {PALETTE.map((c) => (
            <button
              key={c}
              type="button"
              className="palette__swatch"
              style={{ background: c }}
              aria-pressed={color.toLowerCase() === c.toLowerCase()}
              aria-label={`Color ${c}`}
              onClick={() => setColor(c)}
            >
              {color.toLowerCase() === c.toLowerCase() && <Check size={16} weight="bold" aria-hidden="true" />}
            </button>
          ))}
          <label className="palette__custom">
            <span className="sr-only">Otro color</span>
            <input type="color" value={color} onChange={(e) => setColor(e.target.value.toUpperCase())} />
          </label>
        </div>
      </fieldset>

      <div className="cat-editor__actions">
        {category && canDeleteCategory(data, category) && (
          <button type="button" className="btn btn--danger-ghost" onClick={remove}>
            Borrar
          </button>
        )}
        <button type="submit" className="btn btn--primary">
          {category ? 'Guardar' : 'Crear categoría'}
        </button>
      </div>
      {category && !canDeleteCategory(data, category) && (
        <p className="hint">Es la categoría de reserva para {category.kind === 'gasto' ? 'gastos' : 'ingresos'}; no se puede borrar.</p>
      )}
    </form>
  )
}
