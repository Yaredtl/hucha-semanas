import { Plus, Scales } from '@phosphor-icons/react'
import { useId, useRef, useState, type CSSProperties, type FormEvent, type RefObject } from 'react'
import {
  addHuchaMovement,
  adjustBalance,
  adjustmentFor,
  HUCHA_CONCEPT_IN,
  HUCHA_CONCEPT_OUT,
} from '../lib/actions'
import { clampToRange, longDayLabel, weekOf } from '../lib/dates'
import { formatEUR, formatEURSigned, MAX_CENTS, parseAmount } from '../lib/money'
import { flyCoin } from '../lib/motion'
import { LIMITS } from '../lib/storage'
import { summarize } from '../lib/totals'
import { commit, useAppData } from '../state/store'
import { useUI } from '../state/ui'
import { DateFields } from './DateFields'
import { DirectionToggle, type HuchaDirection } from './DirectionToggle'
import { Sheet } from './Sheet'

/**
 * Accesos rapidos a la hucha desde Resumen y Base de datos:
 * - HuchaButton: "+ Hucha" abre una hoja para meter o sacar dinero cualquier dia del reto.
 * - AdjustButton: "Ajustar" cuadra el ahorro total con la cuenta de ahorro real.
 * Al guardar, la moneda vuela a la pastilla de la semana (o sale de ella si se saca dinero).
 */

const MAX_EUROS_LABEL = formatEUR(MAX_CENTS)

interface QuickProps {
  /** Fecha local de hoy (puede caer fuera del reto: se usa el dia mas cercano). */
  today: string
  /** Pastilla de la cabecera, destino (u origen) de la moneda. */
  pillRef: RefObject<HTMLElement | null>
  /** Variante visual del boton segun el fondo en el que va. */
  tone?: 'primary' | 'ink'
}

/** Meter: la moneda vuela del boton a la pastilla. Sacar: sale de la pastilla hacia el boton. */
function coinFlight(withdrawal: boolean, pill: HTMLElement | null, button: HTMLElement | null) {
  void (withdrawal ? flyCoin(pill, button) : flyCoin(button, pill))
}

/* ---------------------------------------------------------------- + Hucha */

export function HuchaButton({ today, pillRef, tone = 'primary' }: QuickProps) {
  const [open, setOpen] = useState(false)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const { toast } = useUI()

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        className={`btn btn--quick btn--quick-${tone}`}
        aria-label="Hucha: meter o sacar dinero"
        onClick={() => setOpen(true)}
      >
        <Plus size={18} weight="bold" aria-hidden="true" />
        Hucha
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} title="Hucha">
        <HuchaForm
          today={today}
          onSaved={(cents, week) => {
            setOpen(false)
            coinFlight(cents < 0, pillRef.current, buttonRef.current)
            toast(cents < 0 ? `Sacado de la hucha (semana ${week})` : `A la hucha de la semana ${week}`)
          }}
        />
      </Sheet>
    </>
  )
}

interface HuchaFormProps {
  today: string
  onSaved: (signedCents: number, week: number) => void
}

