/** Utilidades de animacion. Todas respetan prefers-reduced-motion. */

export function prefersReducedMotion(): boolean {
  return typeof window !== 'undefined' && window.matchMedia('(prefers-reduced-motion: reduce)').matches
}

/**
 * Moneda que vuela desde el boton de guardar hasta la etiqueta de la semana.
 * Dos capas: la exterior avanza en horizontal con salida suave y la interior
 * sube acelerando, asi la trayectoria dibuja un arco. Al llegar, la etiqueta
 * da un pequeno bote con muelle.
 */
export async function flyCoin(from: Element | null, to: Element | null): Promise<void> {
  if (!from || !to || prefersReducedMotion()) return
  const a = from.getBoundingClientRect()
  const b = to.getBoundingClientRect()
  const size = 28
  const x0 = a.left + a.width / 2 - size / 2
  const y0 = a.top + a.height / 2 - size / 2
  const dx = b.left + b.width / 2 - size / 2 - x0
  const dy = b.top + b.height / 2 - size / 2 - y0

  const outer = document.createElement('div')
  outer.className = 'coin'
  outer.setAttribute('aria-hidden', 'true')
  outer.style.left = `${x0}px`
  outer.style.top = `${y0}px`
  const inner = document.createElement('div')
  inner.className = 'coin__face'
  outer.appendChild(inner)
  document.body.appendChild(outer)

  const duration = 700
  const horizontal = outer.animate(
    [{ transform: 'translateX(0)' }, { transform: `translateX(${dx}px)` }],
    { duration, easing: 'cubic-bezier(.23,1,.32,1)', fill: 'forwards' },
  )
  const vertical = inner.animate(
    [
      { transform: 'translateY(0) scale(.6) rotateY(0deg)', opacity: 0 },
      { transform: 'translateY(-36px) scale(1.1) rotateY(180deg)', opacity: 1, offset: 0.2 },
      { transform: `translateY(${dy}px) scale(.45) rotateY(720deg)`, opacity: 0.85 },
    ],
    { duration, easing: 'cubic-bezier(.55,0,.75,.2)', fill: 'forwards' },
  )

  try {
    await Promise.all([horizontal.finished, vertical.finished])
  } catch {
    /* animacion cancelada */
  }
  outer.remove()
  to.animate(
    [{ transform: 'scale(1)' }, { transform: 'scale(1.16)' }, { transform: 'scale(1)' }],
    { duration: 420, easing: 'cubic-bezier(.34,1.56,.64,1)' },
  )
}
