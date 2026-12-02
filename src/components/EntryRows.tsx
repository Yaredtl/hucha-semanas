import { CaretDown, PencilSimple, PiggyBank, Trash } from '@phosphor-icons/react'
import { useEffect, useId, useRef, useState, type CSSProperties, type FormEvent, type KeyboardEvent } from 'react'
import type { LineEdit } from '../lib/actions'
import { detectCategory } from '../lib/categorize'
import { shortDayLabel } from '../lib/dates'
import { centsToInput, formatEUR, formatEURSigned, MAX_CENTS, parseAmount } from '../lib/money'
import { LIMITS } from '../lib/storage'
import { entrySigned } from '../lib/totals'
import type { Category, ConceptMemory, Entry, EntryType, Line } from '../lib/types'
import { CategoryEditor } from './CategoryEditor'
import { DirectionToggle, type HuchaDirection } from './DirectionToggle'
import { CategoryGrid } from './CategoryGrid'
import { Sheet } from './Sheet'

/**
 * Filas de la Base de datos.
 * - EntryRow: movimiento de una sola linea. Toca para abrir la hoja de edicion.
 * - EntryGroup: movimiento con varias lineas. Fila resumen que se despliega en acordeon;
 *   cada linea se edita (o se borra) ahi mismo.
 */

const TONE: Record<EntryType, string> = { gasto: 'tone-gasto', ingreso: 'tone-ingreso', ahorro: 'tone-ahorro' }

/** Color de un importe: las retiradas de la hucha (negativas) van en mandarina. */
function toneOf(type: EntryType, cents: number): string {
  return type === 'ahorro' && cents < 0 ? 'tone-retirada' : TONE[type]
}
const MAX_EUROS_LABEL = formatEUR(MAX_CENTS)

export type CategoryMap = Map<string, Category>

/** Icono de hucha sobre fondo mostaza: distingue los aportes en cualquier lista. */
function HuchaMark({ size = 'md', out = false }: { size?: 'sm' | 'md'; out?: boolean }) {
  return (
    <i className={`swatch swatch--${size} swatch--hucha`} data-out={out || undefined} aria-hidden="true">
      <PiggyBank size={size === 'md' ? 20 : 12} weight="fill" />
    </i>
  )
}

function lineTitle(line: Line, cat: Category | undefined, type: EntryType): string {
  if (line.concept) return line.concept
  if (type === 'ahorro') return line.amountCents < 0 ? 'Retirada de la hucha' : 'Aporte a la hucha'
  return cat?.name || 'Sin concepto'
}

/* ---------------------------------------------------------------- una linea */

interface EntryRowProps {
  entry: Entry
  catById: CategoryMap
  onEdit: (entry: Entry) => void
}

export function EntryRow({ entry, catById, onEdit }: EntryRowProps) {
  const line = entry.lines[0]
  const cat = catById.get(line.categoryId)
  const isHucha = entry.type === 'ahorro'
  const signed = entrySigned(entry)
  return (
    <button type="button" className="reg" data-kind={entry.type} data-entry-head={entry.id} onClick={() => onEdit(entry)}>
      {isHucha ? (
        <HuchaMark out={signed < 0} />
      ) : (
        <i className="swatch swatch--md" style={{ background: cat?.color }} aria-hidden="true" />
      )}
      <span className="reg__text">
        <span className="reg__title">{lineTitle(line, cat, entry.type)}</span>
        <small>{isHucha ? (signed < 0 ? 'Hucha · sacado' : 'Hucha') : cat?.name}</small>
      </span>
      <b className={`reg__amount num ${toneOf(entry.type, signed)}`}>{formatEURSigned(signed)}</b>
    </button>
  )
}

/* ---------------------------------------------------------------- varias lineas */

