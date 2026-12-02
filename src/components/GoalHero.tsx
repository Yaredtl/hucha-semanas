import { useId, useState, type RefObject } from 'react'
import { setGoal } from '../lib/actions'
import { centsToInput, formatEUR, formatEURSigned, MAX_CENTS, parseAmount } from '../lib/money'
import type { Progress } from '../lib/totals'
import { commit } from '../state/store'
import { AdjustButton, HuchaButton } from './HuchaSheets'

interface GoalHeroProps {
  progress: Progress
  weeks: number
  active: boolean
  today: string
  pillRef: RefObject<HTMLElement | null>
}

/**
 * Ahorro total frente a la meta, con accesos rapidos para meter/sacar dinero de la hucha
 * y para ajustar el total a la cuenta real. La meta se guarda al escribir.
 */
export function GoalHero({ progress, weeks, active, today, pillRef }: GoalHeroProps) {
  const inputId = useId()
  const hintId = useId()
  const [text, setText] = useState(() => centsToInput(progress.goalCents))
  // Si la meta cambia desde fuera (importar JSON), el campo se actualiza.
  const [syncedGoal, setSyncedGoal] = useState(progress.goalCents)
  if (syncedGoal !== progress.goalCents) {
    setSyncedGoal(progress.goalCents)
    if (parseAmount(text) !== progress.goalCents) setText(centsToInput(progress.goalCents))
  }
  // Error de guardado (p. ej. sin espacio): se muestra en el campo, no como aviso en cada tecla.
  const [saveError, setSaveError] = useState<string | null>(null)
  // Con ahorro negativo el progreso es 0 %: nunca "-12%".
  const percent = Math.max(0, progress.percent)
  const parsed = parseAmount(text)
  const tooBig = parsed !== null && parsed > MAX_CENTS
  const invalid = text.trim() !== '' && (parsed === null || parsed <= 0 || tooBig)
  const fieldError = tooBig
    ? `Máximo ${formatEUR(MAX_CENTS)}.`
    : invalid
      ? 'Escribe una cantidad mayor que cero.'
      : saveError

  const change = (value: string) => {
    setText(value)
    setSaveError(null)
    const cents = parseAmount(value)
    if (cents !== null && cents > 0 && cents <= MAX_CENTS && cents !== progress.goalCents) {
      const r = commit((d) => setGoal(d, cents))
      if (!r.ok) setSaveError(r.error)
    }
  }

  return (
    <section className="hero" aria-labelledby="resumen-ahorrado">
      <div className="hero__top">
        <div>
          <h2 className="label" id="resumen-ahorrado">
            Ahorro total
          </h2>
          <p className="hero__saved num" data-negative={progress.savedCents < 0 || undefined}>
            {formatEUR(progress.savedCents)}
          </p>
        </div>
        <p className="hero__pct num" aria-label={`${percent} por ciento de la meta`}>
          {percent}%
        </p>
      </div>

      <div
        className="hero__bar"
        role="progressbar"
        aria-label="Progreso hacia la meta"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(progress.ratio * 100)}
      >
        <span style={{ transform: `scaleX(${active ? progress.ratio : 0})` }} />
      </div>

      <div className="hero__actions">
        <HuchaButton today={today} pillRef={pillRef} />
        <AdjustButton today={today} pillRef={pillRef} />
      </div>

      {/* Desglose: el balance no incluye la hucha; el ahorro total si. */}
      <dl className="hero__split" aria-label="Desglose del ahorro">
        <div>
          <dt>Balance</dt>
          <dd className="num">{formatEURSigned(progress.balanceCents)}</dd>
        </div>
        <div data-op="+">
          <dt>Hucha</dt>
          <dd className={`num ${progress.aportesCents < 0 ? 'tone-retirada' : 'tone-ahorro'}`}>
            {formatEUR(progress.aportesCents)}
          </dd>
        </div>
        <div data-op="=">
          <dt>Ahorro total</dt>
          <dd className="num">{formatEUR(progress.savedCents)}</dd>
        </div>
      </dl>

      <div className="hero__goal">
        <label htmlFor={inputId} className="label">
          Meta de ahorro
        </label>
        <div className="money-input" data-invalid={fieldError ? true : undefined}>
          <input
            id={inputId}
            className="num"
            value={text}
            inputMode="decimal"
            autoComplete="off"
            enterKeyHint="done"
            aria-invalid={fieldError ? true : undefined}
            aria-describedby={hintId}
            onChange={(e) => change(e.target.value)}
            onBlur={() => {
              if (invalid || !text.trim()) setText(centsToInput(progress.goalCents))
              setSaveError(null)
            }}
          />
          <span aria-hidden="true">€</span>
        </div>
        <p className="hint" id={hintId} data-error={fieldError ? true : undefined}>
          {fieldError ?? `${formatEUR(Math.round(progress.goalCents / weeks))} por semana`}
        </p>
      </div>
    </section>
  )
}
