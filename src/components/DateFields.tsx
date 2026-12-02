import { useMemo } from 'react'
import {
  dayNumber,
  daysOfWeek,
  monthKey,
  monthName,
  monthsInRange,
  rangeLabel,
  suggestDayForWeek,
  todayISO,
  weekOf,
  weekRange,
  weekdayShort,
} from '../lib/dates'
import { SelectField } from './SelectField'

interface DateFieldsProps {
  date: string
  onChange: (date: string) => void
  startDate: string
  weeks: number
}

/**
 * Semana + dia siempre coherentes: la fecha es el unico estado.
 * Elegir semana sugiere un dia de esa semana; elegir dia fija la semana.
 */
export function DateFields({ date, onChange, startDate, weeks }: DateFieldsProps) {
  const week = weekOf(date, startDate, weeks) ?? 1
  const months = useMemo(() => monthsInRange(startDate, weeks), [startDate, weeks])
  const weekDays = daysOfWeek(week, startDate)
  const today = todayISO()

  return (
    <div className="date-fields">
      <div className="date-fields__row">
        <SelectField
          label="Semana"
          display={<><b className="num">{week}</b><small>de {weeks}</small></>}
          value={week}
          onChange={(e) => onChange(suggestDayForWeek(Number(e.target.value), date, startDate, weeks))}
        >
          {Array.from({ length: weeks }, (_, i) => {
            const r = weekRange(i + 1, startDate)
            return (
              <option key={i} value={i + 1}>
                Semana {i + 1}: {rangeLabel(r.start, r.end)}
              </option>
            )
          })}
        </SelectField>

        <SelectField
          label={`Día, ${monthName(monthKey(date)).toLowerCase()}`}
          display={<><b>{weekdayShort(date)}</b> <span className="num">{dayNumber(date)}</span></>}
          value={date}
          onChange={(e) => onChange(e.target.value)}
        >
          {months.map((m) => (
            <optgroup key={m.key} label={m.label}>
              {m.days.map((d) => (
                <option key={d} value={d}>
                  {weekdayShort(d)} {dayNumber(d)} (semana {weekOf(d, startDate, weeks)})
                </option>
              ))}
            </optgroup>
          ))}
        </SelectField>
      </div>

      <div className="week-days" role="group" aria-label={`Días de la semana ${week}`}>
        {weekDays.map((d) => (
          <button
            key={d}
            type="button"
            className="week-days__day"
            aria-pressed={d === date}
            aria-label={`${weekdayShort(d)} ${dayNumber(d)} ${monthName(monthKey(d)).toLowerCase()}${d === today ? ', hoy' : ''}`}
            data-today={d === today || undefined}
            onClick={() => onChange(d)}
          >
            <small>{weekdayShort(d).charAt(0).toUpperCase()}</small>
            <span className="num">{dayNumber(d)}</span>
          </button>
        ))}
      </div>
    </div>
  )
}