interface EntryGroupProps {
  entry: Entry
  catById: CategoryMap
  categories: Category[]
  overrides: readonly ConceptMemory[]
  open: boolean
  onToggle: () => void
  /** Id de la linea que se esta editando (solo una a la vez en toda la lista). */
  editingLineId: string | null
  /** Pide abrir (o cerrar) una linea. Si hay un borrador con cambios, quien la recibe pide confirmacion. */
  onEditLine: (lineId: string | null) => void
  /** Cierra el editor sin preguntar (al guardar o cancelar). */
  onCloseLine: () => void
  /** El borrador de la linea abierta tiene (o deja de tener) cambios sin guardar. */
  onDirtyChange: (dirty: boolean) => void
  onSaveLine: (lineId: string, edit: LineEdit) => boolean
  onDeleteLine: (lineId: string) => void
  onEditEntry: (entry: Entry) => void
}

export function EntryGroup({
  entry,
  catById,
  categories,
  overrides,
  open,
  onToggle,
  editingLineId,
  onEditLine,
  onCloseLine,
  onDirtyChange,
  onSaveLine,
  onDeleteLine,
  onEditEntry,
}: EntryGroupProps) {
  const panelId = useId()
  const isHucha = entry.type === 'ahorro'
  const first = entry.lines[0]
  const cats = [...new Map(entry.lines.map((l) => [l.categoryId, catById.get(l.categoryId)])).values()].filter(
    (c): c is Category => c !== undefined,
  )
  const title = `${lineTitle(first, catById.get(first.categoryId), entry.type)} y ${entry.lines.length - 1} más`
  const signed = entrySigned(entry)

  return (
    <div className="acc" data-open={open || undefined} data-kind={entry.type}>
      <button
        type="button"
        className="reg acc__head"
        data-entry-head={entry.id}
        aria-expanded={open} aria-controls={panelId} onClick={onToggle}>
        {isHucha ? (
          <HuchaMark out={signed < 0} />
        ) : (
          <span className="dots" data-count={Math.min(cats.length, 4)} aria-hidden="true">
            {cats.slice(0, 4).map((c) => (
              <i key={c.id} style={{ background: c.color }} />
            ))}
          </span>
        )}
        <span className="reg__text">
          <span className="reg__title">{title}</span>
          <small>
            <span className="num">{shortDayLabel(entry.date)}</span> · {entry.lines.length} líneas ·{' '}
            {isHucha ? 'Hucha' : cats.map((c) => c.name).join(', ')}
          </small>
        </span>
        <b className={`reg__amount num ${toneOf(entry.type, signed)}`}>{formatEURSigned(signed)}</b>
        <CaretDown className="acc__chev" size={18} weight="bold" aria-hidden="true" />
      </button>

      {/* Siempre montado para poder animar la altura; inert lo saca del foco cuando esta cerrado. */}
      <div id={panelId} className="acc__panel" inert={!open}>
        <div className="acc__clip">
          <ul className="acc__lines" aria-label={`Líneas del movimiento del ${shortDayLabel(entry.date)}`}>
            {entry.lines.map((l, i) => (
              <li key={l.id}>
                <LineItem
                  entry={entry}
                  line={l}
                  index={i}
                  catById={catById}
                  categories={categories}
                  overrides={overrides}
                  editing={editingLineId === l.id}
                  onEdit={(on) => onEditLine(on ? l.id : null)}
                  onClose={onCloseLine}
                  onDirtyChange={onDirtyChange}
                  onSave={(edit) => onSaveLine(l.id, edit)}
                  onDelete={() => onDeleteLine(l.id)}
                />
              </li>
            ))}
          </ul>
          <button type="button" className="acc__edit" onClick={() => onEditEntry(entry)}>
            <PencilSimple size={16} weight="bold" aria-hidden="true" />
            Editar fecha y tipo
          </button>
        </div>
      </div>
    </div>
  )
}

/* ---------------------------------------------------------------- linea desplegada */

interface LineItemProps {
  entry: Entry
  line: Line
  index: number
  catById: CategoryMap
  categories: Category[]
  overrides: readonly ConceptMemory[]
  editing: boolean
  onEdit: (on: boolean) => void
  onClose: () => void
  onDirtyChange: (dirty: boolean) => void
  onSave: (edit: LineEdit) => boolean
  onDelete: () => void
}

