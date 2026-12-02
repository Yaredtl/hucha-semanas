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
      onSaved={({ week, type, button }) => {
        // La moneda vuela a la pastilla de la semana para todos los tipos, tambien los aportes.
        void flyCoin(button, pillRef.current)
        toast(type === 'ahorro' ? `A la hucha de la semana ${week}` : `Guardado en la semana ${week}`)
      }}
    />
  )
}
