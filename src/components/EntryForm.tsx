import { Minus, PiggyBank, Plus, Trash, X, type Icon } from '@phosphor-icons/react'
import { useId, useMemo, useRef, useState, type CSSProperties, type FormEvent } from 'react'
import { flushSync } from 'react-dom'
import { ADJUST_CONCEPT, addEntry, updateEntry, type EntryDraft } from '../lib/actions'
import { detectCategory, normalizeConcept } from '../lib/categorize'
import { clampToRange, currentWeek, suggestDayForWeek, todayISO, weekOf } from '../lib/dates'
import { centsToInput, formatEUR, MAX_CENTS, parseAmount, parseSignedAmount } from '../lib/money'
import { LIMITS, newId } from '../lib/storage'
import type { Category, Entry, EntryType } from '../lib/types'
import { commit, useAppData } from '../state/store'
import { useUI } from '../state/ui'
import { CategoryEditor } from './CategoryEditor'
import { CategoryGrid } from './CategoryGrid'
import { DateFields } from './DateFields'
import { DirectionToggle, type HuchaDirection } from './DirectionToggle'
import { Sheet } from './Sheet'

interface DraftLine {
  key: string
  concept: string
  amountText: string
  categoryId: string
  /** true si la categoria la eligio la persona (no se vuelve a autodetectar) */
  manual: boolean
  /**
   * true si `manual` viene del movimiento guardado (al editar) y no de una eleccion
   * hecha ahora: si cambia el concepto, se vuelve a autodetectar.
   */
  inherited: boolean
  /** recien anadida con "+": entra con efecto elastico */
  fresh: boolean
}

export interface SavedInfo {
  week: number
  type: EntryType
  /** Movimiento de hucha que saca dinero (total negativo). */
  withdrawal: boolean
  button: HTMLElement | null
}

/** Cuantas sugerencias de concepto se ensenan a la vez. */
const MAX_SUGGESTIONS = 6
/** Los ajustes de saldo los crea la app: no se sugieren como concepto. */
const ADJUST_KEY = normalizeConcept(ADJUST_CONCEPT)

interface EntryFormProps {
  mode: 'create' | 'edit'
  initial?: Entry
  /** Fecha local de hoy; al cambiar (app reanudada otro dia) se recalcula la fecha sugerida. */
  today?: string
  onSaved?: (info: SavedInfo) => void
  onDelete?: () => void
}

function emptyLine(categoryId: string, fresh = false): DraftLine {
  return { key: newId(), concept: '', amountText: '', categoryId, manual: false, inherited: false, fresh }
}

const MAX_EUROS_LABEL = formatEUR(MAX_CENTS)

const TYPE_OPTIONS: { type: EntryType; label: string; icon: Icon }[] = [
  { type: 'gasto', label: 'Gasto', icon: Minus },
  { type: 'ingreso', label: 'Ingreso', icon: Plus },
  { type: 'ahorro', label: 'Hucha', icon: PiggyBank },
]

const CONCEPT_PLACEHOLDER: Record<EntryType, string> = {
  gasto: 'Mercadona, cine, bus...',
  ingreso: 'Nómina, bizum...',
  ahorro: 'Cuenta ahorro, lo que sobró...',
}

/** Texto del importe al editar: en la hucha, una linea de signo contrario al movimiento lleva "−". */
function amountToInput(cents: number, sign: 1 | -1): string {
  const text = centsToInput(Math.abs(cents))
  return Math.sign(cents) === sign ? text : `−${text}`
}