function LineItem({
  entry,
  line,
  index,
  catById,
  categories,
  overrides,
  editing,
  onEdit,
  onClose,
  onDirtyChange,
  onSave,
  onDelete,
}: LineItemProps) {
  const editorId = useId()
  const buttonRef = useRef<HTMLButtonElement>(null)
  const cat = catById.get(line.categoryId)
  const isHucha = entry.type === 'ahorro'

  // Al guardar o cancelar, el foco vuelve a la linea (no se pierde en el documento).
  // Solo en esos dos casos: si se abre otra linea, el foco lo lleva esa otra.
  const close = () => {
    onClose()
    buttonRef.current?.focus({ preventScroll: true })
  }

  return (
    <div className="acc-line" data-editing={editing || undefined}>
      <button
        ref={buttonRef}
        type="button"
        className="acc-line__row"
        aria-expanded={editing}
        aria-controls={editorId}
        onClick={() => onEdit(!editing)}
      >
        {isHucha ? (
          <HuchaMark size="sm" out={line.amountCents < 0} />
        ) : (
          <i className="swatch swatch--sm" style={{ background: cat?.color }} aria-hidden="true" />
        )}
        <span className="acc-line__text">
          <span>{lineTitle(line, cat, entry.type)}</span>
          {!isHucha && line.concept && <small>{cat?.name}</small>}
        </span>
        <b className={`num ${toneOf(entry.type, line.amountCents)}`}>{formatEUR(line.amountCents)}</b>
        <PencilSimple className="acc-line__pen" size={16} weight="bold" aria-hidden="true" />
      </button>
      <div id={editorId}>
        {editing && (
          <LineEditor
            entry={entry}
            line={line}
            index={index}
            categories={categories}
            overrides={overrides}
            onDirtyChange={onDirtyChange}
            onCancel={close}
            onSave={(edit) => {
              if (onSave(edit)) close()
            }}
            onDelete={onDelete}
          />
        )}
      </div>
    </div>
  )
}

/* ---------------------------------------------------------------- editor de linea */

interface LineEditorProps {
  entry: Entry
  line: Line
  index: number
  categories: Category[]
  overrides: readonly ConceptMemory[]
  onDirtyChange: (dirty: boolean) => void
  onCancel: () => void
  onSave: (edit: LineEdit) => void
  onDelete: () => void
}

