import { CaretRight, Plus } from '@phosphor-icons/react'
import { useState } from 'react'
import { countCategoryUse } from '../lib/actions'
import type { Category, EntryType } from '../lib/types'
import { useAppData } from '../state/store'
import { CategoryEditor } from './CategoryEditor'
import { Sheet } from './Sheet'

type EditorState = { mode: 'create' } | { mode: 'edit'; category: Category } | null

export function CategoryManager() {
  const data = useAppData()
  const [editor, setEditor] = useState<EditorState>(null)

  const groups: { kind: EntryType; title: string }[] = [
    { kind: 'gasto', title: 'De gasto' },
    { kind: 'ingreso', title: 'De ingreso' },
  ]

  return (
    <div className="stack-sm">
      {groups.map((g) => (
        <div key={g.kind} className="cat-group">
          <h3 className="label">{g.title}</h3>
          <ul className="cat-list">
            {data.categories
              .filter((c) => c.kind === g.kind)
              .map((c) => {
                const uses = countCategoryUse(data, c.id)
                return (
                  <li key={c.id}>
                    <button type="button" className="cat-row" onClick={() => setEditor({ mode: 'edit', category: c })}>
                      <i className="swatch swatch--md" style={{ background: c.color }} aria-hidden="true" />
                      <span className="cat-row__name">{c.name}</span>
                      <small className="num">
                        {uses} {uses === 1 ? 'línea' : 'líneas'}
                      </small>
                      <CaretRight size={16} weight="bold" aria-hidden="true" />
                    </button>
                  </li>
                )
              })}
          </ul>
        </div>
      ))}

      <button type="button" className="btn btn--ghost btn--block" onClick={() => setEditor({ mode: 'create' })}>
        <Plus size={18} weight="bold" aria-hidden="true" /> Nueva categoría
      </button>

      <Sheet
        open={editor !== null}
        onClose={() => setEditor(null)}
        title={editor?.mode === 'edit' ? 'Editar categoría' : 'Nueva categoría'}
      >
        {editor && (
          <CategoryEditor
            category={editor.mode === 'edit' ? editor.category : undefined}
            onDone={() => setEditor(null)}
          />
        )}
      </Sheet>
    </div>
  )
}