function HuchaForm({ today, onSaved }: HuchaFormProps) {
  const data = useAppData()
  const { toast } = useUI()
  const id = useId()
  const [direction, setDirection] = useState<HuchaDirection>('in')
  const [concept, setConcept] = useState(HUCHA_CONCEPT_IN)
  // Mientras no se toque, el concepto por defecto sigue a Meter / Sacar.
  const [conceptTouched, setConceptTouched] = useState(false)
  const [amountText, setAmountText] = useState('')
  const [date, setDate] = useState(() => clampToRange(today, data.startDate, data.weeks))
  const [error, setError] = useState<string | null>(null)

  const sign = direction === 'out' ? -1 : 1
  const parsed = parseAmount(amountText)
  const saved = summarize(data.entries).ahorro
  const after = parsed !== null && parsed > 0 ? saved + parsed * sign : null

  const changeDirection = (next: HuchaDirection) => {
    setDirection(next)
    if (!conceptTouched) setConcept(next === 'in' ? HUCHA_CONCEPT_IN : HUCHA_CONCEPT_OUT)
  }

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (parsed === null || parsed <= 0) {
      setError(amountText.trim() ? 'Ese importe no es válido.' : 'Falta el importe.')
      return
    }
    if (parsed > MAX_CENTS) {
      setError(`Máximo ${MAX_EUROS_LABEL}.`)
      return
    }
    const cents = parsed * sign
    const text = concept.trim() || (sign < 0 ? HUCHA_CONCEPT_OUT : HUCHA_CONCEPT_IN)
    const r = commit((d) => addHuchaMovement(d, { date, concept: text, amountCents: cents }))
    if (!r.ok) return toast(r.error, { tone: 'error' })
    onSaved(cents, weekOf(date, data.startDate, data.weeks) ?? 1)
  }

  const errId = `${id}-err`
  return (
    <form className="quick-form" onSubmit={submit} noValidate>
      <DirectionToggle value={direction} onChange={changeDirection} />

      <div className="field">
        <label className="field__label" htmlFor={`${id}-a`}>
          {direction === 'in' ? 'Cuánto metes' : 'Cuánto sacas'}
        </label>
        <div className="big-money" data-out={sign < 0 || undefined} data-invalid={error ? true : undefined}>
          <span className="big-money__sign" aria-hidden="true">
            {sign < 0 ? '−' : '+'}
          </span>
          <input
            id={`${id}-a`}
            data-autofocus
            className="num"
            style={{ '--chars': amountText.length } as CSSProperties}
            value={amountText}
            placeholder="0,00"
            inputMode="decimal"
            autoComplete="off"
            enterKeyHint="done"
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? errId : `${id}-after`}
            onChange={(e) => {
              setAmountText(e.target.value)
              if (error) setError(null)
            }}
          />
          <span aria-hidden="true">€</span>
        </div>
        {error ? (
          <p className="field-error" id={errId} role="alert">
            {error}
          </p>
        ) : (
          <p className="hint" id={`${id}-after`}>
            Ahorro total: <b className="num">{formatEUR(saved)}</b>
            {after !== null && (
              <>
                {' '}
                → <b className="num" data-negative={after < 0 || undefined}>{formatEUR(after)}</b>
              </>
            )}
          </p>
        )}
      </div>

      <div className="field">
        <label className="field__label" htmlFor={`${id}-c`}>
          Concepto
        </label>
        <input
          id={`${id}-c`}
          className="input"
          value={concept}
          maxLength={LIMITS.text}
          autoComplete="off"
          autoCapitalize="sentences"
          enterKeyHint="done"
          onChange={(e) => {
            setConcept(e.target.value)
            setConceptTouched(true)
          }}
        />
      </div>

      <fieldset className="field">
        <legend className="field__label">Fecha</legend>
        <DateFields date={date} onChange={setDate} startDate={data.startDate} weeks={data.weeks} />
      </fieldset>

      <div className="save-bar">
        <button type="submit" className="btn btn--primary btn--save" data-out={sign < 0 || undefined}>
          {sign < 0 ? 'Sacar de la hucha' : 'Meter en la hucha'}
        </button>
      </div>
    </form>
  )
}

/* ---------------------------------------------------------------- Ajustar saldo */

export function AdjustButton({ today, pillRef }: Omit<QuickProps, 'tone'>) {
  const [open, setOpen] = useState(false)
  const buttonRef = useRef<HTMLButtonElement>(null)
  const { toast } = useUI()

  return (
    <>
      <button
        ref={buttonRef}
        type="button"
        className="btn btn--quick btn--ghost"
        aria-label="Ajustar el ahorro total a tu cuenta real"
        onClick={() => setOpen(true)}
      >
        <Scales size={18} weight="bold" aria-hidden="true" />
        Ajustar
      </button>
      <Sheet open={open} onClose={() => setOpen(false)} title="Ajustar saldo">
        <AdjustForm
          today={today}
          onDone={(diff) => {
            setOpen(false)
            if (diff === 0) return toast('Ya cuadraba: no se ha creado ningún movimiento')
            coinFlight(diff < 0, pillRef.current, buttonRef.current)
            toast(`Ajuste de saldo: ${formatEURSigned(diff)}`)
          }}
        />
      </Sheet>
    </>
  )
}

