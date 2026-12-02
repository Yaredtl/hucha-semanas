import type { RefObject } from 'react'
import { EntryForm } from '../components/EntryForm'
import { flyCoin } from '../lib/motion'
import { useUI } from '../state/ui'

interface RegistroViewProps {
  pillRef: RefObject<HTMLElement | null>
  today: string
}

export function RegistroView({ pillRef, today }: RegistroViewProps) {
  const { toast } = useUI()
  return (
    <EntryForm
      mode="create"
      today={today}
      onSaved={({ week, type, withdrawal, button }) => {
        // La moneda vuela a la pastilla de la semana para todos los tipos; al sacar de la hucha, sale de ella.
        void (withdrawal ? flyCoin(pillRef.current, button) : flyCoin(button, pillRef.current))
        toast(
          type !== 'ahorro'
            ? `Guardado en la semana ${week}`
            : withdrawal
              ? `Sacado de la hucha (semana ${week})`
              : `A la hucha de la semana ${week}`,
        )
      }}
    />
  )
}
