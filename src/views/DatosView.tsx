import { Funnel, Tray } from '@phosphor-icons/react'
import { useCallback, useEffect, useMemo, useRef, useState, type RefObject } from 'react'
import { EntryForm } from '../components/EntryForm'
import { EntryGroup, EntryRow } from '../components/EntryRows'
import { HuchaButton } from '../components/HuchaSheets'
import { Sheet } from '../components/Sheet'
import { SelectField } from '../components/SelectField'
import { deleteEntry, deleteLine, restoreEntry, restoreLine, updateLine, type LineEdit } from '../lib/actions'
import {
  allDays,
  dayNumber,
  daysOfWeek,
  longDayLabel,
  monthKey,
  monthName,
  monthsInRange,
  rangeLabel,
  weekOf,
  weekRange,
  weekdayShort,
} from '../lib/dates'
import { formatEUR, formatEURSigned } from '../lib/money'
import { filterEntries, groupByDay, NO_FILTER, summarize, type EntryFilter } from '../lib/totals'
import type { Entry, EntryType } from '../lib/types'
import { commit, useAppData } from '../state/store'
import { useUI } from '../state/ui'

const TYPE_FILTERS: { type: EntryType | null; label: string }[] = [
  { type: null, label: 'Todos' },
  { type: 'gasto', label: 'Gastos' },
  { type: 'ingreso', label: 'Ingresos' },
  { type: 'ahorro', label: 'Hucha' },
]

interface DatosViewProps {
  onGoToRegistro: () => void
  today: string
  pillRef: RefObject<HTMLElement | null>
}