interface AdjustFormProps {
  today: string
  /** Diferencia realmente aplicada (0 si ya cuadraba y no se creo nada). */
  onDone: (diff: number) => void
}

function AdjustForm({ today, onDone }: AdjustFormProps) {
  const data = useAppData()
  const { toast } = useUI()
  const id = useId()
  const [text, setText] = useState('')
  const [error, setError] = useState<string | null>(null)

  const saved = summarize(data.entries).ahorro
  const parsed = parseAmount(text)
  const diff = parsed === null ? null : adjustmentFor(data, parsed)
  // El ajuste lleva la fecha de hoy; si hoy cae fuera del reto, el dia mas cercano.
  const date = clampToRange(today, data.startDate, data.weeks)

  const submit = (e: FormEvent) => {
    e.preventDefault()
    if (parsed === null || diff === null) {
      setError(text.trim() ? 'Esa cantidad no es válida.' : 'Escribe cuánto tienes ahorrado.')
      return
    }
    if (parsed > MAX_CENTS || Math.abs(diff) > MAX_CENTS) {
      setError(`Máximo ${MAX_EUROS_LABEL}.`)
      return
    }
    // La diferencia se recalcula sobre el documento que de verdad se modifica (otra pestana
    // pudo cambiarlo despues del ultimo render) y se anuncia solo lo aplicado.
    let applied = 0
    let tooBig = false as boolean
    const r = commit((d) => {
      const current = adjustmentFor(d, parsed)
      if (Math.abs(current) > MAX_CENTS) {
        tooBig = true
        return d
      }
      const next = adjustBalance(d, parsed, date)
      if (next !== d) applied = current
      return next
    })
    if (!r.ok) return toast(r.error, { tone: 'error' })
    if (tooBig) return setError(`Máximo ${MAX_EUROS_LABEL}.`)
    onDone(applied)
  }

  const errId = `${id}-err`
  return (
    <form className="quick-form" onSubmit={submit} noValidate>
      <p className="muted">
        Escribe lo que tienes de verdad en tu cuenta de ahorro. Se crea un movimiento de hucha «Ajuste de saldo» por la
        diferencia, con fecha {date === today ? 'de hoy' : `del ${longDayLabel(date).toLowerCase()}`}.
      </p>

      <dl className="adjust-now">
        <dt>En la app</dt>
        <dd className="num" data-negative={saved < 0 || undefined}>
          {formatEUR(saved)}
        </dd>
      </dl>

      <div className="field">
        <label className="field__label" htmlFor={`${id}-a`}>
          Tengo ahorrado
        </label>
        <div className="big-money" data-invalid={error ? true : undefined}>
          <input
            id={`${id}-a`}
            data-autofocus
            className="num"
            style={{ '--chars': text.length } as CSSProperties}
            value={text}
            placeholder="0,00"
            inputMode="decimal"
            autoComplete="off"
            enterKeyHint="done"
            aria-invalid={error ? true : undefined}
            aria-describedby={error ? errId : `${id}-diff`}
            onChange={(e) => {
              setText(e.target.value)
              if (error) setError(null)
            }}
          />
          <span aria-hidden="true">€</span>
        </div>
        {error ? (
          <p className="field-error" id={errId} role="alert">
            {error}
          </p>
        ) : (
          <p className="hint" id={`${id}-diff`}>
            {diff === null
              ? 'La diferencia se apunta en la hucha.'
              : diff === 0
                ? 'Ya cuadra: no hace falta ajustar.'
                : (
                  <>
                    Ajuste de{' '}
                    <b className={`num ${diff < 0 ? 'tone-retirada' : 'tone-ahorro'}`}>{formatEURSigned(diff)}</b>
                  </>
                )}
          </p>
        )}
      </div>

      <div className="save-bar">
        <button type="submit" className="btn btn--primary btn--save">
          {diff === 0 ? 'Cerrar' : 'Ajustar saldo'}
        </button>
      </div>
    </form>
  )
}