function LineEditor({
  entry,
  line,
  index,
  categories,
  overrides,
  onDirtyChange,
  onCancel,
  onSave,
  onDelete,
}: LineEditorProps) {
  const id = useId()
  const amountRef = useRef<HTMLInputElement>(null)
  const type = entry.type
  const isHucha = type === 'ahorro'
  const detect = (concept: string) => detectCategory(concept, type, { categories, overrides }).categoryId

  const [concept, setConcept] = useState(line.concept)
  // En la hucha el signo va en Meter / Sacar y el campo muestra el importe sin signo.
  const [direction, setDirection] = useState<HuchaDirection>(line.amountCents < 0 ? 'out' : 'in')
  const sign = isHucha && direction === 'out' ? -1 : 1
  const [amountText, setAmountText] = useState(() => centsToInput(Math.abs(line.amountCents)))
  const parsed = parseAmount(amountText)
  const signedCents = parsed === null ? null : parsed * sign
  const [categoryId, setCategoryId] = useState(line.categoryId)
  // Misma regla que el registro: si la categoria no se toca, sigue al concepto (autodeteccion).
  const [picked, setPicked] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [creating, setCreating] = useState(false)

  const typeCategories = categories.filter((c) => c.kind === type)
  const selected = typeCategories.find((c) => c.id === categoryId) ?? typeCategories[0]

  // Hay cambios sin guardar respecto a la linea guardada (lo que updateLine consideraria un cambio).
  const dirty =
    concept.trim() !== line.concept ||
    signedCents !== line.amountCents ||
    (!isHucha && (selected?.id ?? line.categoryId) !== line.categoryId)
  useEffect(() => {
    onDirtyChange(dirty)
  }, [dirty, onDirtyChange])
  // Al desmontarse (guardar, cancelar, borrar o abrir otra) ya no queda borrador.
  useEffect(() => () => onDirtyChange(false), [onDirtyChange])

  // Enter en el concepto no envia el formulario: pasa al importe.
  const conceptKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key !== 'Enter' || e.nativeEvent.isComposing) return
    e.preventDefault()
    amountRef.current?.focus()
  }

  // Mismo criterio que el registro: si el concepto nuevo ya se uso, toma su categoria recordada;
  // si no, la autodetectada. Una eleccion a mano (picked) se respeta.
  const changeConcept = (value: string) => {
    setConcept(value)
    if (!picked && !isHucha && value.trim() !== line.concept.trim()) setCategoryId(detect(value))
  }

  const pick = (catId: string) => {
    setCategoryId(catId)
    setPicked(true)
  }

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (parsed === null || signedCents === null || parsed <= 0) {
      setError(amountText.trim() ? 'Ese importe no es válido.' : 'Falta el importe.')
      return
    }
    if (parsed > MAX_CENTS) {
      setError(`Máximo ${MAX_EUROS_LABEL}.`)
      return
    }
    setError(null)
    onSave({ concept, amountCents: signedCents, categoryId: selected?.id ?? line.categoryId })
  }

  const errId = `${id}-err`
  return (
    <>
      <form className="line-edit" onSubmit={submit} noValidate aria-label={`Editar línea ${index + 1}`}>
        <div className="line__inputs">
          <label className="sr-only" htmlFor={`${id}-c`}>
            Concepto
          </label>
          <input
            id={`${id}-c`}
            className="line__concept"
            value={concept}
            placeholder={isHucha ? 'Cuenta ahorro...' : 'Concepto'}
            autoComplete="off"
            autoCapitalize="sentences"
            maxLength={LIMITS.text}
            enterKeyHint="next"
            onChange={(e) => changeConcept(e.target.value)}
            onKeyDown={conceptKeyDown}
          />
          <label className="sr-only" htmlFor={`${id}-a`}>
            Importe en euros
          </label>
          <div className="line__amount">
            <input
              ref={amountRef}
              id={`${id}-a`}
              className="num"
              style={{ '--chars': amountText.length } as CSSProperties}
              value={amountText}
              placeholder="0,00"
              inputMode="decimal"
              autoComplete="off"
              enterKeyHint="done"
              aria-invalid={error ? true : undefined}
              aria-describedby={error ? errId : undefined}
              onChange={(e) => {
                setAmountText(e.target.value)
                if (error) setError(null)
              }}
            />
            <span aria-hidden="true">€</span>
          </div>
        </div>
        {error && (
          <p className="field-error" id={errId}>
            {error}
          </p>
        )}

        {isHucha && <DirectionToggle value={direction} onChange={setDirection} />}

        {!isHucha && selected && (
          <CategoryGrid
            label={`Categoría de la línea ${index + 1}`}
            categories={typeCategories}
            selectedId={selected.id}
            onSelect={pick}
            onCreate={() => setCreating(true)}
          />
        )}

        <div className="line-edit__actions">
          <button type="button" className="btn btn--danger-ghost btn--icon" aria-label="Borrar esta línea" onClick={onDelete}>
            <Trash size={20} weight="bold" aria-hidden="true" />
          </button>
          <button type="button" className="btn btn--ghost" onClick={onCancel}>
            Cancelar
          </button>
          <button type="submit" className="btn btn--primary">
            Guardar
          </button>
        </div>
      </form>

      {!isHucha && (
        <Sheet open={creating} onClose={() => setCreating(false)} title="Nueva categoría">
          <CategoryEditor
            kind={type}
            onDone={(createdId) => {
              if (createdId) pick(createdId)
              setCreating(false)
            }}
          />
        </Sheet>
      )}
    </>
  )
}