export function DatosView({ onGoToRegistro, today, pillRef }: DatosViewProps) {
  const data = useAppData()
  const { toast, confirm } = useUI()
  const { startDate, weeks } = data
  // Los filtros son estado de UI local: no se guardan en el documento.
  const [filter, setFilter] = useState<EntryFilter>(NO_FILTER)
  const [editing, setEditing] = useState<Entry | null>(null)
  // Acordeones abiertos y linea en edicion: estado de UI, no se guarda.
  const [openIds, setOpenIds] = useState<ReadonlySet<string>>(() => new Set())
  const [editingLine, setEditingLine] = useState<string | null>(null)
  // Si el borrador de la linea abierta tiene cambios. Ref: solo se consulta al cambiar de linea.
  const lineDirty = useRef(false)
  const setLineDirty = useCallback((dirty: boolean) => {
    lineDirty.current = dirty
  }, [])

  /** Abre otra linea (o cierra la actual). Si el borrador tiene cambios, pregunta antes de descartarlo. */
  const requestEditLine = async (lineId: string | null): Promise<boolean> => {
    if (lineId === editingLine) return true
    if (editingLine !== null && lineDirty.current) {
      const ok = await confirm({
        title: 'Descartar cambios',
        message: <p>La línea que estabas editando tiene cambios sin guardar.</p>,
        confirmLabel: 'Descartar',
        danger: true,
      })
      if (!ok) return false
    }
    lineDirty.current = false
    setEditingLine(lineId)
    return true
  }

  /** Cierra el editor sin preguntar: tras guardar, cancelar o borrar. */
  const closeLine = () => {
    lineDirty.current = false
    setEditingLine(null)
  }

  // Tras borrar una linea, el foco pasa a la cabecera del movimiento (o a su fila, si queda una sola linea).
  const daysRef = useRef<HTMLDivElement>(null)
  const focusAfterCommit = useRef<string | null>(null)
  useEffect(() => {
    const id = focusAfterCommit.current
    if (!id) return
    focusAfterCommit.current = null
    daysRef.current?.querySelector<HTMLElement>(`[data-entry-head="${CSS.escape(id)}"]`)?.focus({ preventScroll: true })
  }, [data.entries])

  const toggleOpen = async (entry: Entry) => {
    const willOpen = !openIds.has(entry.id)
    // Al plegar, se descarta la edicion de cualquier linea de ese movimiento (preguntando si hay cambios).
    if (!willOpen && entry.lines.some((l) => l.id === editingLine) && !(await requestEditLine(null))) return
    setOpenIds((prev) => {
      const next = new Set(prev)
      if (willOpen) next.add(entry.id)
      else next.delete(entry.id)
      return next
    })
  }

  const months = useMemo(() => monthsInRange(startDate, weeks), [startDate, weeks])

  // Opciones coherentes entre si: las semanas que tocan el mes y los dias de ambos.
  const weekOptions = useMemo(() => {
    const all = Array.from({ length: weeks }, (_, i) => i + 1)
    if (!filter.month) return all
    return all.filter((w) => daysOfWeek(w, startDate).some((d) => monthKey(d) === filter.month))
  }, [filter.month, startDate, weeks])

  const dayOptions = useMemo(
    () =>
      allDays(startDate, weeks).filter(
        (d) =>
          (!filter.week || weekOf(d, startDate, weeks) === filter.week) &&
          (!filter.month || monthKey(d) === filter.month),
      ),
    [filter.week, filter.month, startDate, weeks],
  )

  const setWeek = (week: number | null) =>
    setFilter((f) => ({
      ...f,
      week,
      day: f.day && week && weekOf(f.day, startDate, weeks) !== week ? null : f.day,
    }))

  const setMonth = (month: string | null) =>
    setFilter((f) => {
      const weekFits = !month || !f.week || daysOfWeek(f.week, startDate).some((d) => monthKey(d) === month)
      return {
        ...f,
        week: weekFits ? f.week : null,
        month,
        day: f.day && month && monthKey(f.day) !== month ? null : f.day,
      }
    })

  const filtered = useMemo(
    () => filterEntries(data.entries, filter, startDate, weeks),
    [data.entries, filter, startDate, weeks],
  )
  const totals = useMemo(() => summarize(filtered), [filtered])
  const groups = useMemo(() => groupByDay(filtered), [filtered])
  const catById = useMemo(() => new Map(data.categories.map((c) => [c.id, c])), [data.categories])
  const hasFilter = filter.week !== null || filter.month !== null || filter.day !== null || filter.type !== null

  const remove = (entry: Entry) => {
    const r = commit((d) => deleteEntry(d, entry.id))
    if (!r.ok) return toast(r.error, { tone: 'error' })
    setEditing(null)
    toast('Movimiento borrado', {
      action: {
        label: 'Deshacer',
        onClick: () => {
          const undo = commit((d) => restoreEntry(d, entry))
          if (!undo.ok) toast(undo.error, { tone: 'error' })
        },
      },
    })
  }

  const saveLine = (entry: Entry, lineId: string, edit: LineEdit): boolean => {
    let changed = false
    const r = commit((d) => {
      const next = updateLine(d, entry.id, lineId, edit)
      changed = next !== d
      return next
    })
    if (!r.ok) {
      toast(r.error, { tone: 'error' })
      return false
    }
    // Sin cambios no hay nada que confirmar: solo se cierra el editor.
    if (changed) toast('Línea guardada')
    return true
  }

  const removeLine = (entry: Entry, lineId: string) => {
    closeLine()
    // La ultima linea se lleva el movimiento entero, con el mismo deshacer de siempre.
    if (entry.lines.length === 1) return remove(entry)
    const index = entry.lines.findIndex((l) => l.id === lineId)
    const line = entry.lines[index]
    if (!line) return
    focusAfterCommit.current = entry.id
    const r = commit((d) => deleteLine(d, entry.id, lineId))
    if (!r.ok) {
      focusAfterCommit.current = null
      return toast(r.error, { tone: 'error' })
    }
    toast('Línea borrada', {
      action: {
        label: 'Deshacer',
        onClick: () => {
          // Solo vuelve esa linea; los cambios hechos despues en el movimiento se conservan.
          // Si entretanto se borro el movimiento entero, se recupera tal y como estaba.
          const undo = commit((d) =>
            d.entries.some((e) => e.id === entry.id) ? restoreLine(d, entry.id, line, index) : restoreEntry(d, entry),
          )
          if (!undo.ok) toast(undo.error, { tone: 'error' })
        },
      },
    })
  }

  return (
    <div className="stack">
      <div className="filters" role="group" aria-label="Filtros">
        <SelectField
          label="Semana"
          display={filter.week ? <b className="num">{filter.week}</b> : 'Todas'}
          value={filter.week ?? ''}
          onChange={(e) => setWeek(e.target.value ? Number(e.target.value) : null)}
        >
          <option value="">Todas las semanas</option>
          {weekOptions.map((w) => {
            const r = weekRange(w, startDate)
            return (
              <option key={w} value={w}>
                Semana {w}: {rangeLabel(r.start, r.end)}
              </option>
            )
          })}
        </SelectField>
        <SelectField
          label="Mes"
          display={filter.month ? monthName(filter.month).slice(0, 3) : 'Todos'}
          value={filter.month ?? ''}
          onChange={(e) => setMonth(e.target.value || null)}
        >
          <option value="">Todos los meses</option>
          {months.map((m) => (
            <option key={m.key} value={m.key}>
              {m.label}
            </option>
          ))}
        </SelectField>
        <SelectField
          label="Día"
          display={filter.day ? <span className="num">{dayNumber(filter.day)}</span> : 'Todos'}
          value={filter.day ?? ''}
          onChange={(e) => setFilter((f) => ({ ...f, day: e.target.value || null }))}
        >
          <option value="">Todos los días</option>
          {dayOptions.map((d) => (
            <option key={d} value={d}>
              {weekdayShort(d)} {dayNumber(d)} {monthName(monthKey(d)).toLowerCase()}
            </option>
          ))}
        </SelectField>
      </div>
      <div className="seg seg--sm seg--types" role="group" aria-label="Tipo de movimiento">
        {TYPE_FILTERS.map((t) => (
          <button
            key={t.label}
            type="button"
            data-kind={t.type ?? undefined}
            aria-pressed={filter.type === t.type}
            onClick={() => setFilter((f) => ({ ...f, type: t.type }))}
          >
            {t.label}
          </button>
        ))}
      </div>
      {hasFilter && (
        <button type="button" className="link-btn" onClick={() => setFilter(NO_FILTER)}>
          Quitar filtros
        </button>
      )}

      {/* Totales de lo filtrado: el Ahorro total (balance + hucha) manda; el resto es desglose. */}
      <section className="kpi-total" aria-label={hasFilter ? 'Totales con los filtros actuales' : 'Totales'}>
        <dl>
          <dt>{hasFilter ? 'Ahorro (filtrado)' : 'Ahorro total'}</dt>
          <dd className="num" data-negative={totals.ahorro < 0 || undefined}>
            {formatEUR(totals.ahorro)}
          </dd>
        </dl>
        <HuchaButton today={today} pillRef={pillRef} tone="ink" />
      </section>
      <dl className="kpis">
        <div>
          <dt>Ingresos</dt>
          <dd className="num tone-ingreso">{formatEUR(totals.ingresos)}</dd>
        </div>
        <div>
          <dt>Gastos</dt>
          <dd className="num tone-gasto">{formatEUR(totals.gastos)}</dd>
        </div>
        <div>
          <dt>Balance</dt>
          <dd className="num">{formatEURSigned(totals.balance)}</dd>
        </div>
        <div>
          <dt>Hucha</dt>
          <dd className={`num ${totals.aportes < 0 ? 'tone-retirada' : 'tone-ahorro'}`}>{formatEUR(totals.aportes)}</dd>
        </div>
      </dl>

      {groups.length === 0 ? (
        data.entries.length === 0 ? (
          <div className="empty">
            <Tray size={36} weight="duotone" aria-hidden="true" />
            <p className="empty__title">Todavía no hay movimientos</p>
            <p>Lo que guardes en Registro aparecerá aquí, ordenado por día.</p>
            <button type="button" className="btn btn--primary" onClick={onGoToRegistro}>
              Ir a Registro
            </button>
          </div>
        ) : (
          <div className="empty">
            <Funnel size={36} weight="duotone" aria-hidden="true" />
            <p className="empty__title">Nada con estos filtros</p>
            <button type="button" className="btn btn--ghost" onClick={() => setFilter(NO_FILTER)}>
              Quitar filtros
            </button>
          </div>
        )
      ) : (
        <div className="days" ref={daysRef}>
          {groups.map((g) => (
            <section key={g.day} className="day" aria-labelledby={`dia-${g.day}`}>
              <h3 className="day__title" id={`dia-${g.day}`}>
                {longDayLabel(g.day)}
              </h3>
              <ul className="day__list">
                {g.entries.map((e) => (
                  <li key={e.id}>
                    {e.lines.length > 1 ? (
                      <EntryGroup
                        entry={e}
                        catById={catById}
                        categories={data.categories}
                        overrides={data.keywordOverrides}
                        open={openIds.has(e.id)}
                        onToggle={() => void toggleOpen(e)}
                        editingLineId={editingLine}
                        onEditLine={(lineId) => void requestEditLine(lineId)}
                        onCloseLine={closeLine}
                        onDirtyChange={setLineDirty}
                        onSaveLine={(lineId, edit) => saveLine(e, lineId, edit)}
                        onDeleteLine={(lineId) => removeLine(e, lineId)}
                        onEditEntry={setEditing}
                      />
                    ) : (
                      <EntryRow entry={e} catById={catById} onEdit={setEditing} />
                    )}
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
      )}

      <Sheet open={editing !== null} onClose={() => setEditing(null)} title="Editar movimiento">
        {editing && (
          <EntryForm
            mode="edit"
            initial={editing}
            onSaved={() => {
              setEditing(null)
              toast('Cambios guardados')
            }}
            onDelete={() => remove(editing)}
          />
        )}
      </Sheet>
    </div>
  )
}
