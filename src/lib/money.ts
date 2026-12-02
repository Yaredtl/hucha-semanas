/** Formato y lectura de importes en euros (es-ES). Internamente todo va en centimos. */

/** Importe maximo admitido (10 millones de euros), en centimos. Lo comparten validacion y formularios. */
export const MAX_CENTS = 1_000_000_000

const eur = new Intl.NumberFormat('es-ES', { style: 'currency', currency: 'EUR' })
const eurSigned = new Intl.NumberFormat('es-ES', {
  style: 'currency',
  currency: 'EUR',
  signDisplay: 'exceptZero',
})
const eurRound = new Intl.NumberFormat('es-ES', {
  style: 'currency',
  currency: 'EUR',
  maximumFractionDigits: 0,
})
const plain = new Intl.NumberFormat('es-ES', { minimumFractionDigits: 2, maximumFractionDigits: 2 })

/** Sustituye el guion ASCII por el signo menos tipografico. */
function minus(s: string): string {
  return s.replace('-', '−')
}

export function formatEUR(cents: number): string {
  return minus(eur.format(cents / 100))
}

export function formatEURSigned(cents: number): string {
  return minus(eurSigned.format(cents / 100))
}

export function formatEURRounded(cents: number): string {
  return minus(eurRound.format(Math.round(cents / 100)))
}

const compact = new Intl.NumberFormat('es-ES', { maximumFractionDigits: 0 })

/**
 * Cifra compacta para tablas estrechas: euros redondeados, sin simbolo ni decimales.
 * "1.234", "−30", "0". El simbolo va en la cabecera de la tabla.
 */
export function formatCompact(cents: number): string {
  // Redondeo simetrico: -2,50 -> -3 igual que 2,50 -> 3 (Math.round redondearia -2,5 a -2).
  const x = cents / 100
  const euros = Math.sign(x) * Math.round(Math.abs(x))
  // Object.is evita el "-0" que dejaria un importe como -0,40 € al redondear.
  return minus(compact.format(Object.is(euros, -0) ? 0 : euros))
}

/** "12,50" sin simbolo, para rellenar un campo de texto al editar. */
export function centsToInput(cents: number): string {
  return plain.format(cents / 100).replace(/\./g, '')
}

/**
 * Lee un importe escrito por la persona: "12,5", "12.50", "1.234,56", "1,234.56", "12 €".
 * Devuelve centimos o null si no es un numero valido.
 */
export function parseAmount(input: string): number | null {
  let s = input.trim().replace(/[\s€]/g, '')
  if (!s) return null
  if (!/^[\d.,]+$/.test(s)) return null
  const lastComma = s.lastIndexOf(',')
  const lastDot = s.lastIndexOf('.')
  if (lastComma >= 0 && lastDot >= 0) {
    // El separador que aparece el ultimo es el decimal.
    const dec = lastComma > lastDot ? ',' : '.'
    const thousands = dec === ',' ? '.' : ','
    s = s.split(thousands).join('').replace(dec, '.')
  } else if (lastComma >= 0) {
    if ((s.match(/,/g) ?? []).length > 1) return null
    s = s.replace(',', '.')
  } else if (lastDot >= 0) {
    // Solo es separador de miles si el patron es inequivoco: "1.234", "12.345.678" (no "0.500").
    if (/^[1-9]\d{0,2}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '')
    else if ((s.match(/\./g) ?? []).length > 1) return null
  }
  // Como mucho 2 decimales: "1,234" o "0.500" son ambiguos y se rechazan.
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return null
  const value = Number(s)
  if (!Number.isFinite(value)) return null
  return Math.round(value * 100)
}

/**
 * Como parseAmount, pero admite un signo menos delante ("-12,50", "−12,50").
 * Solo lo usan los aportes a la hucha, que pueden ser retiradas.
 */
export function parseSignedAmount(input: string): number | null {
  const s = input.trim()
  const negative = /^[-−]/.test(s)
  const cents = parseAmount(negative ? s.slice(1) : s)
  if (cents === null) return null
  return negative ? -cents : cents
}

/** Numero en euros para CSV en formato espanol: "1234,50" o "-12,00". */
export function csvNumber(cents: number): string {
  return (cents / 100).toFixed(2).replace('.', ',')
}