export function EntryForm({ mode, initial, today = todayISO(), onSaved, onDelete }: EntryFormProps) {
  const data = useAppData()
  const { toast } = useUI()
  const formId = useId()
  const saveRef = useRef<HTMLButtonElement>(null)
  const conceptRefs = useRef(new Map<string, HTMLInputElement>())

  const detect = (concept: string, type: EntryType) =>
    detectCategory(concept, type, { categories: data.categories, overrides: data.keywordOverrides }).categoryId

  const [type, setType] = useState<EntryType>(initial?.type ?? 'gasto')
  // Meter / Sacar (solo hucha). Al editar, lo decide el signo del total guardado.
  const [direction, setDirection] = useState<HuchaDirection>(() =>
    initial?.type === 'ahorro' && initial.lines.reduce((s, l) => s + l.amountCents, 0) < 0 ? 'out' : 'in',
  )
  const sign: 1 | -1 = type === 'ahorro' && direction === 'out' ? -1 : 1
  /** Dia sugerido para "hoy": el propio hoy si cae en el reto, o el extremo mas cercano. */
  const suggestedDate = (day: string) =>
    suggestDayForWeek(
      currentWeek(data.startDate, data.weeks, day),
      clampToRange(day, data.startDate, data.weeks),
      data.startDate,
      data.weeks,
      day,
    )

  const [date, setDate] = useState<string>(() => (initial ? initial.date : suggestedDate(today)))
  // Si la persona elige fecha a mano se respeta; si no, la fecha sigue al dia real.
  const [dateTouched, setDateTouched] = useState(false)
  const [syncedToday, setSyncedToday] = useState(today)
  if (syncedToday !== today) {
    // La PWA se reanudo otro dia (visibilitychange): se recalcula el dia sugerido.
    setSyncedToday(today)
    if (mode === 'create' && !dateTouched) setDate(suggestedDate(today))
  }

  const changeDate = (next: string) => {
    setDateTouched(true)
    setDate(next)
  }
  const [lines, setLines] = useState<DraftLine[]>(() =>
    initial
      ? initial.lines.map((l) => ({
          key: l.id,
          concept: l.concept,
          amountText:
            initial.type === 'ahorro' ? amountToInput(l.amountCents, sign) : centsToInput(l.amountCents),
          categoryId: l.categoryId,
          // Al editar se respeta la categoria guardada salvo que cambie el concepto.
          manual: l.categoryId !== detect(l.concept, initial.type),
          inherited: l.categoryId !== detect(l.concept, initial.type),
          fresh: false,
        }))
      : [emptyLine(detect('', 'gasto'))],
  )
  const [activeKey, setActiveKey] = useState<string>(() => lines[0].key)
  const [errors, setErrors] = useState<Record<string, string>>({})
  const [formError, setFormError] = useState<string | null>(null)
  const [plusTurns, setPlusTurns] = useState(0)
  const [creatingFor, setCreatingFor] = useState<string | null>(null)

  const byId = useMemo(() => new Map(data.categories.map((c) => [c.id, c])), [data.categories])
  const typeCategories = data.categories.filter((c) => c.kind === type)
  /** Los aportes a la hucha no tienen cuadricula ni autodeteccion: solo concepto + importe. */
  const isHucha = type === 'ahorro'

  /** Categoria valida para la linea (si la guardada ya no existe, se autodetecta). */
  const resolveCategory = (l: DraftLine): Category => {
    const c = byId.get(l.categoryId)
    if (c && c.kind === type) return c
    return byId.get(detect(l.concept, type))!
  }

  /** Importe de una linea ya con su signo. En gasto e ingreso no se admite "-". */
  const lineCents = (text: string): number | null => {
    if (!isHucha) return parseAmount(text)
    const cents = parseSignedAmount(text)
    return cents === null ? null : cents * sign
  }

  const totalCents = lines.reduce((sum, l) => sum + (lineCents(l.amountText) ?? 0), 0)
  const week = weekOf(date, data.startDate, data.weeks) ?? 1

  /** Conceptos ya usados con este tipo, el mas reciente primero y sin repetir (por concepto normalizado). */
  const pastConcepts = useMemo(() => {
    const seen = new Map<string, string>()
    const recent = [...data.entries].sort((a, b) => Date.parse(b.updatedAt) - Date.parse(a.updatedAt))
    for (const e of recent) {
      if (e.type !== type) continue
      for (const l of e.lines) {
        const key = normalizeConcept(l.concept)
        if (key && key !== ADJUST_KEY && !seen.has(key)) seen.set(key, l.concept.trim())
      }
    }
    return [...seen].map(([key, text]) => ({ key, text }))
  }, [data.entries, type])

  /** Sugerencias para la linea activa: recientes si esta vacia; si no, las que empiezan igual (por palabra). */
  const suggestionsFor = (concept: string) => {
    const q = normalizeConcept(concept)
    const list = q ? pastConcepts.filter((c) => c.key !== q && ` ${c.key}`.includes(` ${q}`)) : pastConcepts
    return list.slice(0, MAX_SUGGESTIONS)
  }

  /* ---------------------------------------------------------------- cambios */

  const patchLine = (key: string, patch: Partial<DraftLine>) =>
    setLines((ls) => ls.map((l) => (l.key === key ? { ...l, ...patch } : l)))

  const changeConcept = (key: string, concept: string) => {
    setLines((ls) =>
      ls.map((l) => {
        if (l.key !== key) return l
        // Una eleccion manual heredada del guardado se descarta al cambiar el concepto.
        const manual = l.manual && !l.inherited
        return { ...l, concept, manual, inherited: false, categoryId: manual ? l.categoryId : detect(concept, type) }
      }),
    )
  }

  /** Elige un concepto sugerido: lo escribe (con su categoria recordada) y pasa al importe. */
  const pickSuggestion = (key: string, concept: string) => {
    // Elegir una sugerencia es elegir su categoria recordada: se descarta la eleccion manual previa.
    patchLine(key, { manual: false, inherited: false })
    changeConcept(key, concept)
    document.getElementById(`${formId}-${key}-a`)?.focus()
  }

  const changeType = (next: EntryType) => {
    if (next === type) return
    setType(next)
    setLines((ls) =>
      ls.map((l) => {
        const keep = l.manual && byId.get(l.categoryId)?.kind === next
        return keep ? l : { ...l, manual: false, inherited: false, categoryId: detect(l.concept, next) }
      }),
    )
  }

  const pickCategory = (key: string, categoryId: string) =>
    patchLine(key, { categoryId, manual: true, inherited: false })

  const canAddLine = lines.length < LIMITS.linesPerEntry

  const addLine = () => {
    if (!canAddLine) return
    const line = emptyLine(detect('', type), true)
    // flushSync: el input nuevo existe ya en el DOM y se enfoca dentro del mismo toque,
    // que es la unica forma de que iOS abra el teclado.
    flushSync(() => {
      setLines((ls) => [...ls, line])
      setActiveKey(line.key)
      setPlusTurns((t) => t + 1)
    })
    conceptRefs.current.get(line.key)?.focus()
  }

  const removeLine = (key: string) => {
    const next = lines.filter((l) => l.key !== key)
    setLines(next)
    if (key === activeKey) setActiveKey(next[next.length - 1].key)
    setErrors(({ [key]: _omit, ...rest }) => rest)
  }

  /* ---------------------------------------------------------------- guardar */

  const submit = (e: FormEvent) => {
    e.preventDefault()
    const nextErrors: Record<string, string> = {}
    const valid: { line: DraftLine; cents: number; categoryId: string }[] = []
    for (const l of lines) {
      const empty = !l.concept.trim() && !l.amountText.trim()
      if (empty) continue
      const cents = lineCents(l.amountText)
      if (cents === null || cents === 0 || (!isHucha && cents < 0)) {
        nextErrors[l.key] = l.amountText.trim() ? 'Ese importe no es válido.' : 'Falta el importe.'
        continue
      }
      if (Math.abs(cents) > MAX_CENTS) {
        nextErrors[l.key] = `Máximo ${MAX_EUROS_LABEL}.`
        continue
      }
      valid.push({ line: l, cents, categoryId: resolveCategory(l).id })
    }
    setErrors(nextErrors)
    const firstError = Object.keys(nextErrors)[0]
    if (firstError) {
      setFormError(null)
      setActiveKey(firstError)
      return
    }
    if (valid.length === 0) {
      setFormError('Añade al menos un importe.')
      return
    }
    setFormError(null)

    const draft: EntryDraft = {
      date,
      type,
      lines: valid.map((v) => ({ concept: v.line.concept.trim(), amountCents: v.cents, categoryId: v.categoryId })),
    }
    const withdrawal = isHucha && valid.reduce((s, v) => s + v.cents, 0) < 0
    const result = commit((d) => (mode === 'edit' && initial ? updateEntry(d, initial.id, draft) : addEntry(d, draft)))
    if (!result.ok) {
      toast(result.error, { tone: 'error' })
      return
    }
    onSaved?.({ week, type, withdrawal, button: saveRef.current })
    if (mode === 'create') {
      const fresh = emptyLine(detect('', type))
      setLines([fresh])
      // Tras sacar dinero, el siguiente movimiento vuelve a "Meter" (lo habitual).
      setDirection('in')
      setActiveKey(fresh.key)
    }
  }

  /* ---------------------------------------------------------------- vista */

  return (
    <>
      <form className="entry-form" onSubmit={submit} noValidate aria-describedby={formError ? `${formId}-err` : undefined}>
        <div
          className="seg seg--type"
          role="group"
          aria-label="Tipo de movimiento"
          data-kind={type}
          style={{ '--i': TYPE_OPTIONS.findIndex((o) => o.type === type) } as CSSProperties}
        >
          <span className="seg__ind" aria-hidden="true" />
          {TYPE_OPTIONS.map(({ type: t, label, icon: TypeIcon }) => (
            <button key={t} type="button" aria-pressed={type === t} onClick={() => changeType(t)}>
              <TypeIcon size={16} weight={t === 'ahorro' ? 'fill' : 'bold'} aria-hidden="true" /> {label}
            </button>
          ))}
        </div>
        {isHucha && (
          <>
            <DirectionToggle value={direction} onChange={setDirection} />
            <p className="hint hint--hucha">
              {direction === 'in'
                ? 'Dinero que pasas a tu cuenta de ahorro. No cuenta como ingreso ni como gasto, pero llena el tarro de la semana.'
                : 'Dinero que sacas de tu cuenta de ahorro. Resta de la hucha y vacía el tarro de la semana (como mucho hasta 0).'}
            </p>
          </>
        )}

        <DateFields date={date} onChange={changeDate} startDate={data.startDate} weeks={data.weeks} />

        <div className="ticket" data-kind={type} data-out={sign < 0 || undefined}>
          <ol className="ticket__lines" aria-label="Líneas de importe">
            {lines.map((l, i) => {
              const cat = resolveCategory(l)
              const active = l.key === activeKey
              const err = errors[l.key]
              const errId = `${formId}-${l.key}-err`
              const gridId = `${formId}-${l.key}-cats`
              return (
                <li key={l.key} className={`line${l.fresh ? ' line--fresh' : ''}`} data-active={active || undefined}>
                  <div className="line__inputs">
                    <label className="sr-only" htmlFor={`${formId}-${l.key}-c`}>
                      Concepto de la línea {i + 1}
                    </label>
                    <input
                      id={`${formId}-${l.key}-c`}
                      ref={(el) => {
                        if (el) conceptRefs.current.set(l.key, el)
                        else conceptRefs.current.delete(l.key)
                      }}
                      className="line__concept"
                      value={l.concept}
                      placeholder={CONCEPT_PLACEHOLDER[type]}
                      autoComplete="off"
                      autoCapitalize="sentences"
                      maxLength={LIMITS.text}
                      enterKeyHint="next"
                      onFocus={() => setActiveKey(l.key)}
                      onChange={(e) => changeConcept(l.key, e.target.value)}
                      onKeyDown={(e) => {
                        // Enter en el concepto no envia el formulario: pasa al importe.
                        if (e.key !== 'Enter' || e.nativeEvent.isComposing) return
                        e.preventDefault()
                        document.getElementById(`${formId}-${l.key}-a`)?.focus()
                      }}
                    />
                    <label className="sr-only" htmlFor={`${formId}-${l.key}-a`}>
                      Importe de la línea {i + 1} en euros
                    </label>
                    <div className="line__amount">
                      <input
                        id={`${formId}-${l.key}-a`}
                        className="num"
                        style={{ '--chars': l.amountText.length } as CSSProperties}
                        value={l.amountText}
                        placeholder="0,00"
                        inputMode="decimal"
                        autoComplete="off"
                        enterKeyHint="done"
                        aria-invalid={err ? true : undefined}
                        aria-describedby={err ? errId : undefined}
                        onFocus={() => setActiveKey(l.key)}
                        onChange={(e) => {
                          patchLine(l.key, { amountText: e.target.value })
                          if (errors[l.key]) setErrors(({ [l.key]: _omit, ...rest }) => rest)
                        }}
                      />
                      <span aria-hidden="true">€</span>
                    </div>
                  </div>

                  {(!isHucha || lines.length > 1) && (
                  <div className="line__meta">
                    {!isHucha && (
                      <button
                        type="button"
                        className="chip"
                        aria-expanded={active}
                        aria-controls={gridId}
                        onClick={() => setActiveKey(l.key)}
                      >
                        <i className="swatch swatch--sm" style={{ background: cat.color }} aria-hidden="true" />
                        <span>{cat.name}</span>
                        {!l.manual && l.concept.trim() && <small className="chip__tag">auto</small>}
                      </button>
                    )}
                    {lines.length > 1 && (
                      <button
                        type="button"
                        className="icon-btn icon-btn--sm"
                        aria-label={`Quitar la línea ${i + 1}`}
                        onClick={() => removeLine(l.key)}
                      >
                        <X size={16} weight="bold" />
                      </button>
                    )}
                  </div>
                  )}

                  {err && (
                    <p className="field-error" id={errId}>
                      {err}
                    </p>
                  )}

                  {active && (
                    <ConceptSuggestions
                      items={suggestionsFor(l.concept)}
                      lineNumber={i + 1}
                      colorOf={(concept) => (isHucha ? undefined : byId.get(detect(concept, type))?.color)}
                      onPick={(concept) => pickSuggestion(l.key, concept)}
                    />
                  )}

                  {active && !isHucha && (
                    <div id={gridId} className="line__cats">
                      <CategoryGrid
                        label={`Categoría de la línea ${i + 1}`}
                        categories={typeCategories}
                        selectedId={cat.id}
                        onSelect={(id) => pickCategory(l.key, id)}
                        onCreate={() => setCreatingFor(l.key)}
                      />
                    </div>
                  )}
                </li>
              )
            })}
          </ol>

          <div className="ticket__total">
            <div>
              <span className="label">Total</span>
              <output className="ticket__sum num" aria-live="polite">
                {formatEUR(totalCents)}
              </output>
            </div>
            <button
              type="button"
              className="add-btn"
              aria-label="Añadir otra línea de importe"
              style={{ transform: `rotate(${plusTurns * 90}deg)` }}
              disabled={!canAddLine}
              onClick={addLine}
            >
              <Plus size={22} weight="bold" aria-hidden="true" />
            </button>
          </div>
        </div>

        {formError && (
          <p className="field-error field-error--form" id={`${formId}-err`} role="alert">
            {formError}
          </p>
        )}

        <div className="save-bar">
          {mode === 'edit' && onDelete && (
            <button type="button" className="btn btn--danger-ghost btn--icon" onClick={onDelete} aria-label="Borrar movimiento">
              <Trash size={20} weight="bold" aria-hidden="true" />
            </button>
          )}
          <button ref={saveRef} type="submit" className="btn btn--primary btn--save">
            {mode === 'edit' ? 'Guardar cambios' : sign < 0 ? 'Sacar de la hucha' : 'Guardar en la hucha'}
          </button>
        </div>
      </form>

      <Sheet open={creatingFor !== null} onClose={() => setCreatingFor(null)} title="Nueva categoría">
        <CategoryEditor
          kind={type}
          onDone={(id) => {
            if (id && creatingFor) pickCategory(creatingFor, id)
            setCreatingFor(null)
          }}
        />
      </Sheet>
    </>
  )
}

/* ---------------------------------------------------------------- piezas */

interface ConceptSuggestionsProps {
  items: { key: string; text: string }[]
  lineNumber: number
  /** Color de la categoria recordada para el concepto (sin color en la hucha). */
  colorOf: (concept: string) => string | undefined
  onPick: (concept: string) => void
}

/** Conceptos ya usados: al tocar uno se escribe con su categoria recordada. */
function ConceptSuggestions({ items, lineNumber, colorOf, onPick }: ConceptSuggestionsProps) {
  if (items.length === 0) return null
  return (
    <ul className="suggest" aria-label={`Conceptos usados antes, línea ${lineNumber}`}>
      {items.map((c) => {
        const color = colorOf(c.text)
        return (
          <li key={c.key}>
            <button type="button" className="suggest__chip" onClick={() => onPick(c.text)}>
              {color && <i className="suggest__dot" style={{ background: color }} aria-hidden="true" />}
              {c.text}
            </button>
          </li>
        )
      })}
    </ul>
  )
}
